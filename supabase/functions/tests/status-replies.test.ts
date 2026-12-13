// What the status function tells each caller, for each state of a clarification.
// The answer page reads `brand_variant` to keep its look on a settled link. Only a caller who passed
// the authorization check gets it. A 401 and a 404 carry no row data in any state.
import { addSession, assert, assertEquals, call, create, reset, tables } from "./harness.ts";

const ASKER = "44444444-4444-4444-8444-444444444444";
const RECIPIENT = "55555555-5555-4555-8555-555555555555";
const STRANGER = "66666666-6666-4666-8666-666666666666";
const STATES = ["pending", "answered", "expired", "past its time"] as const;
type State = typeof STATES[number];
const BRANDS = ["please-clarify", "grill-them"];

// Text of the row that only an authorized caller may see.
const QUESTION = "Which day works for our first call?";
const ANSWER = "Tuesday, after ten";
const ROW_WORDS = ["Maya", "first call", "Monday", "Tuesday", "Hartwell", "Dana", "please-clarify", "grill-them"];

async function setup(state: State, brand_variant: string) {
  reset();
  const made = await create(
    { source: "app", asker: "Maya", question: QUESTION, options: ["Monday", "Tuesday"], context: "For the Hartwell kitchen.", brand_variant },
    { authorization: "Bearer " + addSession(ASKER) },
  );
  assertEquals(made.status, 201, "create status");
  const row = tables.grills[0];
  row.recipient_user_id = RECIPIENT;
  if (state === "answered") {
    const sent = await call("answer", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + made.json.answer_token },
      body: JSON.stringify({ request_id: row.id, answer: ANSWER, answered_by: "Dana" }),
    });
    assertEquals(sent.status, 200, "answer status");
  }
  if (state === "expired") row.status = "expired";
  // The job that marks a row as expired runs once a minute. Until then the row still says pending.
  if (state === "past its time") row.expires_at = new Date(Date.now() - 60000).toISOString();
  return { id: String(row.id), t: String(made.json.answer_token), r: String(made.json.read_token) };
}

async function status(query: string, headers: Record<string, string> = {}) {
  const res = await call("status?" + query, { headers });
  return { status: res.status, body: await res.json() as Record<string, unknown> };
}
const keys = (body: Record<string, unknown>) => Object.keys(body).sort();

Deno.test("the recipient of a waiting clarification gets the question and the brand", async () => {
  for (const brand of BRANDS) {
    const { id, t } = await setup("pending", brand);
    const res = await status(`id=${id}&t=${t}`);
    assertEquals(res.status, 200, "status");
    assertEquals(res.body.status, "pending", "state");
    assertEquals(res.body.brand_variant, brand, "brand_variant");
    assertEquals(res.body.question, QUESTION, "question");
    assert(!("answer" in res.body) && !("answers" in res.body), "no answer field");
  }
});

Deno.test("the recipient of an answered clarification gets the brand, and no answer", async () => {
  for (const brand of BRANDS) {
    const { id, t } = await setup("answered", brand);
    const res = await status(`id=${id}&t=${t}`);
    assertEquals(res.status, 200, "status");
    assertEquals(keys(res.body), ["answered_at", "asker", "brand_variant", "request_id", "status"], "fields");
    assertEquals(res.body.status, "answered", "state");
    assertEquals(res.body.brand_variant, brand, "brand_variant");
    assertEquals(res.body.asker, "Maya", "asker");
    const text = JSON.stringify(res.body);
    for (const hidden of [ANSWER, "Dana", QUESTION, "Hartwell", "Monday"]) {
      assert(!text.includes(hidden), `the reply does not hold "${hidden}": ${text}`);
    }
  }
});

Deno.test("every authorized caller of an expired clarification gets the brand and nothing more", async () => {
  for (const state of ["expired", "past its time"] as const) {
    for (const brand of BRANDS) {
      const { id, t, r } = await setup(state, brand);
      const callers: [string, string, Record<string, string>][] = [
        ["the answer token", `id=${id}&t=${t}`, {}],
        ["the read token in the query", `id=${id}&r=${r}`, {}],
        ["the read token in a header", `id=${id}`, { "x-read-token": r }],
        ["the account of the asker", `id=${id}`, { authorization: "Bearer " + addSession(ASKER) }],
        ["the account of the recipient", `id=${id}`, { authorization: "Bearer " + addSession(RECIPIENT) }],
      ];
      for (const [who, query, headers] of callers) {
        const res = await status(query, headers);
        assertEquals(res.status, 200, `${state}, ${who}: status`);
        assertEquals(res.body, { request_id: id, status: "expired", brand_variant: brand }, `${state}, ${who}: body`);
      }
    }
  }
});

Deno.test("the asker of an answered clarification still gets the answer and the brand", async () => {
  const { id, r } = await setup("answered", "please-clarify");
  const res = await status(`id=${id}&r=${r}`);
  assertEquals(res.status, 200, "status");
  assertEquals(res.body.status, "answered", "state");
  assertEquals(res.body.answer, ANSWER, "answer");
  assertEquals(res.body.answered_by, "Dana", "answered_by");
  assertEquals(res.body.brand_variant, "please-clarify", "brand_variant");
});

Deno.test("a caller who proves nothing gets a 401 with no row data, in every state", async () => {
  for (const state of STATES) {
    for (const brand of BRANDS) {
      const { id, t, r } = await setup(state, brand);
      const callers: [string, string, Record<string, string>][] = [
        ["a wrong answer token", `id=${id}&t=${t}x`, {}],
        ["a wrong read token", `id=${id}&r=${r}x`, {}],
        ["the read token given as the answer token", `id=${id}&t=${r}`, {}],
        ["the answer token given as the read token", `id=${id}&r=${t}`, {}],
        ["another account", `id=${id}`, { authorization: "Bearer " + addSession(STRANGER) }],
      ];
      for (const [who, query, headers] of callers) {
        const res = await status(query, headers);
        assertEquals(res.status, 401, `${state}, ${who}: status`);
        assertEquals(res.body, { error: "unauthorized" }, `${state}, ${who}: body`);
      }
      // No credential at all: the function answers before it reads the row.
      const bare = await status(`id=${id}`);
      assertEquals(bare.status, 401, `${state}, no credential: status`);
      assertEquals(keys(bare.body), ["detail", "error"], `${state}, no credential: fields`);
      assertEquals(bare.body.error, "unauthorized", `${state}, no credential: error`);
      for (const word of ROW_WORDS) {
        assert(!JSON.stringify(bare.body).includes(word), `${state}, no credential: the reply does not hold "${word}"`);
      }
    }
  }
});

Deno.test("an id with no clarification gets a 404 with no row data", async () => {
  const { t, r } = await setup("answered", "please-clarify");
  const missing = crypto.randomUUID();
  for (const query of [`id=${missing}&t=${t}`, `id=${missing}&r=${r}`, `id=${missing}&t=anything`]) {
    const res = await status(query);
    assertEquals(res.status, 404, `${query}: status`);
    assertEquals(res.body, { error: "not_found" }, `${query}: body`);
  }
});
