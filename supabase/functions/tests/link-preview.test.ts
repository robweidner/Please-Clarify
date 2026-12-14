// The first name in the public link preview of a Please Clarify answer link.
// - The grill function stores a first name only with the permission of the asker, for an account, on a
//   Please Clarify clarification. It stores one first name and nothing else of the asker text.
// - The preview function gives that name to a caller with no credential, and gives nothing else. Every
//   id with no stored name gets the same reply, so the function does not show which ids exist.
import {
  addKey,
  addSession,
  assert,
  assertEquals,
  call,
  create,
  reset,
  tables,
  tool,
} from "./harness.ts";

const ASKER = "77777777-7777-4777-8777-777777777777";
const QUESTION = "Which day works for our first call?";
const ask = {
  asker: "Maya Okafor",
  question: QUESTION,
  options: ["Monday", "Tuesday"],
  context: "For the Hartwell kitchen.",
  recipient: "Dana",
};
const named = { ...ask, brand_variant: "please-clarify", public_first_name: true };
// Text of the row that a preview must never hold.
const PRIVATE = ["Okafor", "first call", "Monday", "Tuesday", "Hartwell", "Dana", "please-clarify", "pending", "answered"];

function resetWithName() {
  reset();
  tables.confirmed_preview_names.push({ owner_id: ASKER, first_name: "Maya" });
}

const session = () => ({ authorization: "Bearer " + addSession(ASKER) });
async function preview(query: string, init: RequestInit = {}) {
  const res = await call("preview" + query, init);
  return { status: res.status, headers: res.headers, text: await res.text() };
}
const ANONYMOUS = '{"first_name":null}';

Deno.test("a create stores the first name of the asker only with the permission, an account and the Please Clarify brand", async () => {
  resetWithName();
  // The permission, an account by session, the Please Clarify brand.
  const bySession = await create(named, session());
  assertEquals(bySession.status, 201, "status with a session");
  assertEquals(bySession.json.preview_first_name, "Maya", "reply with a session");
  assertEquals(tables.grills[0].preview_first_name, "Maya", "row with a session");
  // The same with an API key.
  const byKey = await create(named, { authorization: "Bearer " + await addKey(ASKER) });
  assertEquals(byKey.status, 201, "status with a key");
  assertEquals(byKey.json.preview_first_name, "Maya", "reply with a key");
  assertEquals(tables.grills[1].preview_first_name, "Maya", "row with a key");

  // Each of these creates works, and each one stores no name.
  const anonymous: [string, Record<string, unknown>, Record<string, string>][] = [
    ["no permission named", { ...named, public_first_name: undefined }, session()],
    ["the permission is false", { ...named, public_first_name: false }, session()],
    ["no account", named, {}],
    ["no brand named", { ...named, brand_variant: undefined }, session()],
    ["a Grill Them clarification", { ...named, brand_variant: "grill-them" }, session()],
    ["the demo", { ...named, source: "try_it" }, {}],
  ];
  for (const [why, body, headers] of anonymous) {
    const before = tables.grills.length;
    const res = await create(body, headers);
    assertEquals(res.status, 201, `${why}: status`);
    assertEquals(res.json.preview_first_name, null, `${why}: reply`);
    assertEquals(tables.grills.length, before + 1, `${why}: one row`);
    // The create does not send the column, so it also works on a database that does not have it yet.
    assert(!("preview_first_name" in tables.grills.at(-1)!), `${why}: the row has no preview_first_name`);
  }
});

Deno.test("a create stores one first name and never the rest of the asker text", async () => {
  resetWithName();
  for (const asker of ["Client Acme", "Okafor", "Rob’s agent", "MCP agent", "Other Person"]) {
    const res = await create({ ...named, asker, first_name: "Other", asker_user_id: "other" }, session());
    assertEquals(res.json.preview_first_name, "Maya", asker);
    assertEquals(tables.grills.at(-1)!.asker, asker, "legacy private label");
  }
  const other = await create(named, { authorization: "Bearer " + addSession(crypto.randomUUID()) });
  assertEquals(other.json.preview_first_name, null, "no confirmation for this account");
  tables.confirmed_preview_names.length = 0;
  assertEquals((await create(named, session())).json.preview_first_name, null, "after clearing");
  assertEquals(tables.grills[0].preview_first_name, "Maya", "existing snapshot");
});

