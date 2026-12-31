import { sendAnswerNotificationEmail, sendIncomingGrillEmail } from "./email.ts";
import { serviceKey } from "./service-key.ts";
const base = Deno.env.get("SUPABASE_URL")!;
const key = serviceKey();
export const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export async function rows(table: string, filters: Record<string, string>, init: RequestInit = {}) {
  const url = new URL(base + "/rest/v1/" + table);
  url.search = new URLSearchParams(filters).toString();
  const r = await fetch(url, {
    ...init,
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
      ...init.headers,
    },
    signal: AbortSignal.timeout(5000),
  });
  if (!r.ok) throw Error("db_error");
  return r.status === 204 ? [] : await r.json();
}
export function background(task: Promise<unknown>) {
  const safe = task.catch(() => console.warn("Background operation failed"));
  const runtime =
    (globalThis as typeof globalThis & { EdgeRuntime?: { waitUntil: (p: Promise<unknown>) => void } })
      .EdgeRuntime;
  runtime?.waitUntil(safe);
}
export async function identify(req: Request) {
  const bearer = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  const token = req.headers.get("x-grill-key") || bearer;
  if (token?.startsWith("gt_live_")) {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
    const hash = Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
    const [row] = await rows("api_keys", {
      key_hash: "eq." + hash,
      revoked_at: "is.null",
      select: "id,user_id",
    });
    if (row) {
      background(
        rows("api_keys", { id: "eq." + row.id }, {
          method: "PATCH",
          body: JSON.stringify({ last_used_at: new Date().toISOString() }),
        }),
      );
    }
    return { id: row?.user_id as string | undefined, apiKey: true };
  }
  if (token?.split(".").length === 3) {
    const r = await fetch(base + "/auth/v1/user", {
      headers: { apikey: key, Authorization: "Bearer " + token },
      signal: AbortSignal.timeout(4000),
    });
    if (r.ok) return { id: (await r.json()).id as string, apiKey: false };
  }
  return { id: undefined, apiKey: false };
}
export async function notify(
  kind: "incoming" | "answer",
  user: string | null,
  email: string | null,
  question: string,
  detail: string,
) {
  if (!Deno.env.get("RESEND_API_KEY")) return;
  if (user) {
    const [prefs] = await rows("user_notification_prefs", {
      user_id: "eq." + user,
      select: "notify_email,email_on_" + kind,
    });
    if (prefs?.["email_on_" + kind] === false) return;
    const [profile] = await rows("profiles", { id: "eq." + user, select: "email" });
    email = prefs?.notify_email || profile?.email;
  }
  if (email) {
    await (kind === "incoming"
      ? sendIncomingGrillEmail(email, question, detail)
      : sendAnswerNotificationEmail(email, question, detail));
  }
}

// Create limits. Only the create path uses the code below. Reading and answering have no limit.
export const FORWARD_ADDRESS_HEADER = "x-grill-caller-address";
export const FORWARD_SIGNATURE_HEADER = "x-grill-forward-signature";
// A signature is good for this many seconds before and after its time.
const FORWARD_SIGNATURE_SECONDS = 60;

const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
const hmacKey = (secret: string, use: "sign" | "verify") =>
  crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [use]);
// The text that a forwarder signs: the time in whole seconds and the caller address.
const signedText = (time: number, address: string) => new TextEncoder().encode(`${time}.${address}`);

// The web app and the mcp function pass on a caller address. They sign it with FORWARD_SECRET.
// No request carries the secret itself. It is its own value, and it is never the service-role key.
// lib/cloud/caller-address.ts signs in the same way for the web app.
async function signature(secret: string, address: string, time = Math.floor(Date.now() / 1000)) {
  return `${time}.${hex(await crypto.subtle.sign("HMAC", await hmacKey(secret, "sign"), signedText(time, address)))}`;
}

// The forwarded address, when a forwarder signed it a short time ago. Otherwise nothing.
// FORWARD_SECRET_PREVIOUS holds the old value while the operator changes the secret.
// It counts only together with FORWARD_SECRET. With no FORWARD_SECRET the function trusts no
// forwarded address, so an operator who removes that one secret turns the trust off.
async function forwardedAddress(req: Request) {
  const current = Deno.env.get("FORWARD_SECRET");
  if (!current) return null;
  const address = req.headers.get(FORWARD_ADDRESS_HEADER)?.trim();
  const [time, mac] = (req.headers.get(FORWARD_SIGNATURE_HEADER) ?? "").split(".");
  if (!address || !/^\d{1,12}$/.test(time ?? "") || !/^[0-9a-f]{64}$/.test(mac ?? "")) return null;
  if (Math.abs(Date.now() / 1000 - Number(time)) > FORWARD_SIGNATURE_SECONDS) return null;
  const given = Uint8Array.from(mac.match(/../g)!, (pair) => parseInt(pair, 16));
  for (const secret of [current, Deno.env.get("FORWARD_SECRET_PREVIOUS")]) {
    // verify compares in constant time.
    if (
      secret &&
      await crypto.subtle.verify("HMAC", await hmacKey(secret, "verify"), given, signedText(Number(time), address))
    ) return address;
  }
  return null;
}

