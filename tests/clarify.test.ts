// Run: npm test
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hasYourAnswer, senderLine, senderName, thankYou } from "@/lib/clarify/answer";
import {
  SAMPLES, SAMPLE_COOKIE, SAMPLE_PARAM, assignSample, clientWorkSampleId, nextSampleId, readSampleCookie, sampleById,
  sampleCookie, sampleForPage, sampleMeta,
} from "@/lib/clarify/samples";
import { createElement } from "react";
import type { QuestionSpec } from "@/lib/core/types";
import QuestionForm, { isAnswered, toEntry, toSettled, type Draft } from "@/components/clarify/QuestionForm";
import { renderToStaticMarkup } from "react-dom/server";
import ClarifyLanding, { landingSamples } from "@/components/ClarifyLanding";
import { CLARIFY_DEFINITION, CLARIFY_FAQ } from "@/lib/cloud/seo";
import raw from "@/lib/clarify/samples.json";
import { isTracked } from "@/components/FunnelReadout";

describe("sender line", () => {
  it("names the sender and their role when the data has both", () => {
    assert.equal(senderLine("Maya", "your architect"), "From Maya, your architect");
    assert.equal(senderLine("Maya", "architect"), "From Maya, your architect");
  });
  it("names only the sender when there is no role", () => {
    assert.equal(senderLine("Maya"), "From Maya");
    assert.equal(senderLine("Maya", "  "), "From Maya");
  });
  it("says only that the question is for them when there is no name", () => {
    assert.equal(senderLine(""), "A question for you");
    assert.equal(senderLine(null, "your architect"), "A question for you");
  });
  it("counts several questions", () => {
    assert.equal(senderLine("Maya", "your architect", 3), "3 questions from Maya, your architect");
    assert.equal(senderLine("Maya", null, 2), "2 questions from Maya");
    assert.equal(senderLine("", null, 2), "2 questions for you");
  });
  it("shows the person, not their agent, and never the word AI", () => {
    assert.equal(senderName("Rob's AI"), "Rob");
    assert.equal(senderName("Rob’s assistant"), "Rob");
    assert.equal(senderName("MCP agent"), "");
    assert.equal(senderName("AI"), "");
    assert.equal(senderName("  "), "");
    assert.equal(senderName(undefined), "");
    assert.equal(senderName("maya.lopez@example.com"), "Maya");
    assert.equal(senderName("Maya Lopez"), "Maya Lopez");
    for (const asker of ["Rob's AI", "AI", "MCP agent", "An AI"]) assert.doesNotMatch(senderLine(senderName(asker)), /\bAI\b|agent/i);
  });
  it("words the Settled lines with and without names", () => {
    assert.equal(hasYourAnswer("Maya"), "Maya has your answer.");
    assert.equal(hasYourAnswer(""), "They have your answer.");
    assert.equal(thankYou("Dana"), "Thank you, Dana. You can close this page.");
    assert.equal(thankYou(""), "Thank you. You can close this page.");
  });
});

describe("samples", () => {
  it("come from the data file, with every settled answer among the options", () => {
    assert.deepEqual(SAMPLES.map((s) => s.id), ["counters", "permit", "extension", "workshop", "logo"]);
    assert.deepEqual(SAMPLES, raw.samples);
    for (const s of SAMPLES) assert.ok(s.options.includes(s.landingSettled), s.id);
  });

  it("give a new visitor one sample at random", () => {
    assert.equal(assignSample(undefined, () => 0), "counters");
    assert.equal(assignSample(undefined, () => 0.5), "extension");
    assert.equal(assignSample(undefined, () => 0.999999), "logo");
    assert.equal(assignSample("not-a-sample", () => 0.25), "permit");
    const seen = new Set(Array.from({ length: 200 }, () => assignSample(null)));
    assert.equal(seen.size, SAMPLES.length);
  });

  it("keep the visitor's sample on later visits", () => {
    for (const s of SAMPLES) {
      const cookie = sampleCookie(s.id, true);
      const value = readSampleCookie(`other=1; ${cookie.split(";")[0]}; more=2`);
      assert.equal(value, s.id);
      // A later visit with any random draw still gets the saved sample.
      assert.equal(assignSample(value, () => 0.999), s.id);
    }
  });

  it("store only the sample id, in a first-party cookie", () => {
    assert.equal(sampleCookie("logo", true), `${SAMPLE_COOKIE}=logo; Path=/; Max-Age=31536000; SameSite=Lax; Secure`);
    assert.equal(sampleCookie("logo", false), `${SAMPLE_COOKIE}=logo; Path=/; Max-Age=31536000; SameSite=Lax`);
    assert.equal(readSampleCookie(`${SAMPLE_COOKIE}=../../etc`), undefined);
    assert.equal(readSampleCookie(""), undefined);
  });

  it("show the next sample in order and wrap at the end", () => {
    assert.equal(nextSampleId("counters"), "permit");
    assert.equal(nextSampleId("workshop"), "logo");
    assert.equal(nextSampleId("logo"), "counters");
  });

  it("let a funnel event carry only known sample ids", () => {
    assert.deepEqual(sampleMeta({ sample: "logo", assigned: "permit", email: "x@example.com" }), { sample: "logo", assigned: "permit" });
    assert.deepEqual(sampleMeta({ sample: "<script>" }), {});
    assert.deepEqual(sampleMeta("logo"), {});
    assert.deepEqual(sampleMeta(null), {});
  });
});

