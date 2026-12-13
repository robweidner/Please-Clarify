// The sample cards of the Please Clarify landing page, as the hosted check (scripts/eval.mjs) reads them.
// The page gives each new visitor one sample at random (lib/clarify/samples.ts). The check sends no
// cookie, so each request can get another sample, and the check can name no single question in advance.
// This file sends no request. The questions come from the same data file as the page.
import data from "../lib/clarify/samples.json" with { type: "json" };

// The same two ids as CLIENT_WORK_SAMPLE and CLIENT_WORK_FALLBACK in lib/clarify/samples.ts.
const CLIENT_WORK = "permit";
const CLIENT_WORK_FALLBACK = "counters";

// `text` is the text that a visitor sees. The page shows two sample questions: the visitor's own sample at
// the top, then the Client work card. That card is the permit sample, or the counters sample when the
// visitor's own sample is the permit one. No sample question is on the page twice.
// `shown` holds the id of each sample question in page order, one entry for each time it is on the page.
export function sampleCards(text, samples = data.samples) {
  const lower = String(text || "").toLowerCase();
  const found = [];
  for (const sample of samples) {
    const question = sample.question.toLowerCase();
    for (let at = lower.indexOf(question); at >= 0; at = lower.indexOf(question, at + question.length)) {
      found.push({ id: sample.id, at });
    }
  }
  const shown = found.sort((a, b) => a.at - b.at).map((card) => card.id);
  const [own, clientWork] = shown;
  const ok = shown.length === 2 && clientWork === (own === CLIENT_WORK ? CLIENT_WORK_FALLBACK : CLIENT_WORK);
  return { ok, shown };
}