Deno.test("a permission that is not true or false is refused, and nothing is made", async () => {
  resetWithName();
  for (const value of [null, "true", "yes", 1, 0, {}, [], "Maya"]) {
    const res = await create({ ...named, public_first_name: value }, session());
    assertEquals(res.status, 400, `${JSON.stringify(value)}: status`);
    assertEquals(res.json.error, "invalid_public_first_name", `${JSON.stringify(value)}: error`);
  }
  assertEquals(tables.grills.length, 0, "rows");
  assertEquals(tables.create_reservations.length, 0, "reservations");
});

Deno.test("the preview function gives the first name and nothing else", async () => {
  resetWithName();
  const made = await create(named, session());
  const id = String(made.json.request_id);
  const res = await preview(`?id=${id}`);
  assertEquals(res.status, 200, "status");
  assertEquals(res.text, '{"first_name":"Maya"}', "body");
  assertEquals(res.headers.get("cache-control"), "no-store", "cache-control");
  assertEquals(res.headers.get("access-control-allow-origin"), null, "no CORS header");
  for (const word of PRIVATE) assert(!res.text.includes(word), `the reply does not hold "${word}"`);
});

Deno.test("every id with no stored name gets the same reply as an id with no clarification", async () => {
  resetWithName();
  const noPermission = await create({ ...named, public_first_name: false }, session());
  const noAccount = await create(named);
  const grillThem = await create({ ...named, brand_variant: "grill-them" }, session());
  tables.confirmed_preview_names.length = 0;
  const noName = await create({ ...named, asker: "MCP agent" }, session());
  const queries: [string, string][] = [
    ["an id with no clarification", `?id=${crypto.randomUUID()}`],
    ["a clarification with no permission", `?id=${noPermission.json.request_id}`],
    ["a clarification of a caller with no account", `?id=${noAccount.json.request_id}`],
    ["a Grill Them clarification", `?id=${grillThem.json.request_id}`],
    ["a clarification whose asker text is no first name", `?id=${noName.json.request_id}`],
    ["text that is not an id", "?id=not-an-id"],
    ["a filter in the place of the id", "?id=is.null"],
    ["an empty id", "?id="],
    ["no id", ""],
    ["a valid answer token beside an id with no name", `?id=${noPermission.json.request_id}&t=${noPermission.json.answer_token}`],
    ["a valid read token beside an id with no name", `?id=${noPermission.json.request_id}&r=${noPermission.json.read_token}`],
  ];
  for (const [who, query] of queries) {
    const res = await preview(query);
    assertEquals(res.status, 200, `${who}: status`);
    assertEquals(res.text, ANONYMOUS, `${who}: body`);
    assertEquals(res.headers.get("cache-control"), "no-store", `${who}: cache-control`);
  }
});

Deno.test("a preview read takes no token, uses up no token and changes nothing", async () => {
  resetWithName();
  const made = await create(named, session());
  const id = String(made.json.request_id);
  const before = JSON.stringify(tables.grills);
  // With no token, with the right one, with a wrong one and with an account: the reply is the same.
  const replies = [
    await preview(`?id=${id}`),
    await preview(`?id=${id}&t=${made.json.answer_token}`),
    await preview(`?id=${id}&t=wrong`),
    await preview(`?id=${id}&r=${made.json.read_token}`),
    await preview(`?id=${id}`, { headers: session() }),
  ];
  for (const res of replies) assertEquals([res.status, res.text], [200, '{"first_name":"Maya"}'], "reply");
  assertEquals(JSON.stringify(tables.grills), before, "the row did not change");
  // The answer token still answers once.
  const answer = () =>
    call("answer", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + made.json.answer_token },
      body: JSON.stringify({ request_id: id, answer: "Tuesday", answered_by: "Dana" }),
    });
  assertEquals((await answer()).status, 200, "the first answer");
  assert((await answer()).status !== 200, "the token answers one time only");
});

Deno.test("the preview keeps the name in every state of the clarification", async () => {
  for (const state of ["pending", "answered", "expired", "past its time"]) {
    resetWithName();
    const made = await create(named, session());
    const row = tables.grills[0];
    if (state === "answered") Object.assign(row, { status: "answered", answer: "Tuesday", answered_by: "Dana" });
    if (state === "expired") row.status = "expired";
    if (state === "past its time") row.expires_at = new Date(Date.now() - 60000).toISOString();
    const res = await preview(`?id=${made.json.request_id}`);
    // A preview that changed with the state would tell a caller with no token that the state changed.
    assertEquals([res.status, res.text], [200, '{"first_name":"Maya"}'], state);
  }
});

