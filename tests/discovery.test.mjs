// Offline contract test. The real HTTP route, session transitions and question
// normalization run against isolated storage, mail, model and BotID fixtures.
import { registerHooks } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server.js";
const { domain } = await import("../lib/discovery/site.ts");
const db = new Map(),
  delivery = [],
  calls = [];
let bot = false,
  limit = false,
  failMail = false;
globalThis.discoveryFixture = {
  check: () => ({ isBot: bot }),
  research: async () => {
    throw Error("no homepage");
  },
  generate: async ({ prompt, output }) => {
    calls.push(prompt);
    return {
      output:
        calls.length === 4
          ? {
              finding: "a",
              pilot: "b",
              weekOne: "c",
              weekTwo: "d",
              weekThreeAndFour: "e",
              guardrail: "f",
              measure: "g",
              unknown: "h",
            }
          : {
              observation: "test",
              prompt: "Which team?",
              choices: ["Sales", "Support"],
            },
    };
  },
  client: () => ({
    rpc: async () => ({ data: !limit }),
    functions: {
      invoke: async (_, { body }) => {
        delivery.push(body);
        return { data: { sent: !failMail } };
      },
    },
    from: () => {
      let id, change, rev;
      return {
        insert: async ({ id, state }) => {
          db.set(id, { state: structuredClone(state), revision: 0 });
          return {};
        },
        select() {
          return this;
        },
        gt() {
          return this;
        },
        eq(k, v) {
          if (k === "id") id = v;
          else rev = v;
          return this;
        },
        maybeSingle: async () => ({ data: structuredClone(db.get(id)) }),
        update(x) {
          change = structuredClone(x);
          return this;
        },
        single: async () => {
          if (db.get(id).revision !== rev) return { error: true };
          db.set(id, change);
          return { data: change };
        },
      };
    },
  }),
};
const mocks = {
  "next/server": "export {NextResponse,NextRequest} from 'next/server.js'",
  "botid/server": "export const checkBotId=globalThis.discoveryFixture.check",
  "@supabase/supabase-js":
    "export const createClient=globalThis.discoveryFixture.client",
  "@/lib/discovery/site":
    "export const research=globalThis.discoveryFixture.research,domain=globalThis.discoveryFixture.domain",
  "@openrouter/ai-sdk-provider": "export const createOpenRouter=()=>x=>x",
  ai: "export const generateText=globalThis.discoveryFixture.generate,Output={object:x=>x}",
};
globalThis.discoveryFixture.domain = domain;
registerHooks({
  resolve(s, c, next) {
    if (s === "next/server") return next("next/server.js", c);
    if (Object.hasOwn(mocks, s))
      return {
        shortCircuit: true,
        url: "data:text/javascript," + encodeURIComponent(mocks[s]),
      };
    if (s.startsWith("@/"))
      return {
        shortCircuit: true,
        url: new URL("../" + s.slice(2) + ".ts", import.meta.url).href,
      };
    return next(s, c);
  },
});
const { POST } = await import("../app/api/discovery/route.ts");
let cookie = "";
async function call(action, fields = {}, origin = "https://local.example") {
  const response = await POST(
    new NextRequest("https://local.example/api/discovery", {
      method: "POST",
      headers: { origin, cookie, "content-type": "application/json" },
      body: JSON.stringify({ action, ...fields }),
    }),
  );
  if (response.headers.has("set-cookie"))
    cookie = response.headers.get("set-cookie").split(";")[0];
  const lines = (await response.text())
    .trim()
    .split("\n")
    .map((x) => JSON.parse(x));
  return { status: response.status, ...lines.at(-1) };
}
test("rejects credentials, IP literals, query strings, paths and alternate ports", () => {
  assert.equal(domain("https://EXAMPLE.com/"), "example.com");
  for (const s of [
    "example.com:443",
    "localhost",
    "127.0.0.1",
    "user@example.com",
    "a.com/p",
    "a.com?q=1",
    "[::1]",
  ])
    assert.throws(() => domain(s));
});
test("verification, fallback, three replies, no replay, report delivery retry", async () => {
  Object.assign(process.env, {
    SUPABASE_SERVICE_ROLE_KEY: "fixture",
    SUPABASE_URL: "https://db.example",
    DISCOVERY_MODEL: "fixture",
    OPENROUTER_API_KEY: "fixture",
    DISCOVERY_ENABLED: "0",
  });
  const start = {
    site: "example.com",
    email: "owner@example.com",
    context: "sales notes",
  };
  assert.equal((await call("start", start)).status, 503);
  process.env.DISCOVERY_ENABLED = "1";
  assert.equal(
    (await call("start", start, "https://other.example")).status,
    403,
  );
  bot = true;
  assert.equal((await call("start", start)).status, 403);
  bot = false;
  limit = true;
  assert.equal((await call("start", start)).status, 429);
  limit = false;
  assert.equal((await call("start", start)).verify, true);
  assert.equal((await call("reply", { answer: "x", turn: 0 })).status, 401);
  const code = delivery[0].code;
  assert.equal(
    (await call("verify", { code: code === "111111" ? "222222" : "111111" }))
      .status,
    400,
  );
  assert.equal(calls.length, 0);
  const first = await call("verify", { code });
  assert.equal(first.researched, false);
  assert.equal(first.question, "Which team?");
  assert.equal((await call("verify", { code })).status, 409);
  assert.equal((await call("reply", { answer: "Sales", turn: 0 })).turn, 1);
  assert.equal((await call("reply", { answer: "Sales", turn: 0 })).status, 409);
  assert.equal((await call("resume")).turn, 1);
  await call("reply", { answer: "Manual", turn: 1 });
  failMail = true;
  const end = await call("reply", { answer: "Team lead", turn: 2 });
  assert.equal(end.report.length, 8);
  assert.equal(end.sent, false);
  failMail = false;
  assert.equal((await call("mail")).sent, true);
  assert.equal(delivery.at(-1).to, start.email);
  assert.equal(calls.length, 4);
  assert.ok(calls.every((p) => !p.includes(start.email)));
});