describe("landing page cards", () => {
  it("show the visitor's sample at the top, settled on its landingSettled answer", () => {
    for (const s of SAMPLES) {
      const { hero } = landingSamples(s.id);
      assert.equal(hero.question, s.question);
      assert.equal(hero.from, `${s.from}, ${s.role}`);
      assert.equal(hero.options[hero.pick], s.landingSettled);
    }
  });

  it("show the permit sample under Client work, or counters when the visitor has permit", () => {
    assert.equal(clientWorkSampleId("permit"), "counters");
    assert.equal(landingSamples("permit").professionals[0].question, SAMPLES.find((s) => s.id === "counters")!.question);
    for (const id of ["counters", "extension", "workshop", "logo"]) {
      assert.equal(landingSamples(id).professionals[0].question, SAMPLES.find((s) => s.id === "permit")!.question, id);
    }
  });

  it("never show the same question twice", () => {
    for (const s of SAMPLES) {
      const { hero, professionals, family } = landingSamples(s.id);
      const questions = [hero, ...professionals, family].map((card) => card.question);
      assert.equal(new Set(questions).size, questions.length, s.id);
    }
  });

  it("keep the Also at home card as it is", () => {
    for (const s of SAMPLES) assert.equal(landingSamples(s.id).family.question, "Mom's birthday dinner. Which night works?");
  });
});

