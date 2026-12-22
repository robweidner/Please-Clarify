// Test harness for the Edge Functions. It runs the real handlers with no database and no network.
//
// - An in-memory stand-in answers the Supabase REST and Auth calls that the functions make.
//   It also stands in for the database function reserve_create. scripts/test-create-reservations.sh
//   tests the real function on a real database.
// - Every other request that goes through fetch is recorded in `outbound` and gets a 200.
//   A webhook sent from a function secret is such a request, so `outbound` is the capture endpoint.
// - A contact webhook does not use fetch. It resolves the host and opens its own connection.
//   Run the tests with no network permission, and that path reports `webhook_status: "failed"`.
//
// Run: DENO_NO_PACKAGE_JSON=1 deno test --no-prompt --allow-env --allow-read supabase/functions/tests/
import { createHmac } from "node:crypto";

export const SUPABASE_URL = "https://db.test.example";
export const SITE_URL = "https://site.test.example";
export const FORWARD_SECRET = "test-forward-secret";
const SERVICE_KEY = "test-service-role-key";

type Row = Record<string, unknown>;
type Handler = (req: Request) => Response | Promise<Response>;

export const tables: Record<string, Row[]> = {};
export const outbound: { url: string; method: string; headers: Headers; body: string }[] = [];
// The status that an endpoint outside Supabase answers with. reset() puts it back to 200.
export const outside = { status: 200 };
// The status that the database answers a reservation with. Another value than 200 is a database failure.
export const reservations = { status: 200 };
// The stand-in for Supabase Storage: the paths that got an upload URL, the paths deleted, and whether it works.
export const storage = { signed: [] as string[], removed: [] as string[], ok: true };
const sessions = new Map<string, string>();
const handlers = new Map<string, Promise<Handler>>();
const background: Promise<unknown>[] = [];

Deno.env.set("SUPABASE_URL", SUPABASE_URL);
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", SERVICE_KEY);
Deno.env.set("BASE_URL", SITE_URL);
Deno.env.set("CALLER_HASH_SECRET", "test-caller-hash-secret");
Deno.env.set("FORWARD_SECRET", FORWARD_SECRET);

// The functions hand work that outlives the reply to the runtime. Tests wait for it with settle().
// deno-lint-ignore no-explicit-any
(globalThis as any).EdgeRuntime = { waitUntil: (task: Promise<unknown>) => background.push(task) };
// Background work can start more background work, so settle() repeats until the list stays empty.
export async function settle() {
  while (background.length) await Promise.all(background.splice(0));
}

export function reset() {
  for (
    const name of [
      "grills",
      "api_keys",
      "grilling_buddies",
      "profiles",
      "confirmed_preview_names",
      "user_notification_prefs",
      "create_reservations",
    ]
  ) {
    tables[name] = [];
  }
  outbound.length = 0;
  outside.status = 200;
  reservations.status = 200;
  storage.signed.length = 0;
  storage.removed.length = 0;
  storage.ok = true;
  background.length = 0;
  sessions.clear();
}

// The signature that a forwarder makes for an address: the time in seconds, a dot, and the HMAC of both.
export const sign = (address: string, secret = FORWARD_SECRET, time = Math.floor(Date.now() / 1000)) =>
  `${time}.${createHmac("sha256", secret).update(`${time}.${address}`).digest("hex")}`;
// The headers that a trusted forwarder adds: the web app's /api hop, or the mcp function.
export const forwarded = (address: string) => ({
  "x-grill-caller-address": address,
  "x-grill-forward-signature": sign(address),
});
reset();

const sha256hex = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))]
    .map((x) => x.toString(16).padStart(2, "0")).join("");

// Adds an API key for the account and returns the key text.
export async function addKey(userId: string) {
  const token = "gt_live_test_" + crypto.randomUUID().replaceAll("-", "");
  tables.api_keys.push({
    id: crypto.randomUUID(),
    user_id: userId,
    key_hash: await sha256hex(token),
    revoked_at: null,
  });
  return token;
}

// Adds a signed-in session for the account and returns its token. The token has the three parts of a JWT.
export function addSession(userId: string) {
  const token = `test.${crypto.randomUUID()}.session`;
  sessions.set(token, userId);
  return token;
}

export function addContact(ownerUserId: string, slug: string, fields: Row) {
  const row = {
    id: crypto.randomUUID(),
    owner_user_id: ownerUserId,
    slug,
    linked_user_id: null,
    email: null,
    channel_type: "link",
    webhook_url: null,
    webhook_secret: null,
    ...fields,
  };
  tables.grilling_buddies.push(row);
  return row;
}

