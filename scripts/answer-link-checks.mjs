// Checks of answer-link replies for the hosted check (scripts/eval.mjs). Each function only reads a
// reply that the caller already has. This file sends no request. tests/hosted-check.test.ts tests it.

// The hosted web app has two addresses. Only the Grill Them one has a Please Clarify domain beside it.
export const HOSTED_GRILL = /^https:\/\/(www\.)?grillthem\.app$/;
export const GRILL_ORIGIN = "https://grillthem.app";
export const CLARIFY_ORIGIN = "https://pleaseclarify.com";

export function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}

function originOf(url) {
  try {
    return new URL(url).origin;
  } catch {
    return "";
  }
}

const has = (json, key) => Object.prototype.hasOwnProperty.call(json ?? {}, key);
const isRecord = (json) => Boolean(json) && typeof json === "object" && !Array.isArray(json);

// What the status function says to a call that has no credential at all
// (supabase/functions/status/index.ts). A call with a wrong credential gets the error and nothing else.
export const NO_CREDENTIAL_DETAIL = "Provide read token (?r=), answer token (?t=), or owner Authorization bearer.";
const REFUSED = {
  "no-credential": { error: "unauthorized", detail: NO_CREDENTIAL_DETAIL },
  "wrong-token": { error: "unauthorized" },
};

// Every field that a status reply to an authorized caller can hold. A refused reply holds none of them.
export const ROW_FIELDS = [
  "request_id", "status", "asker", "question", "context", "options", "questions", "answers", "answer",
  "answered_by", "answered_at", "expires_at", "parent_grill_id", "buddy_id", "brand_variant", "untrusted_note",
];

// A refused status reply. `kind` is "no-credential" (no token and no account) or "wrong-token".
// It passes only for status 401 and a body with exactly the fields and values of that refusal.
export function refusedStatus(res, kind) {
  const want = REFUSED[kind];
  if (!want) throw new Error(`unknown refusal: ${kind}`);
  const body = isRecord(res?.json) ? res.json : {};
  const keys = Object.keys(body).sort();
  const wanted = Object.keys(want).sort();
  const rowFields = keys.filter((key) => ROW_FIELDS.includes(key));
  const exact = keys.length === wanted.length && wanted.every((key, i) => keys[i] === key && body[key] === want[key]);
  const pass = Boolean(res) && !res.error && res.status === 401 && exact && rowFields.length === 0;
  const detail = pass
    ? `401; fields: ${keys.join(", ")}`
    : `status ${res?.status ?? 0}; fields: ${keys.join(", ") || "(none)"}; expected: ${wanted.join(", ")}; row fields: ${rowFields.join(", ") || "(none)"}`;
  return { pass, keys, rowFields, detail };
}

// Where the links of a new Please Clarify clarification must be. `base` is the address of the web app
// that the check calls, and `body` is the reply to the create call.
// The answer page is on the Please Clarify domain only when `base` is the hosted Grill Them address.
// The two API addresses are on the hosted Grill Them address then. With any other `base`, all three
// links are on `base`.
export function clarifyLinks(base, body) {
  const reply = isRecord(body) ? body : {};
  const hosted = HOSTED_GRILL.test(base);
  const pageBase = hosted ? CLARIFY_ORIGIN : base;
  const apiBase = hosted ? GRILL_ORIGIN : base;
  const page = typeof reply.answer_page_url === "string" ? reply.answer_page_url : "";
  const api = [reply.answer_url, reply.status_url].map((url) => (typeof url === "string" ? url : ""));
  const pageOk = typeof reply.request_id === "string" && reply.request_id !== "" && page.startsWith(`${pageBase}/a/${reply.request_id}?t=`);
  const apiOk = api.every((url) => originOf(url) === originOf(apiBase) && originOf(apiBase) !== "");
  return {
    pass: pageOk && apiOk,
    pageOk,
    apiOk,
    pageHost: hostOf(page),
    expectedPageHost: hostOf(pageBase),
    apiHosts: api.map(hostOf),
    expectedApiHost: hostOf(apiBase),
  };
}

// The fields that hold what the recipient wrote, or the name they gave. `answer` is the text, and
// `answers` is the structured form of the same answer. The holder of the answer token gets none of them.
export const ANSWER_FIELDS = ["answer", "answers", "answered_by"];

export function answerFieldsIn(json) {
  return ANSWER_FIELDS.filter((key) => has(json, key));
}

// The status reply for the answer token of a Please Clarify clarification, in the state `state`.
// It must name the brand. After the answer, it must hold no answer field, with or without a value.
export function clarifyStatus(reply, state) {
  const json = isRecord(reply?.json) ? reply.json : {};
  const leaked = state === "answered" ? answerFieldsIn(json) : [];
  const pass = Boolean(reply) && !reply.error && reply.status === 200 && json.status === state && json.brand_variant === "please-clarify" && leaked.length === 0;
  return { pass, leaked };
}
