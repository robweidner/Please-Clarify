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

// The words of one sample card as a visitor reads them: the question, each choice, "Other…" and the line
// that names the settled choice. The landing page draws every sample card in this form.
export function cardText(sample) {
  return `${sample.question} ${sample.options.join(" ")} Other… Settled: ${sample.landingSettled}.`;
}

// The same card as the label of the card at the top of the landing page says it. A visitor who cannot
// see the card hears this label.
export function cardLabel(sample) {
  return `Sample question from ${sample.from}, ${sample.role}: ${sample.question} Choices: ${sample.options.join(", ")}, Other. Settled: ${sample.landingSettled}.`;
}

// `text` with each sample card taken out, in the two forms above. Only the exact words of a card go. A
// card with other words in it stays in the text, so a check of the remaining text still reads those words.
export function withoutSampleCards(text, samples = data.samples) {
  let rest = String(text || "");
  for (const sample of samples) {
    for (const card of [cardText(sample), cardLabel(sample)]) rest = rest.split(card).join(" ");
  }
  return rest;
}