describe("Please Clarify definition and questions", () => {
  it("puts the definition near the top and the same questions in the FAQ", () => {
    const html = renderToStaticMarkup(createElement(ClarifyLanding, { sample: "counters", clarifyHost: true }));
    const h1 = html.indexOf("<h1");
    const definition = html.indexOf(CLARIFY_DEFINITION);
    const subhead = html.indexOf("shapes it into one clear question with a few choices.");
    assert.ok(h1 >= 0 && definition > h1 && subhead > definition);
    for (const item of CLARIFY_FAQ) {
      assert.match(html, new RegExp(`<h3[^>]*>${item.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</h3>`));
      assert.ok(html.includes(item.a.replace(/'/g, "&#x27;")), item.q);
    }
    assert.doesNotMatch(html, /—/);
  });
});

describe("landing footer link to Grill Them", () => {
  const href = (clarifyHost: boolean) => {
    const html = renderToStaticMarkup(createElement(ClarifyLanding, { sample: "counters", clarifyHost }));
    const link = html.match(/<a href="([^"]*)"[^>]*>← Open-source developer core: Grill Them<\/a>/);
    assert.ok(link, "footer link is on the page with its words unchanged");
    return link[1];
  };
  it("goes to https://grillthem.app/ on a pleaseclarify host, where / is this page", () => {
    assert.equal(href(true), "https://grillthem.app/");
  });
  it("stays / on grillthem.app/clarify", () => {
    assert.equal(href(false), "/");
  });
});

describe("answer card fields", () => {
  const listed = (multiSelect: boolean): QuestionSpec => ({ id: "q", header: "Q", prompt: "Which?", multiSelect, options: [{ label: "A" }, { label: "B" }], allowOther: true });
  const draft = (d: Partial<Draft>): Draft => ({ picked: [], other: false, own: "", note: "", noteOpen: false, ...d });

  it("does not count the optional note alone as an answer", () => {
    for (const multi of [false, true]) {
      assert.equal(isAnswered(listed(multi), draft({ note: "call me first" })), false);
      assert.equal(isAnswered(listed(multi), draft({ picked: ["A"], note: "call me first" })), true);
    }
    assert.equal(isAnswered(listed(false), draft({ other: true })), false);
    assert.equal(isAnswered(listed(false), draft({ other: true, own: "C" })), true);
  });

  it("keeps the note when a multi-select answer also has Other", () => {
    const q = listed(true);
    const d = draft({ picked: ["A"], other: true, own: "C", note: "call me first" });
    assert.deepEqual(toEntry(q, d), { selected: ["A"], otherText: "C\n\ncall me first" });
    assert.deepEqual(toSettled(q, d, false), { answer: "A, C", note: "call me first" });
  });

  it("drops the hidden note while a single-select answer is the client's own words", () => {
    const q = listed(false);
    const d = draft({ other: true, own: "C", note: "typed before Other" });
    assert.deepEqual(toEntry(q, d), { selected: [], otherText: "C" });
    assert.deepEqual(toSettled(q, d, false), { answer: "C" });
  });
});

describe("sample link from the landing card", () => {
  // The browser has not saved the cookie yet: the sample page sees no cookie, and a fresh draw would pick
  // another sample. The page must still show the card's question.
  it("opens the sample the card showed, before the cookie is saved", () => {
    for (const s of SAMPLES) {
      const html = renderToStaticMarkup(createElement(ClarifyLanding, { sample: s.id }));
      const hrefs = [...html.matchAll(/<a href="(\/clarify\/sample[^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
      assert.equal(hrefs.length, 2, s.id);
      assert.ok(html.includes(s.question), `card shows ${s.id}`);
      for (const href of hrefs) {
        const requested = new URL(href, "https://pleaseclarify.com").searchParams.get(SAMPLE_PARAM);
        const other = SAMPLES.findIndex((x) => x.id !== s.id);
        const onPage = sampleForPage(requested, undefined, () => (other + 0.5) / SAMPLES.length);
        assert.equal(sampleById(onPage).question, s.question, `${s.id} via ${href}`);
      }
    }
  });

  it("accepts only an id from samples.json on the link", () => {
    for (const bad of ["nope", "../counters", "COUNTERS", "", ["permit"], 1, null, undefined]) {
      assert.equal(sampleForPage(bad, undefined, () => 0), SAMPLES[0].id, String(bad));
      assert.equal(sampleForPage(bad, "logo", () => 0), "logo", String(bad));
    }
  });
});

describe("sample cookie with bad encoding", () => {
  it("counts as no cookie and gives a fresh sample", () => {
    for (const raw of ["%E0%A4%A", "%", "%zz"]) {
      const header = `a=1; ${SAMPLE_COOKIE}=${raw}`;
      assert.doesNotThrow(() => readSampleCookie(header), raw);
      assert.equal(readSampleCookie(header), undefined, raw);
      assert.equal(assignSample(readSampleCookie(header), () => 0), SAMPLES[0].id, raw);
    }
  });
});

describe("Other… follows allowOther", () => {
  const form = (allowOther: boolean) => renderToStaticMarkup(createElement(QuestionForm, {
    sender: "Sam", questions: [{ id: "q", header: "Q", prompt: "Which?", multiSelect: false, options: [{ label: "A" }, { label: "B" }], allowOther }],
    withNote: true, onSubmit: () => {},
  }));
  it("shows the prominent Other… choice when allowOther is true, and no text control", () => {
    const html = form(true);
    assert.ok(html.includes("Other…"));
    assert.ok(!html.includes("Write my own answer"));
  });
  it("swaps Other… for a quieter Write my own answer control when allowOther is false", () => {
    const html = form(false);
    assert.ok(!html.includes("Other…"));
    assert.ok(html.includes(">A<") && html.includes(">B<"));
    assert.match(html, /<button[^>]* type="button" aria-expanded="false"[^>]*>Write my own answer<\/button>/);
    // Collapsed: no text field until the client asks for one.
    assert.ok(!html.includes("In your own words"));
  });

  // The control sets `other` on the draft, as Other… does. Typed words are then the answer.
  const q = (multiSelect: boolean): QuestionSpec => ({ id: "q", header: "Q", prompt: "Which?", multiSelect, options: [{ label: "A" }, { label: "B" }], allowOther: false });
  const d = (x: Partial<Draft>): Draft => ({ picked: [], other: false, own: "", note: "", noteOpen: false, ...x });
  it("sends the typed words as the answer when allowOther is false", () => {
    assert.equal(isAnswered(q(false), d({ other: true })), false);
    const typed = d({ other: true, own: "  Neither, call me  " });
    assert.equal(isAnswered(q(false), typed), true);
    assert.deepEqual(toEntry(q(false), typed), { selected: [], otherText: "Neither, call me" });
    assert.deepEqual(toSettled(q(false), typed, false), { answer: "Neither, call me" });
    const multi = d({ picked: ["A"], other: true, own: "C too" });
    assert.deepEqual(toEntry(q(true), multi), { selected: ["A"], otherText: "C too" });
    assert.deepEqual(toSettled(q(true), multi, false), { answer: "A, C too" });
  });
});

describe("funnel readout tracking", () => {
  it("counts the sample events as tracked for Please Clarify only", () => {
    for (const e of ["try_it_complete", "post_answer_signup"] as const) {
      assert.equal(isTracked("please-clarify", e), true, e);
      assert.equal(isTracked("grill-them", e), false, e);
    }
    for (const e of ["page_view", "try_it_start", "signup"] as const) {
      assert.equal(isTracked("please-clarify", e), true, e);
      assert.equal(isTracked("grill-them", e), true, e);
    }
    assert.equal(isTracked("grill-them", "first_grill_sent"), false);
    assert.equal(isTracked("please-clarify", "first_grill_sent"), false);
  });
});
