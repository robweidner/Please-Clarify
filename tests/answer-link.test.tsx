// Run: npm test. The answer page while its brand is not known, the rule that picks a look, and the link
// preview of a Please Clarify answer link. Pages render to HTML with React's server renderer (no browser,
// no network).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import AnswerPage, { AnswerView, linkBrand } from "@/app/a/[id]/AnswerPage";
import GrillAnswer from "@/app/a/[id]/GrillAnswer";
import type { AnswerLink } from "@/app/a/[id]/useAnswerLink";
import { REVIEW_STATES, reviewInfo, reviewOpen, reviewState, type ReviewEnv } from "@/app/a/review/states";
import ClarifyAnswer, { ClientSettled } from "@/components/clarify/ClarifyAnswer";
import { BRAND_TITLE, NEUTRAL_THEME, NEUTRAL_TITLE, hasCredentials, knownBrand, readReply, type Info } from "@/lib/answer-link";
import { PREVIEW_SIZE, isPreviewFirstName, previewLines, previewMetadata, previewTitle } from "@/lib/clarify/preview";
import { PreviewCard } from "@/lib/clarify/preview-card";
import { functionsUrl } from "@/lib/cloud/functions-url";
import { fetchPreviewFirstName } from "@/lib/cloud/preview-name";

function link(info: Info | null, extra: Partial<AnswerLink> = {}): AnswerLink {
  return { info, loadErr: false, unavailable: false, load: () => {}, state: "idle", sent: "", error: "", submit: async () => false, ...extra };
}
const html = (state: AnswerLink, focus = false) => renderToStaticMarkup(<AnswerView link={state} focus={focus} />);
// The words a person reads, without the markup.
const words = (markup: string) => markup.replace(/<svg.*?<\/svg>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

// A waiting Clarification whose reply names no brand. Every private field has a value the tests can look for.
const waiting: Info = {
  request_id: "id-1", status: "pending", asker: "Maya Okafor", context: "For the Hartwell kitchen.",
  questions: [{ id: "day", header: "Day", prompt: "Which day works for our first call?", allowOther: true, options: [{ label: "Tuesday" }, { label: "Thursday" }] }],
};
const PRIVATE = [/Maya/, /Okafor/, /Hartwell/, /Which day/, /Tuesday/, /Thursday/, /id-1/];
// Names, marks and words of either product, and the things a neutral screen never has.
const BRANDED = [/grill/i, /clarify/i, /data-brand/, /buddy/i, /amber/, /sage/, /paper/, /font-display/, /sign in/i, /account/i, /<a /, /<img/, /<footer/];

const NEUTRAL: Record<string, AnswerLink> = {
  loading: link(null),
  unavailable: link(null, { unavailable: true }),
  failed: link(null, { loadErr: true }),
  question: link(waiting),
  sent: link(waiting, { state: "done", sent: "Thursday" }),
  answered: link({ request_id: "id-1", status: "answered", asker: "Maya Okafor" }),
  expired: link({ request_id: "id-1", status: "expired" }),
};

describe("brand of an answer link", () => {
  it("is the brand that a valid reply names", () => {
    assert.equal(knownBrand("please-clarify"), "please-clarify");
    assert.equal(knownBrand("grill-them"), "grill-them");
  });

  it("is nothing for a missing, empty or unknown value", () => {
    for (const value of [undefined, null, "", " ", "something-else", "Please-Clarify", "please-clarify ", "pleaseclarify.com", 1, true, {}, ["please-clarify"]])
      assert.equal(knownBrand(value), null, JSON.stringify(value));
  });

  it("is nothing for a link that cannot be opened and for a failed read, whatever else the state holds", () => {
    const branded: Info = { ...waiting, brand_variant: "please-clarify" };
    assert.equal(linkBrand(link(branded)), "please-clarify");
    assert.equal(linkBrand(link(branded, { unavailable: true })), null);
    assert.equal(linkBrand(link(branded, { loadErr: true })), null);
    assert.equal(linkBrand(link(null)), null);
  });

  it("wins over the domain: the page takes no host, only the reply", () => {
    const clarify = html(link({ ...waiting, brand_variant: "please-clarify" }));
    assert.equal(clarify, renderToStaticMarkup(<ClarifyAnswer link={link({ ...waiting, brand_variant: "please-clarify" })} />));
    assert.match(clarify, /data-brand="please-clarify"/);
    const grill = html(link({ ...waiting, brand_variant: "grill-them" }));
    assert.equal(grill, renderToStaticMarkup(<GrillAnswer link={link({ ...waiting, brand_variant: "grill-them" })} />));
    for (const state of ["answered", "expired"] as const) {
      assert.match(html(link({ status: state, brand_variant: "please-clarify" })), /data-brand="please-clarify"/, state);
      assert.doesNotMatch(html(link({ status: state, brand_variant: "grill-them" })), /data-answer-look|data-brand="please-clarify"/, state);
    }
  });

  it("stays neutral when a valid reply names no brand the page knows", () => {
    for (const brand of [undefined, "", "something-else", "Please-Clarify"]) {
      for (const status of ["pending", "answered", "expired"]) {
        const markup = html(link({ ...waiting, status, brand_variant: brand }));
        assert.match(markup, /data-answer-look="neutral"/, `${status} ${brand}`);
        assert.doesNotMatch(markup, /data-brand/, `${status} ${brand}`);
      }
    }
  });

  it("has a neutral title and color, and one title for each product", () => {
    assert.equal(NEUTRAL_TITLE, "Answer link");
    assert.equal(NEUTRAL_THEME, "#ffffff");
    assert.deepEqual(BRAND_TITLE, { "grill-them": "A quick question for you", "please-clarify": "A question for you" });
  });
});

describe("reading an answer link", () => {
  it("needs an id and a token before it asks the server", () => {
    assert.equal(hasCredentials("id", "token"), true);
    for (const [id, t] of [["", "token"], ["id", ""], ["", ""], ["  ", "token"], ["id", "  "]]) assert.equal(hasCredentials(id, t), false);
  });

  it("is ready for a waiting, an answered and an expired Clarification", () => {
    for (const status of ["pending", "answered", "expired"]) {
      const body = { request_id: "id-1", status, brand_variant: "please-clarify" };
      assert.deepEqual(readReply(200, body), { kind: "ready", info: body }, status);
    }
  });

  it("gives one result for every reason a link cannot be opened", () => {
    const unavailable = { kind: "unavailable" };
    assert.deepEqual(readReply(401, { error: "unauthorized" }), unavailable);
    assert.deepEqual(readReply(404, { error: "not_found" }), unavailable);
    assert.deepEqual(readReply(400, { error: "id required" }), unavailable);
    assert.deepEqual(readReply(403, null), unavailable);
    assert.deepEqual(readReply(410, { error: "gone" }), unavailable);
    // A good status with a state the page does not know.
    assert.deepEqual(readReply(200, { status: "invalid" }), unavailable);
    assert.deepEqual(readReply(200, { error: "unauthorized" }), unavailable);
    // Row data in a refused reply never reaches the page.
    assert.deepEqual(readReply(401, { error: "unauthorized", status: "pending", asker: "Maya", brand_variant: "please-clarify" }), unavailable);
  });

  it("calls a read that did not work a failure, so the page offers to try again", () => {
    const failed = { kind: "failed" };
    for (const status of [500, 502, 503, 504, 408, 425, 429]) assert.deepEqual(readReply(status, { error: "x" }), failed, String(status));
    for (const body of [null, undefined, "<html>", 7, []]) assert.deepEqual(readReply(200, body), failed, JSON.stringify(body));
  });
});

describe("neutral answer page", () => {
  it("is the first paint of every link, before any reply", () => {
    const first = renderToStaticMarkup(<AnswerPage id="any-id" t="any-token" />);
    assert.equal(first, html(NEUTRAL.loading));
    assert.match(first, /data-answer-look="neutral"/);
    assert.match(first, /data-screen="loading"/);
    assert.equal(words(first), "Opening the link…");
    assert.doesNotMatch(first, /any-id|any-token/);
  });

  it("shows one unavailable screen for a missing token, a missing id, a wrong token and a missing record", () => {
    const screen = html(NEUTRAL.unavailable);
    assert.equal(words(screen), "This link is unavailable. Ask the person who sent it for a new link.");
    assert.match(screen, /data-screen="unavailable"/);
    assert.match(screen, /<h1[^>]*>This link is unavailable\.<\/h1>/);
    // No token and no id: the page does not ask the server.
    assert.equal(renderToStaticMarkup(<AnswerPage id="any-id" t="" />), screen);
    assert.equal(renderToStaticMarkup(<AnswerPage id="" t="any-token" />), screen);
    assert.equal(renderToStaticMarkup(<AnswerPage id="" t="" />), screen);
    // A wrong token (401) and a missing record (404) are the same read, so they are the same screen.
    assert.deepEqual(readReply(401, { error: "unauthorized" }), readReply(404, { error: "not_found" }));
    // The screen holds nothing of a record, even when the state still has one.
    const stale = html(link({ ...waiting, brand_variant: "please-clarify" }, { unavailable: true, sent: "Thursday" }));
    assert.equal(stale, screen);
    for (const pattern of PRIVATE) assert.doesNotMatch(screen, pattern);
    // A waiting reply with nothing to ask is unavailable too.
    assert.equal(html(link({ status: "pending", asker: "Maya Okafor" })), screen);
  });

  it("offers to try again after a failed read", () => {
    const screen = html(NEUTRAL.failed);
    assert.equal(words(screen), "We couldn’t open the link. Check your connection and try again. Try again");
    assert.match(screen, /data-screen="failed"/);
    assert.match(screen, /<button type="button"[^>]*min-h-12[^>]*>Try again<\/button>/);
    for (const pattern of PRIVATE) assert.doesNotMatch(html(link(waiting, { loadErr: true })), pattern);
  });

  it("lets a person answer a waiting question in full, with neutral styling", () => {
    const screen = html(NEUTRAL.question);
    assert.match(screen, /data-answer-look="neutral"/);
    assert.match(screen, />From Maya Okafor</);
    assert.match(screen, />For the Hartwell kitchen\.</);
    assert.match(screen, /Which day works for our first call\?/);
    assert.match(screen, /aria-pressed="false"[^>]*>.*Tuesday/);
    assert.match(screen, /aria-pressed="false"[^>]*>.*Thursday/);
    assert.match(screen, /Other…/);
    assert.match(screen, /<label[^>]* for="note-0"[^>]*>Add a note \(optional\)<\/label>/);
    assert.match(screen, /<label[^>]* for="answer-name"[^>]*>Your name \(optional\)<\/label>/);
    assert.match(screen, /<button[^>]* type="button" disabled=""[^>]*>Send answer<\/button>/);
    // The form is outside the live region, so a tap does not read the whole form again.
    assert.match(screen, /<div aria-live="polite" aria-atomic="true" data-screen="question"><\/div>/);
    const sending = html(link(waiting, { state: "sending" }));
    assert.match(sending, /Which day works for our first call\?/);
    const failed = html(link(waiting, { error: "network" }));
    assert.match(failed, /role="alert"[^>]*>We could not send your answer\. It is still here\. Please try again\./);
    assert.match(failed, /Which day works for our first call\?/);
  });

  it("shows several questions one at a time", () => {
    const two: Info = { ...waiting, questions: [...waiting.questions!, { id: "length", header: "Length", prompt: "How long should the call be?", allowOther: false, options: [{ label: "15 minutes" }] }] };
    const screen = html(link(two));
    assert.match(screen, />2 questions from Maya Okafor</);
    assert.match(screen, /Question 1 of 2/);
    assert.doesNotMatch(screen, /How long should the call be/);
    assert.match(screen, />Next</);
  });

  it("confirms an answer that was just sent, to the person who sent it", () => {
    const screen = html(NEUTRAL.sent);
    assert.match(screen, /data-screen="sent"/);
    assert.equal(words(screen), "Settled. Your answer was sent. You can close this page. Thursday");
    assert.doesNotMatch(screen, /Maya|Okafor|Hartwell/);
    assert.doesNotMatch(screen, /<button|<input|<textarea/);
  });

  it("replays no answer and no name on a reopened answered link", () => {
    const again = link({ request_id: "id-1", status: "answered", asker: "Maya Okafor", question: "Which day works for our first call?", options: ["Tuesday", "Thursday"], context: "For the Hartwell kitchen." }, { sent: "Thursday" });
    const screen = html(again);
    assert.match(screen, /data-screen="answered"/);
    assert.equal(words(screen), "This question has already been answered. You can close this page.");
    for (const pattern of PRIVATE) assert.doesNotMatch(screen, pattern);
    assert.equal(screen, html(NEUTRAL.answered));
  });

  it("says that an expired link has expired", () => {
    const screen = html(link({ request_id: "id-1", status: "expired", asker: "Maya Okafor", question: "Which day works for our first call?" }));
    assert.match(screen, /data-screen="expired"/);
    assert.equal(words(screen), "This link has expired. If you still need to answer, ask the sender for a new link.");
    for (const pattern of PRIVATE) assert.doesNotMatch(screen, pattern);
    assert.equal(screen, html(NEUTRAL.expired));
  });

  it("never shows a name, mark, color or link of either product", () => {
    for (const [name, state] of Object.entries(NEUTRAL)) {
      const screen = html(state);
      assert.match(screen, /^<main data-answer-look="neutral" class="answer-neutral [^"]*bg-white text-\[#202327\]/, name);
      for (const pattern of BRANDED) assert.doesNotMatch(screen, pattern, `${name}: ${pattern}`);
      // One heading on each screen, and one polite live region for the messages.
      assert.equal(screen.match(/<h1/g)?.length, 1, name);
      assert.equal(screen.match(/aria-live="polite"/g)?.length, 1, name);
    }
  });

  it("pairs every symbol with words and hides it from a screen reader", () => {
    for (const name of ["unavailable", "failed", "sent", "answered", "expired"]) {
      const screen = html(NEUTRAL[name]);
      assert.match(screen, /<svg aria-hidden="true" width="38" height="38"/, name);
      assert.ok(words(screen).length > 0, name);
    }
  });
});

// An answered link that someone opens again. The visitor can be a different person from the one who
// answered, so the fields below are what the page must not show. `answer` and `answered_by` are not in a
// reply for the answer token. They are here so that a later change cannot start to show them.
const reopened = (brand: string, more: Record<string, unknown> = {}) => ({
  request_id: "id-1", status: "answered", asker: "Maya Okafor", brand_variant: brand, question: "Which day works for our first call?",
  options: ["Tuesday", "Thursday"], context: "For the Hartwell kitchen.", answer: "Thursday", answered_by: "Dana Reyes", ...more,
}) as Info;

describe("reopened answered link on the Please Clarify page", () => {
  const screen = html(link(reopened("please-clarify")));

  it("says that the question is answered, in the words of the neutral screen, and nothing else", () => {
    assert.match(screen, /<h1[^>]*>This question has already been answered\.<\/h1><p[^>]*>You can close this page\.<\/p>/);
    assert.equal(
      words(screen),
      "This question has already been answered. You can close this page. Sent with Please Clarify . It never asks for passwords, codes or payment.",
    );
  });

  it("has the Please Clarify look, not the neutral one", () => {
    assert.match(screen, /^<main data-brand="please-clarify"/);
    assert.doesNotMatch(screen, /data-answer-look/);
    assert.match(screen, /<div role="status" class="[^"]*"><h1 class="m-0 font-display text-\[22px\] font-normal leading-7">/);
    assert.equal(screen, renderToStaticMarkup(<ClarifyAnswer link={link(reopened("please-clarify"))} />));
  });

  it("replays no answer, no name of the person who answered and no name of the asker", () => {
    for (const pattern of [...PRIVATE, /Dana/, /Reyes/, /has your answer/i, /your answer/i, /Thank you/i, /Settled/, /<button|<input|<textarea/]) assert.doesNotMatch(screen, pattern, String(pattern));
    // The screen is the same for every asker, answer and name, and with an answer left in the page state.
    const bare = html(link({ status: "answered", brand_variant: "please-clarify" }));
    assert.equal(screen, bare);
    assert.equal(html(link(reopened("please-clarify", { asker: "Rob", answer: "Tuesday", answered_by: "Sam" }))), bare);
    assert.equal(html(link(reopened("please-clarify"), { sent: "Thursday" })), bare);
  });

  it("is also what a visitor gets when the answer call finds the question already answered", () => {
    // The hook sets the state to answered and leaves `state` idle. Nothing was sent in this visit.
    assert.equal(html(link(reopened("please-clarify"), { state: "idle", sent: "", error: "" })), screen);
  });

  it("leaves the screen of an answer that was just sent as it is", () => {
    const sent = renderToStaticMarkup(<ClientSettled asker="Maya" submission={{ answers: {}, summary: "Thursday", name: "Dana", entries: [{ answer: "Thursday" }] }} />);
    assert.equal(words(sent), "Settled. Maya has your answer. Thursday Thank you, Dana. You can close this page.");
    assert.doesNotMatch(sent, /already been answered/);
  });
});

describe("reopened answered link on the Grill Them page", () => {
  const screen = html(link(reopened("grill-them")));

  it("says that the question is answered, in the words of the neutral screen", () => {
    assert.match(screen, /<div class="[^"]*" role="status"><p class="text-xl font-semibold leading-snug">This question has already been answered\.<\/p><p class="mt-2 text-white\/60">You can close this page\.<\/p><\/div>/);
    // The two sentences are the ones that the Please Clarify page and the neutral screen show.
    const sentences = /This question has already been answered\. You can close this page\./;
    for (const other of [html(link(reopened("please-clarify"))), html(NEUTRAL.answered)]) assert.match(words(other), sentences);
    assert.equal(words(screen), "This question has already been answered. You can close this page. This is one quick question. It never asks for passwords, codes, or payment.");
  });

  it("has the Grill Them look, not the Please Clarify one or the neutral one", () => {
    assert.doesNotMatch(screen, /data-answer-look|data-brand="please-clarify"/);
    assert.equal(screen, renderToStaticMarkup(<GrillAnswer link={link(reopened("grill-them"))} />));
  });

  it("replays no answer, no name of the person who answered and no name of the asker", () => {
    for (const pattern of [...PRIVATE, /Dana/, /Reyes/, /Already answered/, /has your answer/i, /your answer/i, /Nothing more/, /Got it/, /<button|<input|<textarea/]) assert.doesNotMatch(screen, pattern, String(pattern));
    // The screen is the same for every asker, answer and name, and with an answer left in the page state.
    const bare = html(link({ status: "answered", brand_variant: "grill-them" }));
    assert.equal(screen, bare);
    assert.equal(html(link(reopened("grill-them", { asker: "Rob", answer: "Tuesday", answered_by: "Sam" }))), bare);
    assert.equal(html(link(reopened("grill-them"), { sent: "Thursday" })), bare);
  });

  it("is also what a visitor gets when the answer call finds the question already answered", () => {
    // The hook sets the state to answered and leaves `state` idle. Nothing was sent in this visit.
    assert.equal(html(link(reopened("grill-them"), { state: "idle", sent: "", error: "" })), screen);
  });

  it("leaves the screen of an answer that was just sent as it is", () => {
    const sent = html(link({ ...waiting, brand_variant: "grill-them" }, { state: "done", sent: "Thursday" }));
    assert.equal(words(sent).split(" Want easy follow-ups?")[0], "Got it, thanks! Maya Okafor has your answer. Thursday You can close this page.");
    assert.doesNotMatch(sent, /already been answered/);
  });
});

describe("focus after Try again", () => {
  // "Try again" is on the neutral screen of a failed read. The screen that opens after it gets
  // focus={true}, whatever its look. These tests check that each such screen has an element that can
  // take the focus. A test in a browser checks the move itself.
  const settled = (brand?: string) => ["answered", "expired", "invalid"].map((status) => link({ status, asker: "Maya Okafor", ...(brand ? { brand_variant: brand } : {}) }));

  it("gives every Grill Them screen a focus target, and changes nothing without a retry", () => {
    const pending = link({ ...waiting, brand_variant: "grill-them" });
    assert.match(html(pending, true), /<h1 id="q-0" tabindex="-1"[^>]*>Which day works for our first call\?<\/h1>/);
    for (const state of settled("grill-them")) {
      const name = state.info!.status;
      assert.match(html(state, true), /<div class="[^"]*" role="status"><p tabindex="-1" class="text-xl font-semibold leading-snug outline-none">/, name);
      // With no retry, the page is the saved Grill Them page.
      assert.doesNotMatch(html(state), /tabindex|outline-none/, name);
      assert.equal(html(state), renderToStaticMarkup(<GrillAnswer link={state} />), name);
      assert.equal(html(state, true), renderToStaticMarkup(<GrillAnswer link={state} focus />), name);
    }
  });

  it("gives every Please Clarify screen a focus target", () => {
    const pending = link({ ...waiting, brand_variant: "please-clarify" });
    assert.match(html(pending, true), /<h1 id="[^"]*" tabindex="-1"[^>]*>.*Which day works for our first call\?/);
    for (const state of settled("please-clarify")) {
      const name = state.info!.status;
      assert.match(html(state, true), /<div role="status" class="[^"]*"><h1 tabindex="-1" class="m-0 font-display text-\[22px\] font-normal leading-7 outline-none">/, name);
      assert.doesNotMatch(html(state), /tabindex/, name);
      assert.equal(words(html(state, true)), words(html(state)), name);
    }
  });

  it("gives every neutral screen a focus target", () => {
    for (const [name, state] of Object.entries(NEUTRAL)) {
      assert.match(html(state, true), /<h1[^>]* tabindex="-1"/, name);
    }
    for (const state of settled()) assert.match(html(state, true), /<h1 tabindex="-1"/, state.info!.status);
  });
});

describe("review screens", () => {
  it("cover every screen and name no brand unless one is asked for", () => {
    assert.deepEqual([...REVIEW_STATES], ["loading", "unavailable", "read-failure", "question", "questions", "sent", "answered", "expired"]);
    for (const state of REVIEW_STATES) {
      assert.equal(reviewState(state), state);
      assert.equal(reviewInfo(state)?.brand_variant, undefined, state);
      const review = link(reviewInfo(state), { loadErr: state === "read-failure", unavailable: state === "unavailable", state: state === "sent" ? "done" : "idle", sent: state === "sent" ? "Thursday" : "" });
      assert.match(html(review), /data-answer-look="neutral"/, state);
    }
    assert.equal(reviewState("nothing"), null);
    assert.equal(reviewInfo("question", "please-clarify")?.brand_variant, "please-clarify");
    assert.equal(reviewInfo("loading", "please-clarify"), null);
  });

  it("are open on a Vercel preview deployment", () => {
    // A preview deployment is a production build, so NODE_ENV is "production" there.
    for (const env of [{ VERCEL_ENV: "preview", NODE_ENV: "production" }, { VERCEL_ENV: "preview" }, { VERCEL_ENV: "preview", NODE_ENV: "development" }] as ReviewEnv[])
      assert.equal(reviewOpen(env), true, JSON.stringify(env));
  });

  it("are open on a development server", () => {
    for (const env of [{ NODE_ENV: "development" }, { NODE_ENV: "test" }, { VERCEL_ENV: "development", NODE_ENV: "development" }, { VERCEL_ENV: "", NODE_ENV: "development" }] as ReviewEnv[])
      assert.equal(reviewOpen(env), true, JSON.stringify(env));
  });

  it("are closed on a production build on any other host", () => {
    for (const env of [
      { NODE_ENV: "production" },
      { VERCEL_ENV: "", NODE_ENV: "production" },
      { VERCEL_ENV: "development", NODE_ENV: "production" },
      { VERCEL_ENV: "staging", NODE_ENV: "production" },
      { VERCEL_ENV: "Preview", NODE_ENV: "production" },
      { VERCEL_ENV: " preview", NODE_ENV: "production" },
    ] as ReviewEnv[]) assert.equal(reviewOpen(env), false, JSON.stringify(env));
  });

  it("are closed on the production deployment, whatever else the environment says", () => {
    for (const env of [{ VERCEL_ENV: "production", NODE_ENV: "production" }, { VERCEL_ENV: "production" }, { VERCEL_ENV: "production", NODE_ENV: "development" }] as ReviewEnv[])
      assert.equal(reviewOpen(env), false, JSON.stringify(env));
  });

  it("are closed when the server names no environment", () => {
    for (const env of [{}, { NODE_ENV: "" }, { VERCEL_ENV: "" }, { VERCEL_ENV: "", NODE_ENV: "" }, { NODE_ENV: undefined, VERCEL_ENV: undefined }] as ReviewEnv[])
      assert.equal(reviewOpen(env), false, JSON.stringify(env));
  });

  it("read the environment of the server when no other is given", () => {
    const before = { VERCEL_ENV: process.env.VERCEL_ENV, NODE_ENV: process.env.NODE_ENV };
    const set = (env: ReviewEnv) => {
      for (const [key, value] of Object.entries({ VERCEL_ENV: undefined, NODE_ENV: undefined, ...env })) {
        if (value === undefined) delete (process.env as Record<string, string | undefined>)[key];
        else (process.env as Record<string, string | undefined>)[key] = value;
      }
    };
    try {
      set({ NODE_ENV: "production" });
      assert.equal(reviewOpen(), false);
      set({ VERCEL_ENV: "preview", NODE_ENV: "production" });
      assert.equal(reviewOpen(), true);
      set({});
      assert.equal(reviewOpen(), false);
    } finally {
      set(before);
    }
  });

  it("answer 404 before they read the address", () => {
    const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
    // The image: the check is the first statement, and ?name= is read after it.
    const route = source("../app/a/review/link-preview/route.tsx");
    const refuse = route.indexOf('if (!reviewOpen()) return new Response("Not found", { status: 404 });');
    assert.ok(refuse > 0);
    assert.ok(refuse < route.indexOf("request.url"));
    assert.equal(route.split("request.").length, 2);
    assert.match(route, /export async function GET\(request: Request\) \{\n  if \(!reviewOpen\(\)\)/);
    // The screens: the check comes before the state name and before ?brand=.
    const page = source("../app/a/review/[state]/page.tsx");
    const closed = page.indexOf("if (!reviewOpen()) notFound();");
    assert.ok(closed > 0);
    assert.ok(closed < page.indexOf("await Promise.all([params, searchParams])"));
    assert.equal(page.split("await ").length, 2);
  });
});

// Text that is one first name, and text that is not. The code, the Edge Functions and the database must
// agree on each of them.
const NAMES = ["Maya", "Al", "Anne-Marie", "Zoë", "D’Arcy", "O'Neil", "Łukasz", "Abcdefghijklmnopqrst"];
const NOT_NAMES = [
  "", " ", "M", "Maya Okafor", " Maya", "Maya ", "Maya\n", "Maya\nOkafor", "Maya\tOkafor", "maya@example.com", "https://example.com/maya",
  "Maya2", "007", "Abcdefghijklmnopqrstu", "-Maya", "Maya-", "'Maya", "<b>Maya</b>", "Maya,", "Dr.", "Maya_Okafor", "Maya.Okafor",
  "名前", "Майя", "Ma×ya", "😀",
];

describe("link preview of a Please Clarify answer link", () => {
  it("says who asks only with a usable first name", () => {
    assert.equal(previewTitle("Maya"), "Maya has a question for you.");
    assert.deepEqual(previewLines("Maya"), ["Maya has a", "question for you."]);
  });

  it("is anonymous without one", () => {
    for (const name of [undefined, null, ""]) {
      assert.equal(previewTitle(name), "A question for you.");
      assert.deepEqual(previewLines(name), ["A question for you."]);
    }
  });

  it("knows one first name from every other text", () => {
    for (const name of NAMES) assert.equal(isPreviewFirstName(name), true, name);
    for (const text of NOT_NAMES) assert.equal(isPreviewFirstName(text), false, JSON.stringify(text));
    for (const value of [undefined, null, 7, true, {}, ["Maya"]]) assert.equal(isPreviewFirstName(value), false, JSON.stringify(value));
  });

  it("has the same rule in the Edge Functions and in the database", () => {
    const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
    // The Edge Function copy: two lines that say what it is, then the file itself.
    const copy = source("../supabase/functions/_shared/preview-name.ts").split("\n");
    assert.match(copy[0], /^\/\/ Edge Function copy of lib\/clarify\/preview-name\.ts\./);
    assert.equal(copy.slice(2).join("\n"), source("../lib/clarify/preview-name.ts"));
    // The check on the column: the pattern of the migration, read as the database reads it.
    const migration = source("../supabase/migrations/20261213192822_grills_preview_first_name.sql");
    const pattern = migration.match(/preview_first_name ~ '(.+)'\n/)?.[1].replaceAll("''", "'");
    assert.ok(pattern, "the migration holds the pattern");
    const check = new RegExp(pattern);
    for (const text of [...NAMES, ...NOT_NAMES]) assert.equal(check.test(text), isPreviewFirstName(text), JSON.stringify(text));
    // The grill function fills the column with the shared rule, and the preview function checks with it.
    assert.match(source("../supabase/functions/grill/index.ts"), /import \{ isPreviewFirstName \} from "\.\.\/_shared\/preview-name\.ts";/);
    assert.match(source("../supabase/functions/preview/index.ts"), /import \{ isPreviewFirstName \} from "\.\.\/_shared\/preview-name\.ts";/);
  });

  it("draws the mark, the name of the product, one sentence and the domain, and nothing else", () => {
    const text = (name?: string | null) => words(renderToStaticMarkup(<PreviewCard firstName={name} />));
    assert.equal(text(), "Please Clarify A question for you. pleaseclarify.com");
    assert.equal(text(null), "Please Clarify A question for you. pleaseclarify.com");
    assert.equal(text("Maya"), "Please Clarify Maya has a question for you. pleaseclarify.com");
    // Text that is not one first name gives the anonymous picture.
    for (const other of NOT_NAMES) assert.equal(text(other), "Please Clarify A question for you. pleaseclarify.com", JSON.stringify(other));
    const card = renderToStaticMarkup(<PreviewCard />);
    assert.match(card, /padding:76px 84px;background:#C8BBFF;color:#221744/);
    assert.match(card, /font-size:48px/);
    assert.match(card, /font-size:98px;line-height:1\.02/);
    // A name that is wider than the line breaks onto the next line, so the picture cuts off no letter.
    assert.match(card, /font-size:98px;[^"]*word-break:break-word/);
    assert.match(card, /font-family:IBM Plex Mono;[^"]*font-size:31px/);
    assert.equal(card.match(/<img /g)?.length, 1);
    assert.deepEqual(PREVIEW_SIZE, { width: 1200, height: 630 });
  });

  it("has no private field: its text and image address come from the id in the link and the allowed first name alone", () => {
    const fields = (title: string) => {
      const image = (file: string) => [{ url: `/a/id-1/${file}`, width: 1200, height: 630, alt: title, type: "image/png" }];
      return {
        description: "One question, a few choices. No app and no account.",
        openGraph: { title, description: "One question, a few choices. No app and no account.", type: "website", images: image("opengraph-image") },
        twitter: { card: "summary_large_image", title, description: "One question, a few choices. No app and no account.", images: image("twitter-image") },
      };
    };
    assert.deepEqual(previewMetadata("id-1"), fields("A question for you."));
    assert.deepEqual(previewMetadata("id-1", null), fields("A question for you."));
    assert.deepEqual(previewMetadata("id-1", "Dana"), fields("Dana has a question for you."));
    // The function takes the id and a first name. It takes no token and no record.
    assert.equal(previewMetadata.length, 2);
    // Text that is not one first name gives the anonymous preview.
    for (const other of NOT_NAMES) assert.deepEqual(previewMetadata("id-1", other), fields("A question for you."), JSON.stringify(other));
    for (const all of [JSON.stringify(previewMetadata("id-1")), JSON.stringify(previewMetadata("id-1", "Dana"))])
      for (const pattern of [...PRIVATE.filter((p) => !/id-1/.test(p.source)), /token/i, /[?&]t=/, /@/, /answer/i]) assert.doesNotMatch(all, pattern);
    // An id is only ever part of a path.
    assert.equal(previewMetadata("../x?t=secret#y", "Dana").openGraph.images[0].url, "/a/..%2Fx%3Ft%3Dsecret%23y/opengraph-image");
  });
});

describe("read of the first name for a link preview", () => {
  const ID = "0b9f6c1e-5d1a-4c57-9d0e-3f2a7b8c9d10";
  const BASE = "https://functions.test.example/functions/v1";
  type Call = { url: string; init: RequestInit | undefined };
  // A stand-in for fetch. It writes down each call and gives the reply that a test asks for. No network.
  const fetcher = (reply: () => Response | Promise<Response>) => {
    const calls: Call[] = [];
    const run = (async (url: string | URL | Request, init?: RequestInit) => { calls.push({ url: String(url), init }); return reply(); }) as typeof fetch;
    return { run, calls };
  };
  const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  it("gives the first name that the preview function names", async () => {
    const { run, calls } = fetcher(json({ first_name: "Maya" }));
    assert.equal(await fetchPreviewFirstName(ID, run, BASE), "Maya");
    assert.equal(calls.length, 1);
  });

  it("sends the id and nothing else, by GET, with no credential", async () => {
    const { run, calls } = fetcher(json({ first_name: "Maya" }));
    await fetchPreviewFirstName(ID, run, BASE);
    assert.equal(calls[0].url, `${BASE}/preview?id=${ID}`);
    const init = calls[0].init ?? {};
    assert.equal(init.method, undefined);
    assert.equal(init.body, undefined);
    assert.deepEqual(init.headers, { accept: "application/json" });
    assert.equal(init.cache, "no-store");
    assert.equal(init.redirect, "error");
    assert.ok(init.signal instanceof AbortSignal);
    // The one thing that a caller must give is the id, so the function has no place for a token.
    assert.equal(fetchPreviewFirstName.length, 1);
  });

  it("sends no request for text that is not an id", async () => {
    const { run, calls } = fetcher(json({ first_name: "Maya" }));
    for (const id of ["", "id-1", "fictional-fixture", "review", `${ID}x`, ` ${ID}`, `${ID}&t=secret`, `${ID}/../status`, `${ID}?id=other`, "is.null", "../x?t=secret#y"])
      assert.equal(await fetchPreviewFirstName(id, run, BASE), null, JSON.stringify(id));
    assert.equal(calls.length, 0);
  });

  it("gives no name for every reply but one first name", async () => {
    const replies: [string, () => Response | Promise<Response>][] = [
      ["no permission", json({ first_name: null })],
      ["a database failure", json({ error: "db_error" }, 503)],
      ["a function that is not there", json({ message: "not found" }, 404)],
      ["a refusal", json({ error: "unauthorized" }, 401)],
      ["a name with another status", json({ first_name: "Maya" }, 201)],
      ["a redirect", () => new Response(null, { status: 302, headers: { location: "https://other.example/" } })],
      ["a full name", json({ first_name: "Maya Okafor" })],
      ["an email address", json({ first_name: "maya@example.com" })],
      ["markup", json({ first_name: "<b>Maya</b>" })],
      ["a number", json({ first_name: 7 })],
      ["a list", json({ first_name: ["Maya"] })],
      ["the row of the clarification", json({ asker: "Maya Okafor", question: "Which day works?", first_name: null })],
      ["another field name", json({ name: "Maya", preview_first_name: "Maya", asker: "Maya" })],
      ["a list as the body", json(["Maya"])],
      ["text as the body", json("Maya")],
      ["nothing as the body", json(null)],
      ["a body that is not JSON", () => new Response("Maya", { status: 200 })],
      ["a failed connection", () => { throw new TypeError("fetch failed"); }],
      ["a reply that took too long", () => { throw new DOMException("The operation timed out.", "TimeoutError"); }],
    ];
    for (const [why, reply] of replies) {
      const { run, calls } = fetcher(reply);
      assert.equal(await fetchPreviewFirstName(ID, run, BASE), null, why);
      assert.equal(calls.length, 1, why);
    }
  });

  it("asks the functions address of the web app, the one that the rewrites use", () => {
    const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
    // The rewrites and the reader take the address from one file, so they cannot name two services.
    const config = source("../next.config.ts");
    assert.match(config, /import \{ functionsUrl \} from "\.\/lib\/cloud\/functions-url";/);
    assert.match(config, /const FN = functionsUrl\(\);/);
    assert.doesNotMatch(config, /https?:\/\//);
    const reader = source("../lib/cloud/preview-name.ts");
    assert.match(reader, /import \{ functionsUrl \} from "\.\/functions-url";/);
    assert.match(reader, /base = functionsUrl\(\)/);
    assert.doesNotMatch(reader, /https?:\/\//);
    assert.equal(functionsUrl(undefined), functionsUrl(""));
    assert.match(functionsUrl(""), /^https:\/\/[^/]+\/functions\/v1$/);
    assert.equal(functionsUrl("http://127.0.0.1:54321/functions/v1//"), "http://127.0.0.1:54321/functions/v1");
  });

  it("is the only thing that the page and the image take from the request besides the host", () => {
    const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
    // The preview of the page: the host, then the id of the path. Never the query, where the token is.
    const page = source("../app/a/[id]/page.tsx");
    const preview = page.slice(page.indexOf("export async function generateMetadata"), page.indexOf("export const viewport"));
    assert.match(preview, /^export async function generateMetadata\(\{ params \}: \{ params: Promise<\{ id: string \}> \}\)/);
    assert.match(preview, /if \(!isClarifyHost\(\(await headers\(\)\)\.get\("host"\)\)\) return \{\};\n  const \{ id \} = await params;\n/);
    assert.match(preview, /return previewMetadata\(id, await readPreviewFirstName\(id\)\);/);
    assert.doesNotMatch(preview, /searchParams|query|cookies\(|\bt\b/);
    // The image: the same two things. It has no request object and no query.
    const image = source("../app/a/[id]/opengraph-image.tsx");
    assert.match(image, /export default async function OgImage\(\{ params \}: \{ params: Promise<\{ id: string \}> \}\) \{/);
    assert.match(image, /if \(isClarifyHost\(\(await headers\(\)\)\.get\("host"\)\)\) return answerPreviewImage\(await readPreviewFirstName\(\(await params\)\.id\)\);/);
    assert.doesNotMatch(image, /searchParams|request|cookies\(/i);
    assert.equal(image.split("readPreviewFirstName(").length, 2);
    assert.equal(source("../app/a/[id]/twitter-image.tsx").trim(), 'export { default, alt, size, contentType } from "./opengraph-image";');
    // On a host that is not pleaseclarify.*, neither one asks for a name: the check of the host comes first.
    assert.ok(preview.indexOf("isClarifyHost") < preview.indexOf("readPreviewFirstName"));
    assert.ok(image.indexOf("if (isClarifyHost") < image.indexOf("return new ImageResponse("));
  });
});

describe("owner confirmation endpoint", () => {
  it("verifies the session, scopes reads, writes and clears to its owner, and requires confirmation", async t => {
    const { GET, PUT, DELETE } = await import("@/app/api/preview-name/route");
    t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(input, init);
      const url = new URL(req.url);
      assert.equal(url.hostname, "preview.test");
      if (url.pathname === "/auth/v1/user") {
        const token = req.headers.get("authorization");
        if (token !== "Bearer session-a") return Response.json({ message: "invalid" }, { status: 401 });
        return Response.json({ id: "owner-a" });
      }
      assert.equal(url.pathname, "/rest/v1/confirmed_preview_names");
      if (req.method === "POST") {
        assert.deepEqual(await req.json(), { owner_id: "owner-a", first_name: "Maya" });
        return new Response(null, { status: 201 });
      }
      assert.equal(url.searchParams.get("owner_id"), "eq.owner-a");
      return req.method === "DELETE" ? new Response(null, { status: 204 }) : Response.json([{ first_name: "Maya" }]);
    });
    const before = { ...process.env };
    try {
      process.env.SUPABASE_URL = "https://preview.test";
      process.env.SUPABASE_SECRET_KEY = "test-key";
      const request = (data?: unknown, token = "session-a") => new Request("http://localhost/api/preview-name?owner_id=other", {
        method: data ? "PUT" : "GET", headers: { authorization: `Bearer ${token}` },
        body: data ? JSON.stringify(data) : undefined,
      });
      assert.equal((await GET(request(undefined, "gt_live_agent"))).status, 401);
      assert.equal((await PUT(request({ first_name: "Maya" }))).status, 400);
      assert.equal((await PUT(request({ first_name: "Maya Okafor", confirmed: true }))).status, 400);
      assert.equal((await PUT(request({ first_name: "Maya", owner_id: "other", confirmed: true }))).status, 200);
      assert.deepEqual(await (await GET(request())).json(), { first_name: "Maya" });
      assert.deepEqual(await (await DELETE(request())).json(), { first_name: null });
    } finally {
      for (const key of ["SUPABASE_URL", "SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY"]) {
        if (before[key] === undefined) delete process.env[key];
        else process.env[key] = before[key];
      }
    }
  });
});
