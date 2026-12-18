// Voice and screen clips: the recording function issues upload URLs, the answer function keeps the clips that
// went out with the answer and deletes the rest, and the status function gives the asker links to them.
import { addSession, assert, assertEquals, call, create, reset, settle, storage, tables } from "./harness.ts";

const ASKER = "44444444-4444-4444-8444-444444444444";
const QUESTIONS = [
  { id: "steps", prompt: "Walk us through how you send an invoice today.", options: [] },
  { id: "tool", prompt: "Which tool do you use?", options: ["QuickBooks", "Xero"] },
];

async function setup() {
  reset();
  const made = await create(
    { source: "app", asker: "Maya", questions: QUESTIONS, brand_variant: "please-clarify" },
    { authorization: "Bearer " + addSession(ASKER) },
  );
  assertEquals(made.status, 201, "create status");
  return { id: String(tables.grills[0].id), t: String(made.json.answer_token), r: String(made.json.read_token) };
}

async function issue(id: string, t: string, body: Record<string, unknown> = {}) {
  const res = await call("recording", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + t },
    body: JSON.stringify({ request_id: id, mime: "video/webm;codecs=vp9,opus", bytes: 1000, ...body }),
  });
  return { status: res.status, json: await res.json() };
}

async function answer(id: string, t: string, recordings: unknown) {
  return await call("answer", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + t },
    body: JSON.stringify({
      request_id: id,
      answers: {
        steps: { selected: [], otherText: "(Answered with a screen recording)" },
        tool: { selected: ["Xero"] },
      },
      answered_by: "Dana",
      recordings,
    }),
  });
}

Deno.test("an answer link gets an upload URL for one clip, in the folder of its clarification", async () => {
  const { id, t } = await setup();
  const res = await issue(id, t);
  assertEquals(res.status, 200, "issue status");
  assert(res.json.path.startsWith(id + "/") && res.json.path.endsWith(".webm"), `path: ${res.json.path}`);
  assert(String(res.json.upload_url).includes("/storage/v1/object/upload/sign/answer-recordings/"), "upload url");
  assertEquals(storage.signed, [res.json.path], "signed the path");
  const listed = tables.grills[0].recordings as { path: string; sent: boolean; mime: string }[];
  assertEquals(listed.map((c) => [c.path, c.sent, c.mime]), [[res.json.path, false, "video/webm"]], "listed, not sent");
  await settle();
});

Deno.test("a wrong token, an unknown type, a huge file and a settled clarification get no upload URL", async () => {
  const { id, t } = await setup();
  assertEquals((await issue(id, "wrong-token")).status, 401, "wrong token");
  assertEquals((await issue(id, t, { mime: "application/pdf" })).status, 415, "pdf");
  assertEquals((await issue(id, t, { bytes: 300 * 1024 * 1024 })).status, 413, "too large");
  tables.grills[0].status = "expired";
  assertEquals((await issue(id, t)).status, 410, "expired");
  tables.grills[0].status = "answered";
  assertEquals((await issue(id, t)).status, 409, "answered");
  assertEquals(storage.signed.length, 0, "nothing signed");
});

Deno.test("the answer keeps the clips it names, deletes the rest, and the asker gets links", async () => {
  const { id, t, r } = await setup();
  const keep = (await issue(id, t)).json.path;
  const retake = (await issue(id, t, { mime: "audio/webm" })).json.path;
  const res = await answer(id, t, [{ path: keep, question: "steps", kind: "screen", duration_ms: 42000 }]);
  assertEquals(res.status, 200, "answer status");
  await settle();
  assertEquals(storage.removed, [retake], "the retake is deleted");
  const row = tables.grills[0];
  const sent = (row.recordings as { path: string; sent: boolean }[]).filter((c) => c.sent).map((c) => c.path);
  assertEquals(sent, [keep], "only the named clip is sent");

  const status = await call(`status?id=${id}&r=${r}`);
  const body = await status.json();
  assertEquals(body.recordings.length, 1, "one link");
  assertEquals(
    [body.recordings[0].question, body.recordings[0].kind, body.recordings[0].duration_ms],
    ["steps", "screen", 42000],
    "clip details",
  );
  assert(String(body.recordings[0].url).includes(keep), "the link names the clip");

  const recipient = await (await call(`status?id=${id}&t=${t}`)).json();
  assertEquals(recipient.recordings, undefined, "the answer link sees no clip links");
});

Deno.test("two uploads at once both stay listed", async () => {
  const { id, t } = await setup();
  const [a, b] = await Promise.all([issue(id, t), issue(id, t, { mime: "audio/webm" })]);
  const listed = (tables.grills[0].recordings as { path: string }[]).map((c) => c.path).sort();
  assertEquals(listed, [a.json.path, b.json.path].sort(), "both listed");
  await settle();
});

Deno.test("a walkthrough answers every question with one clip", async () => {
  const { id, t } = await setup();
  const path = (await issue(id, t)).json.path;
  const res = await answer(id, t, [{ path, question: "all", kind: "screen" }]);
  assertEquals(res.status, 200, "answer status");
  await settle();
});

Deno.test("an answer cannot name a clip it was not given, or a question that is not there", async () => {
  const { id, t } = await setup();
  const path = (await issue(id, t)).json.path;
  const other = "11111111-1111-4111-8111-111111111111/evil.webm";
  assertEquals((await answer(id, t, [{ path: other, question: "steps", kind: "screen" }])).status, 400, "foreign path");
  assertEquals((await answer(id, t, [{ path, question: "nope", kind: "screen" }])).status, 400, "unknown question");
  assertEquals((await answer(id, t, [{ path, question: "steps", kind: "film" }])).status, 400, "unknown kind");
  assertEquals(tables.grills[0].status, "pending", "still pending");
  await settle();
});

Deno.test("the sweep deletes the clips of an expired clarification", async () => {
  const { id, t } = await setup();
  const first = (await issue(id, t)).json.path;
  await settle();
  tables.grills[0].status = "expired";
  // Another clarification's upload runs the sweep.
  const other = await setup2();
  await issue(other.id, other.t);
  await settle();
  assert(storage.removed.includes(first), "the expired clip is deleted");
  assert(tables.grills.find((g) => g.id === id)?.recordings_purged_at, "marked as purged");
});

// A second clarification next to the first, without a reset.
async function setup2() {
  const made = await create(
    { source: "app", asker: "Maya", questions: QUESTIONS, brand_variant: "please-clarify" },
    { authorization: "Bearer " + addSession(ASKER) },
  );
  return { id: String(made.json.request_id), t: String(made.json.answer_token) };
}