Deno.test("a stored value that is not one first name gives the anonymous reply", async () => {
  resetWithName();
  // The database refuses these values. The function checks again, in case a row holds one.
  for (const value of ["Maya Okafor", "maya@example.com", "M", "Maya2", "<b>Maya</b>", "", 7, true, { name: "Maya" }, ["Maya"]]) {
    const made = await create(named, session());
    tables.grills.at(-1)!.preview_first_name = value;
    const res = await preview(`?id=${made.json.request_id}`);
    assertEquals([res.status, res.text], [200, ANONYMOUS], JSON.stringify(value));
  }
});

Deno.test("the preview function answers GET only, and a database failure names no one", async () => {
  resetWithName();
  const made = await create(named, session());
  const id = String(made.json.request_id);
  for (const method of ["POST", "PUT", "DELETE", "OPTIONS"]) {
    const res = await preview(`?id=${id}`, { method });
    assertEquals(res.status, 405, method);
    assert(!res.text.includes("Maya"), `${method}: no name`);
  }
  // The stand-in database answers 404 for a table that it does not have.
  const grills = tables.grills;
  delete tables.grills;
  try {
    for (const query of [`?id=${id}`, `?id=${crypto.randomUUID()}`]) {
      const res = await preview(query);
      assertEquals([res.status, res.text], [503, '{"error":"db_error"}'], query);
    }
  } finally {
    tables.grills = grills;
  }
});

Deno.test("the preview function reads one column and takes no secret from the request", async () => {
  const source = await Deno.readTextFile(new URL("../preview/index.ts", import.meta.url));
  const code = source.split("\n").filter((line) => !line.trim().startsWith("//")).join("\n");
  assertEquals(code.match(/select=[a-z_,*]+/g), ["select=preview_first_name"], "the columns that the function reads");
  // The one value that it takes from the request is the id.
  assertEquals(code.match(/searchParams\.get\("[a-z_]+"\)/g), ['searchParams.get("id")'], "query fields");
  assert(!/req\.headers|req\.json|req\.text/.test(code), "the function reads no header and no body");
});

Deno.test("the status function does not hold the preview name", async () => {
  resetWithName();
  const made = await create(named, session());
  const id = made.json.request_id;
  const replies = [
    await call(`status?id=${id}&t=${made.json.answer_token}`),
    await call(`status?id=${id}&r=${made.json.read_token}`),
    await call(`status?id=${id}`, { headers: session() }),
  ];
  for (const res of replies) {
    assertEquals(res.status, 200, "status");
    assert(!("preview_first_name" in await res.json()), "no preview_first_name field");
  }
});

Deno.test("the MCP tool passes the permission and the brand on, and says what the preview shows", async () => {
  resetWithName();
  const args = { question: QUESTION, options: ["Monday", "Tuesday"] };
  const key = { authorization: "Bearer " + await addKey(ASKER) };
  const shown = await tool("ask_for_clarification", { ...args, brand_variant: "please-clarify", public_first_name: true }, key);
  assertEquals(shown.isError, false, "isError");
  assertEquals(shown.data.preview_first_name, "Maya", "result with a key");
  assertEquals(tables.grills[0].brand_variant, "please-clarify", "stored brand");
  assertEquals(tables.grills[0].preview_first_name, "Maya", "stored name");

  // With no key the clarification is made and the preview stays anonymous.
  const noKey = await tool("ask_for_clarification", { ...args, brand_variant: "please-clarify", public_first_name: true });
  assertEquals([noKey.isError, noKey.data.preview_first_name], [false, null], "result with no key");
  // A call that names neither field is a Grill Them clarification with an anonymous preview, as before.
  const plain = await tool("ask_for_clarification", args, key);
  assertEquals([plain.isError, plain.data.preview_first_name], [false, null], "plain result");
  assertEquals(tables.grills[2].brand_variant, "grill-them", "plain brand");
  assert(!("preview_first_name" in tables.grills[2]), "plain row has no preview_first_name");
  // A permission that is not true or false is an error of the tool.
  const wrong = await tool("ask_for_clarification", { ...args, brand_variant: "please-clarify", public_first_name: null }, key);
  assertEquals([wrong.isError, wrong.data.error], [true, "invalid_public_first_name"], "wrong permission");
});

Deno.test("older unconfirmed snapshots are anonymous and excess reader misses are bounded", async () => {
  resetWithName();
  const id = crypto.randomUUID();
  tables.grills.push({ id, brand_variant: "please-clarify", preview_first_name: "Client" });
  assertEquals((await preview(`?id=${id}`)).text, ANONYMOUS, "older draft snapshot");
  const replies = await Promise.all(Array.from({ length: 65 }, () => preview(`?id=${crypto.randomUUID()}`)));
  assert(replies.some(reply => reply.status === 429), "miss budget");
  assertEquals((await preview(`?id=${id}`)).status, 200, "cached result under load");
});