function matches(row: Row, filters: URLSearchParams) {
  for (const [column, expression] of filters) {
    if (["select", "order", "limit"].includes(column)) continue;
    const value = row[column];
    if (expression === "is.null") {
      if (value != null) return false;
    } else if (expression === "is.true") {
      if (value !== true) return false;
    } else if (expression === "not.is.null") {
      if (value == null) return false;
    } else if (expression.startsWith("eq.")) {
      if (String(value) !== expression.slice(3)) return false;
    } else if (expression.startsWith("gt.")) {
      if (!(String(value) > expression.slice(3))) return false;
    } else if (expression.startsWith("lt.")) {
      if (value == null || !(String(value) < expression.slice(3))) return false;
    } else {
      throw Error(`The test database does not support the filter ${column}=${expression}`);
    }
  }
  return true;
}

function rest(table: string, url: URL, init: { method: string; headers: Headers; body: string }) {
  const list = tables[table];
  if (!list) return Response.json({ message: "unknown table " + table }, { status: 404 });
  if (init.headers.get("authorization") !== "Bearer " + SERVICE_KEY) {
    return Response.json({ message: "not the service role" }, { status: 401 });
  }
  if (init.method === "POST") {
    const now = Date.now();
    const row: Row = {
      id: crypto.randomUUID(),
      status: "pending",
      created_at: new Date(now).toISOString(),
      expires_at: new Date(now + 24 * 3600000).toISOString(),
      ...JSON.parse(init.body),
    };
    list.push(row);
    return Response.json([row], { status: 201 });
  }
  const found = list.filter((row) => matches(row, url.searchParams));
  if (init.method === "PATCH") {
    for (const row of found) Object.assign(row, JSON.parse(init.body));
    return (init.headers.get("prefer") ?? "").includes("return=representation")
      ? Response.json(found)
      : new Response(null, { status: 204 });
  }
  const headers = { "content-range": `0-${Math.max(found.length - 1, 0)}/${found.length}` };
  if (init.method === "HEAD") return new Response(null, { headers });
  const [column, direction] = (url.searchParams.get("order") ?? "").split(".");
  if (column) {
    found.sort((a, b) => String(a[column]).localeCompare(String(b[column])) * (direction === "desc" ? -1 : 1));
  }
  const limit = Number(url.searchParams.get("limit") ?? found.length);
  return Response.json(found.slice(0, limit), { headers });
}

function storageCall(url: URL, method: string, headers: Headers, body: string) {
  if (headers.get("authorization") !== "Bearer " + SERVICE_KEY) {
    return Response.json({ message: "not the service role" }, { status: 401 });
  }
  if (!storage.ok) return Response.json({ message: "storage failed" }, { status: 500 });
  // The storage service refuses a call that names a JSON body and sends none, before it looks at the path.
  if ((headers.get("content-type") ?? "").includes("application/json") && body === "") {
    return Response.json(
      { statusCode: "400", error: "InvalidRequest", message: "Body cannot be empty when content-type is set to 'application/json'" },
      { status: 400 },
    );
  }
  const path = url.pathname.slice("/storage/v1".length);
  const upload = path.match(/^\/object\/upload\/sign\/answer-recordings\/(.+)$/);
  if (upload && method === "POST") {
    storage.signed.push(upload[1]);
    return Response.json({ url: `/object/upload/sign/answer-recordings/${upload[1]}?token=up-${upload[1]}` });
  }
  if (path === "/object/sign/answer-recordings" && method === "POST") {
    const { paths } = JSON.parse(body) as { paths: string[] };
    return Response.json(paths.map((p) => ({ path: p, signedURL: `/object/sign/answer-recordings/${p}?token=dl`, error: null })));
  }
  if (path === "/object/answer-recordings" && method === "DELETE") {
    storage.removed.push(...(JSON.parse(body) as { prefixes: string[] }).prefixes);
    return Response.json([]);
  }
  return Response.json({ message: "unknown storage call " + method + " " + path }, { status: 404 });
}

// The stand-in for the database function reserve_create. It runs in one step, as the real function
// runs in one transaction: it counts the last hour in every bucket, then adds one row to each or to none.
function reserve(init: { headers: Headers; body: string }) {
  if (init.headers.get("authorization") !== "Bearer " + SERVICE_KEY) {
    return Response.json({ message: "not the service role" }, { status: 401 });
  }
  if (reservations.status !== 200) {
    return Response.json({ message: "the database failed" }, { status: reservations.status });
  }
  const { buckets, limits } = JSON.parse(init.body) as { buckets: string[]; limits: number[] };
  // The real function takes PostgreSQL integers. The database refuses any other number.
  if (limits.some((limit) => !Number.isInteger(limit) || Math.abs(limit) > 2147483647)) {
    return Response.json({ message: "value out of range for type integer" }, { status: 400 });
  }
  const now = Date.now();
  for (const [i, bucket] of buckets.entries()) {
    const held = tables.create_reservations
      .filter((row) => row.bucket === bucket && Date.parse(String(row.created_at)) > now - 3600000)
      .map((row) => Date.parse(String(row.created_at)));
    if (held.length >= limits[i]) {
      const seconds = held.length ? Math.ceil((Math.min(...held) + 3600000 - now) / 1000) : 3600;
      return Response.json({
        allowed: false,
        bucket,
        retry_after_seconds: Math.max(1, Math.min(3600, seconds)),
      });
    }
  }
  for (const bucket of buckets) {
    tables.create_reservations.push({ bucket, created_at: new Date(now).toISOString() });
  }
  return Response.json({ allowed: true });
}

