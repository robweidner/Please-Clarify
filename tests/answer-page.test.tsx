// Run: npm test. Renders the answer pages to HTML with React's server renderer (no browser, no network).
// UPDATE_SNAPSHOTS=1 npm test rewrites tests/fixtures/grill-answer-page.json. Do that only for an intended
// change to the Grill Them answer page.
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import GrillAnswer from "@/app/a/[id]/GrillAnswer";
import { AnswerView } from "@/app/a/[id]/AnswerPage";
import type { AnswerLink, Info, SendError } from "@/app/a/[id]/useAnswerLink";
import ClarifyAnswer, { ClientSettled } from "@/components/clarify/ClarifyAnswer";
import ClarifySample, { SampleSettled } from "@/components/clarify/ClarifySample";
import ClarifyLanding from "@/components/ClarifyLanding";
import { SAMPLES } from "@/lib/clarify/samples";

const FIXTURE = new URL("./fixtures/grill-answer-page.json", import.meta.url);

const one: Info = { status: "pending", asker: "Rob's AI", question: "Charcoal, gas, or pellet?", context: "pick the right gift", options: ["Charcoal", "Gas", "Pellet"], brand_variant: "grill-them" };
const several: Info = {
  status: "pending", asker: "Maya", context: "For the Hartwell kitchen.", brand_variant: "please-clarify",
  questions: [
    { id: "pulls", header: "Pulls", prompt: "Which pulls do you like for the lower cabinets?", allowOther: true, options: [
      { label: "Aged brass", description: "Warm against the oak", recommended: true }, { label: "Matte black", description: "Matches the window frames" }, { label: "No pulls", description: "Push to open" },
    ] },
    { id: "tile", header: "Tile", prompt: "Which backsplash tile?", allowOther: true, options: [{ label: "Zellige" }, { label: "Subway" }] },
    { id: "date", header: "Date", prompt: "When can we start?", allowOther: true, options: [] },
  ],
};

function link(info: Info | null, extra: Partial<AnswerLink> = {}): AnswerLink {
  return { info, loadErr: false, unavailable: false, load: () => {}, state: "idle", sent: "", error: "", submit: async () => false, ...extra };
}

// Every state the answer page can show.
const STATES: Record<string, AnswerLink> = {
  loading: link(null),
  loadError: link(null, { loadErr: true }),
  oneQuestion: link(one),
  severalQuestions: link(several),
  sending: link(one, { state: "sending" }),
  ...Object.fromEntries((["server", "invalid", "rejected", "network"] as SendError[]).map((e) => [`sendError_${e}`, link(one, { error: e })])),
  done: link(one, { state: "done", sent: "Charcoal" }),
  answered: link({ status: "answered", asker: "Rob's AI" }),
  expired: link({ status: "expired" }),
  invalid: link({ status: "invalid" }),
  noQuestions: link({ status: "pending", asker: "Rob" }),
};

// Words and marks that belong to Grill Them, or that this brand never uses.
const NOT_CLARIFY = [/grill/i, /buddy/i, /amber/, /emerald/, /fire/, /confetti/i, /\bAI\b/, /quick/i, /seconds?\b/i, /\bfast\b/i, /instantly/i, /—/, /sign in/i, /google/i, /email/i, /\bnote\b.*\b(you|both)\b.*get/i];
function assertClarifyOnly(html: string, label: string) {
  for (const pattern of NOT_CLARIFY) assert.doesNotMatch(html, pattern, `${label}: ${pattern}`);
}

describe("Grill Them answer page", () => {
  it("stays exactly as it is in every state", () => {
    const rendered = Object.fromEntries(Object.entries(STATES).map(([name, state]) => [name, renderToStaticMarkup(<GrillAnswer link={state} />)]));
    if (process.env.UPDATE_SNAPSHOTS === "1") writeFileSync(FIXTURE, JSON.stringify(rendered, null, 2) + "\n");
    assert.ok(existsSync(FIXTURE), "tests/fixtures/grill-answer-page.json is missing");
    const saved = JSON.parse(readFileSync(FIXTURE, "utf8"));
    assert.deepEqual(Object.keys(rendered), Object.keys(saved));
    for (const name of Object.keys(saved)) assert.equal(rendered[name], saved[name], name);
  });

  it("is what a valid reply with the Grill Them brand opens, on either domain", () => {
    for (const [name, state] of Object.entries(STATES)) {
      if (state.info?.brand_variant !== "grill-them") continue;
      assert.equal(renderToStaticMarkup(<AnswerView link={state} />), renderToStaticMarkup(<GrillAnswer link={state} />), name);
    }
    assert.doesNotMatch(renderToStaticMarkup(<AnswerView link={link(one)} />), /please-clarify|Please Clarify|data-answer-look/);
  });
});

