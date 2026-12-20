// Voice and screen clips on the answer page. Run: npm test
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { QuestionSpec } from "@/lib/core/types";
import QuestionForm, { isAnswered, toEntry, toSettled, type Draft } from "@/components/clarify/QuestionForm";
import { WALKTHROUGH_NOTE, clipNote, clock, pickMime, plainType, type ClipDraft } from "@/lib/clarify/recording";

const draft = (d: Partial<Draft>): Draft => ({ picked: [], other: false, own: "", note: "", noteOpen: false, ...d });
const open: QuestionSpec = { id: "steps", header: "Steps", prompt: "How do you send an invoice?", multiSelect: false, options: [], allowOther: true };
const listed: QuestionSpec = { id: "tool", header: "Tool", prompt: "Which tool?", multiSelect: false, options: [{ label: "Xero" }, { label: "QuickBooks" }], allowOther: true };
const screen: ClipDraft = { path: "g/1.webm", kind: "screen", durationMs: 133000, mime: "video/webm", url: "blob:x" };

describe("recording rules", () => {
  it("sends the plain type, with no codecs part", () => {
    assert.equal(plainType("video/webm;codecs=vp9,opus"), "video/webm");
    assert.equal(plainType("audio/mp4"), "audio/mp4");
    assert.equal(plainType("application/pdf"), null);
    assert.equal(plainType(""), null);
  });
  it("picks WebM where the browser makes it, and MP4 on Safari", () => {
    assert.equal(pickMime("voice", () => true), "audio/webm;codecs=opus");
    assert.equal(pickMime("screen", (t) => t === "video/mp4"), "video/mp4");
    assert.equal(pickMime("voice", () => false), null);
    assert.equal(pickMime("voice", () => { throw Error("old browser"); }), null);
  });
  it("writes lengths as minutes and seconds", () => {
    assert.equal(clock(42000), "0:42");
    assert.equal(clock(133000), "2:13");
    assert.equal(clock(undefined), "0:00");
  });
});

describe("an answer with a recording", () => {
  it("counts a clip alone as an answer, and writes a line the asker's agent can read", () => {
    assert.equal(isAnswered(open, draft({})), false);
    assert.equal(isAnswered(open, draft({ clip: screen })), true);
    assert.deepEqual(toEntry(open, draft({ clip: screen })), { selected: [], otherText: "(Answered with a screen recording, 2:13)" });
    assert.deepEqual(toSettled(open, draft({ clip: screen }), false), { answer: "(Answered with a screen recording, 2:13)" });
  });
  it("keeps the client's words and adds the recording line after them", () => {
    const d = draft({ picked: ["Xero"], clip: { ...screen, kind: "voice", durationMs: 42000, mime: "audio/webm" } });
    assert.deepEqual(toEntry(listed, d), { selected: ["Xero"], otherText: "(Answered with a voice note, 0:42)" });
    assert.deepEqual(toSettled(listed, d, false), { answer: "Xero", note: "(Answered with a voice note, 0:42)" });
  });
  it("lets one walkthrough answer every question that has nothing else", () => {
    assert.equal(isAnswered(open, draft({}), true), true);
    assert.deepEqual(toEntry(open, draft({}), true), { selected: [], otherText: WALKTHROUGH_NOTE });
    assert.deepEqual(toEntry(listed, draft({ picked: ["Xero"] }), true), { selected: ["Xero"] });
    assert.equal(clipNote({ kind: "upload" }), "(Answered with a recording)");
  });
});

describe("the recorder on the question card", () => {
  const form = (questions: QuestionSpec[], upload?: (b: Blob) => Promise<string | null>) =>
    renderToStaticMarkup(createElement(QuestionForm, { sender: "Sam", questions, withNote: true, upload, onSubmit: () => {} }));
  it("is not there without an uploader, as in the sample", () => {
    const html = form([open]);
    assert.ok(!html.includes("data-recorder"));
    assert.ok(html.includes("Tap an answer, or write your own."));
  });
  it("offers a file on the first paint, before the page knows what the browser can record", () => {
    const html = form([open], async () => "x");
    assert.match(html, /data-recorder="steps"/);
    assert.ok(html.includes("Attach a screen recording"));
    assert.ok(html.includes("Tap an answer, write your own, or record it."));
    assert.ok(!html.includes("Record one walkthrough"), "one question has no walkthrough");
  });
  it("offers one walkthrough for several questions", () => {
    const html = form([open, listed], async () => "x");
    assert.ok(html.includes("Record one walkthrough that covers all 2 questions."));
    assert.match(html, /data-recorder="walkthrough"/);
  });
});