const realFetch = globalThis.fetch;
globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = new Request(input, init);
  const url = new URL(req.url);
  if (url.origin !== SUPABASE_URL) {
    outbound.push({ url: req.url, method: req.method, headers: req.headers, body: await req.text() });
    return new Response("captured", { status: outside.status });
  }
  if (url.pathname.startsWith("/functions/v1/")) {
    return call(url.pathname.slice("/functions/v1/".length) + url.search, req);
  }
  if (url.pathname === "/auth/v1/user") {
    const user = sessions.get((req.headers.get("authorization") ?? "").replace(/^Bearer /, ""));
    return user ? Response.json({ id: user }) : Response.json({ message: "invalid token" }, { status: 401 });
  }
  if (url.pathname === "/rest/v1/rpc/append_recording") {
    if (req.headers.get("authorization") !== "Bearer " + SERVICE_KEY) {
      return Response.json({ message: "not the service role" }, { status: 401 });
    }
    // One step, as the real function's single update.
    const { grill_id, clip, max_clips } = await req.json();
    const row = tables.grills.find((g) => g.id === grill_id && g.status === "pending" && String(g.expires_at) > new Date().toISOString());
    const list = Array.isArray(row?.recordings) ? row.recordings as unknown[] : [];
    if (!row || list.length >= max_clips) return Response.json(null);
    row.recordings = [...list, clip];
    return Response.json(true);
  }
  if (url.pathname === "/rest/v1/rpc/reserve_create") {
    return reserve({ headers: req.headers, body: await req.text() });
  }
  if (url.pathname.startsWith("/storage/v1/")) return storageCall(url, req.method, req.headers, await req.text());
  if (url.pathname.startsWith("/rest/v1/")) {
    return rest(url.pathname.slice("/rest/v1/".length), url, {
      method: req.method,
      headers: req.headers,
      body: await req.text(),
    });
  }
  return realFetch(req);
};

// Loads a function once and returns its request handler. Calls at the same moment share the one load.
export function load(name: string): Promise<Handler> {
  let loading = handlers.get(name);
  if (!loading) {
    loading = loadOnce(name);
    handlers.set(name, loading);
  }
  return loading;
}
// One load at a time, because each load takes over Deno.serve for a moment.
let loads: Promise<unknown> = Promise.resolve();
function loadOnce(name: string): Promise<Handler> {
  const next = loads.then(async () => {
    const serve = Deno.serve;
    let handler: Handler | undefined;
    // deno-lint-ignore no-explicit-any
    (Deno as any).serve = (h: Handler) => {
      handler = h;
      return {};
    };
    try {
      await import(`../${name}/index.ts`);
    } finally {
      // deno-lint-ignore no-explicit-any
      (Deno as any).serve = serve;
    }
    if (!handler) throw Error(`The ${name} function did not call Deno.serve`);
    return handler;
  });
  loads = next.catch(() => {});
  return next;
}

// Loads a file of the shared code, the same way as a function: at run time, after the test secrets are set.
// deno-lint-ignore no-explicit-any
export const shared = (name: string): Promise<any> => import(`../_shared/${name}.ts`);

// Sends a request to a function. `target` is the function name with an optional query string.
export async function call(target: string, init: RequestInit | Request = {}) {
  const [name] = target.split("?");
  const handler = await load(name);
  const url = `${SUPABASE_URL}/functions/v1/${target}`;
  return await handler(init instanceof Request ? new Request(url, init) : new Request(url, init));
}

export async function create(body: Row, headers: Record<string, string> = {}) {
  const res = await call("grill", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  return { status: res.status, headers: res.headers, json: await res.json() as Row };
}

// Calls an MCP tool and returns the parsed text result.
export async function tool(name: string, args: Row, headers: Record<string, string> = {}) {
  const res = await call("mcp", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  const result = (await res.json()).result;
  return { isError: result.isError as boolean, data: JSON.parse(result.content[0].text) as Row };
}

export async function rpc(method: string, params: Row = {}) {
  const res = await call("mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  return (await res.json()).result;
}

export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error(message);
}
export function assertEquals(actual: unknown, expected: unknown, message: string) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw Error(`${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}