// The address that the Supabase edge saw for this request.
// This returns no address on purpose. Nobody has measured which address header the Supabase edge sets itself,
// and this function must not read a header that a caller can set. Until it returns an address, every caller
// that no forwarder vouches for shares one limit. To change that, measure on a test project first
// (supabase/README.md, "Limits on creation"). Then return that one entry here. Change nothing else.
function edgeAddress(_req: Request): string | null {
  return null;
}

// The caller address: the forwarded one from a forwarder, otherwise the one that the edge saw.
// A forwarded address without a good signature is ignored, so a caller cannot choose its own address.
export async function callerAddress(req: Request) {
  return await forwardedAddress(req) ?? edgeAddress(req);
}

// The headers that a forwarder adds to its own request to the grill function.
export async function forwardHeaders(req: Request): Promise<Record<string, string>> {
  const secret = Deno.env.get("FORWARD_SECRET");
  const address = await callerAddress(req);
  return secret && address
    ? { [FORWARD_ADDRESS_HEADER]: address, [FORWARD_SIGNATURE_HEADER]: await signature(secret, address) }
    : {};
}

// One counting bucket for each caller: the full IPv4 address, or the /64 of an IPv6 address.
// One IPv6 caller usually holds a whole /64, so a count on the full address is easy to avoid.
export function addressBucket(address: string | null) {
  let a = (address ?? "").trim().toLowerCase();
  const bracketed = a.match(/^\[([^\]]+)\]/);
  if (bracketed) a = bracketed[1];
  a = a.split("%")[0];
  const v4 = a.match(/^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::\d+)?$/);
  if (v4) {
    const parts = v4.slice(1).map(Number);
    return parts.every((n) => n <= 255) ? parts.join(".") : "unknown";
  }
  if (!/^[0-9a-f:]+$/.test(a) || !a.includes(":")) return "unknown";
  const halves = a.split("::");
  if (halves.length > 2) return "unknown";
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves[1] ? halves[1].split(":") : [];
  const gap = 8 - head.length - tail.length;
  if (halves.length === 1 ? gap !== 0 : gap < 1) return "unknown";
  const groups = [...head, ...Array(halves.length === 2 ? gap : 0).fill("0"), ...tail];
  if (groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return "unknown";
  // An IPv4 address written as IPv6 (::ffff:c000:201) counts as that IPv4 address.
  if (groups.slice(0, 5).every((g) => parseInt(g, 16) === 0) && groups[5] === "ffff") {
    const [hi, lo] = [parseInt(groups[6], 16), parseInt(groups[7], 16)];
    return [hi >> 8, hi & 255, lo >> 8, lo & 255].join(".");
  }
  return groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":") + "::/64";
}

// The stored value for a caller with no credential: a keyed hash of the address bucket.
// The address cannot be read back from it. The key has no date, so a count holds across midnight.
// A job in the database deletes the rows that are older than one hour (supabase/README.md).
export async function callerHash(address: string | null) {
  const secret = Deno.env.get("CALLER_HASH_SECRET");
  if (!secret) throw Error("caller_hash_secret_missing");
  const mac = await crypto.subtle.sign(
    "HMAC",
    await hmacKey(secret, "sign"),
    new TextEncoder().encode(addressBucket(address)),
  );
  return hex(mac);
}

// The largest number that the database function takes: its limits are PostgreSQL integers.
const LARGEST_LIMIT = 2147483647;

// An hourly number from a function secret. The default holds when the secret is unset, when it is not
// a whole number, and when it is below 0 or above the largest number that the database function takes.
export function hourlyLimit(name: string, fallback: number) {
  const raw = Deno.env.get(name)?.trim();
  const n = Number(raw);
  return raw && Number.isInteger(n) && n >= 0 && n <= LARGEST_LIMIT ? n : fallback;
}

// Reserves one create in every bucket, or in none. The database counts the last hour and writes the
// new rows in one transaction (reserve_create), so creates at the same moment cannot pass a limit together.
// Returns nothing when the create is allowed. Otherwise returns the position of the first bucket
// at its limit, and the whole seconds until that bucket has room again: at least 1, at most 3600.
export async function reserveCreate(wanted: { bucket: string; limit: number }[]) {
  const r = await fetch(base + "/rest/v1/rpc/reserve_create", {
    method: "POST",
    headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({ buckets: wanted.map((w) => w.bucket), limits: wanted.map((w) => w.limit) }),
    signal: AbortSignal.timeout(5000),
  });
  if (!r.ok) throw Error("db_error");
  const result = await r.json();
  if (result?.allowed === true) return null;
  const index = wanted.findIndex((w) => w.bucket === result?.bucket);
  // An answer that is neither a clear yes nor a clear no allows nothing.
  if (result?.allowed !== false || index < 0) throw Error("db_error");
  const seconds = Math.ceil(Number(result.retry_after_seconds));
  return { index, seconds: Number.isFinite(seconds) ? Math.min(3600, Math.max(1, seconds)) : 3600 };
}