describe("Please Clarify answer page", () => {
  it("is what a valid reply with the Please Clarify brand opens, on either domain", () => {
    const html = renderToStaticMarkup(<AnswerView link={link(several)} />);
    assert.match(html, /data-brand="please-clarify"/);
    assert.equal(html, renderToStaticMarkup(<ClarifyAnswer link={link(several)} />));
    assert.doesNotMatch(html, /data-answer-look/);
  });

  it("never shows a Grill Them word, mark or color, in any state", () => {
    for (const [name, state] of Object.entries(STATES)) {
      const html = renderToStaticMarkup(<ClarifyAnswer link={state} />);
      assertClarifyOnly(html, name);
      assert.match(html, /Sent with <a href="https:\/\/pleaseclarify.com"[^>]*>Please Clarify<\/a>\. It never asks for passwords, codes or payment\./, name);
    }
  });

  it("asks one question with the approved words", () => {
    const html = renderToStaticMarkup(<ClarifyAnswer link={link(one)} />);
    assert.match(html, />From Rob</);
    assert.match(html, /Charcoal, gas, or pellet\?/);
    assert.match(html, /pick the right gift/);
    assert.match(html, /aria-pressed="false"[^>]*>.*Charcoal/);
    assert.match(html, /Other…/);
    assert.match(html, /<label[^>]* for="note-0"[^>]*>Add a note \(optional\)<\/label>/);
    assert.match(html, /<label[^>]* for="answer-name"[^>]*>Your name \(optional\)<\/label><input[^>]* id="answer-name"/);
    assert.match(html, /<button[^>]* type="button" disabled=""[^>]*aria-describedby="answer-hint"[^>]*>Send answer<\/button>/);
    assert.match(html, /<p id="answer-hint"[^>]*>Tap an answer, or write your own\.<\/p>/);
  });

  it("shows several questions one at a time", () => {
    const html = renderToStaticMarkup(<ClarifyAnswer link={link(several)} />);
    assert.match(html, />3 questions from Maya</);
    assert.match(html, />For the Hartwell kitchen\.</);
    assert.match(html, /Question 1 of 3/);
    assert.match(html, /Which pulls do you like/);
    assert.doesNotMatch(html, /Which backsplash tile/);
    assert.match(html, />Recommended</);
    assert.match(html, />Warm against the oak</);
    assert.match(html, />Add a note</);
    assert.match(html, />Next</);
    assert.doesNotMatch(html, />Back</);
  });

  it("uses the quiet messages", () => {
    const text = (state: AnswerLink) => renderToStaticMarkup(<ClarifyAnswer link={state} />);
    // A link that was answered before this visit. The page names no one and shows no answer.
    assert.match(text(STATES.answered), /This question has already been answered\..*You can close this page\./);
    assert.doesNotMatch(text(STATES.answered), /Rob|your answer|settled/i);
    assert.match(text(STATES.expired), /This question has closed\..*You do not need to do anything\./);
    assert.match(text(STATES.invalid), /This link did not open a question\..*Please check that you opened the whole link\./);
    assert.match(text(STATES.noQuestions), /This link did not open a question\./);
    assert.match(text(STATES.loadError), /We could not load this question\..*It may be the connection\..*Try again/);
    for (const e of ["server", "invalid", "rejected", "network"]) {
      const html = text(STATES[`sendError_${e}`]);
      assert.match(html, /role="alert"[^>]*>We could not send your answer\. It is still here\. Please try again\./, e);
      // The question stays on screen, so nothing the client typed is lost.
      assert.match(html, /Charcoal, gas, or pellet\?/, e);
    }
  });

  it("ends at Settled, with no sign-in and no call to action", () => {
    const settled = (name: string, entries = [{ answer: "Honed quartz", note: "Matte if we can." }]) =>
      renderToStaticMarkup(<ClientSettled asker="Maya" submission={{ answers: {}, summary: "", name, entries }} />);
    const html = settled("Dana");
    assert.match(html, /role="status"/);
    assert.match(html, /class="check-draw"/);
    assert.match(html, />Settled\.<\/h1>/);
    assert.match(html, />Maya has your answer\.</);
    assert.match(html, />Honed quartz</);
    assert.match(html, />Matte if we can\.</);
    assert.match(html, />Thank you, Dana\. You can close this page\.</);
    assert.match(settled(""), />Thank you\. You can close this page\.</);
    assert.doesNotMatch(html, /<button|<a /);
    assertClarifyOnly(html, "settled");
  });
});

describe("Please Clarify sample", () => {
  it("opens the visitor's sample with the sample line and no note field", () => {
    for (const s of SAMPLES) {
      const html = renderToStaticMarkup(<ClarifySample assigned={s.id} />);
      assert.match(html, /This is a sample\. Answer it the way your client would\./);
      assert.ok(html.includes(`From ${s.from}, ${s.role}`), s.id);
      assert.ok(html.includes(s.question.replace(/'/g, "&#x27;")), s.id);
      assert.ok(html.includes(s.context), s.id);
      assert.doesNotMatch(html, /Add a note/);
      assertClarifyOnly(html, s.id);
    }
  });

  it("ends with the sample's Settled screen", () => {
    const html = renderToStaticMarkup(<SampleSettled sample="extension" submission={{ answers: {}, summary: "", name: "", entries: [{ answer: "File on time" }] }} onAnother={() => {}} />);
    assert.match(html, />Settled\.<\/h1>/);
    assert.match(html, />Priya has your answer\.</);
    assert.match(html, />File on time</);
    assert.match(html, />That is all your client does\. No app and no account\.</);
    assert.match(html, /<button[^>]*>Ask your own question<\/button><button[^>]*>See another sample<\/button>/);
    assert.doesNotMatch(html, /Answer the sample again/);
  });
});

describe("Please Clarify landing page", () => {
  it("draws the visitor's sample in the top card on the first paint", () => {
    for (const s of SAMPLES) {
      const html = renderToStaticMarkup(<ClarifyLanding sample={s.id} />);
      assert.ok(html.includes(`Settled: ${s.landingSettled}.`), s.id);
      assert.ok(html.includes(`href="/clarify/sample?s=${s.id}"`), s.id);
      assert.doesNotMatch(html, /Rob&#x27;s AI|Christmas/);
    }
  });
});
