"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import type { AnswerEntry, AnswersMap, QuestionSpec } from "@/lib/core/types";
import { hasAnswer, summarizeAnswers } from "@/lib/core/types";
import type { GrillSubmission } from "@/components/SteppedGrill";
import { CLARIFY_LOOK, SendError, type FormLook, type SettledEntry } from "./ui";

// The question card: one question, or several shown one at a time with Back and Next.
// Please Clarify draws it in its own look. An answer link with no known brand passes a plain look.

export type ClarifySubmission = GrillSubmission & { entries: SettledEntry[] };

const MAX = 400;
const OTHER = "Other…";
const HINT = "Tap an answer, or write your own.";

// What the client has entered for one question. `own` is the "In your own words" text and counts only
// while Other is picked. `note` is the optional note next to a listed answer.
export type Draft = { picked: string[]; other: boolean; own: string; note: string; noteOpen: boolean };
const EMPTY: Draft = { picked: [], other: false, own: "", note: "", noteOpen: false };

// The note shows next to listed answers, so it counts unless the client is writing a single own answer.
function ownAndNote(q: QuestionSpec, d: Draft) {
  const ownAnswer = d.other || q.options.length === 0;
  const own = ownAnswer ? d.own.trim() : "";
  const note = ownAnswer && !q.multiSelect ? "" : d.note.trim();
  return { ownAnswer, own, note };
}

// An answer is a listed choice or the client's own words. The optional note alone is not an answer.
export function isAnswered(q: QuestionSpec, d: Draft) {
  const { ownAnswer, own } = ownAndNote(q, d);
  return (!(ownAnswer && !q.multiSelect) && d.picked.length > 0) || own.length > 0;
}

export function toEntry(q: QuestionSpec, d: Draft): AnswerEntry {
  const { ownAnswer, own, note } = ownAndNote(q, d);
  const text = [own, note].filter(Boolean).join("\n\n");
  const selected = ownAnswer && !q.multiSelect ? [] : d.picked;
  return { selected, ...(text ? { otherText: text } : {}) };
}

export function toSettled(q: QuestionSpec, d: Draft, withPrompt: boolean): SettledEntry {
  const { ownAnswer, own, note } = ownAndNote(q, d);
  const answer = ownAnswer ? (q.multiSelect ? [...d.picked, own].filter(Boolean).join(", ") : own) : d.picked.join(", ");
  return { ...(withPrompt ? { prompt: q.prompt } : {}), answer, ...(note ? { note } : {}) };
}

function Ring({ on, look }: { on: boolean; look: FormLook }) {
  return (
    <span aria-hidden="true" className={`grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full border-[1.5px] ${on ? look.option.ringOn : look.option.ringOff}`}>
      {on && (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 13l4 4L19 7" /></svg>
      )}
    </span>
  );
}

function Option({ on, label, description, recommended, other = false, disabled, look, onClick }: {
  on: boolean; label: string; description?: string; recommended?: boolean; other?: boolean; disabled: boolean; look: FormLook; onClick: () => void;
}) {
  const tone = on ? look.option.on : other ? look.option.other : look.option.off;
  return (
    <Button variant="plain" size="plain"
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={`flex min-h-[52px] w-full items-center justify-between gap-3 ${look.option.shape} border px-4 py-3 text-left text-base leading-[22px] transition-colors disabled:cursor-not-allowed ${on && other ? "border-dashed" : ""} ${tone} ${look.focus}`}
    >
      {description || recommended ? (
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <span className="[overflow-wrap:anywhere]">{label}</span>
            {recommended && <span className={look.option.badge}>Recommended</span>}
          </span>
          {description && <span className={`text-sm leading-5 [overflow-wrap:anywhere] ${on ? look.option.descriptionOn : look.quiet}`}>{description}</span>}
        </span>
      ) : (
        <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
      )}
      <Ring on={on} look={look} />
    </Button>
  );
}

export default function QuestionForm({ sender, context, questions, withNote, sending = false, error = "", focusFirst = false, preview = false, look = CLARIFY_LOOK, onSubmit }: {
  sender: string;
  context?: string | null;
  questions: QuestionSpec[];
  // A real client can add a note to one question. The sample leaves it out.
  withNote: boolean;
  sending?: boolean;
  error?: string;
  // Focus the question when the card appears, as when the sample shows another question.
  focusFirst?: boolean;
  preview?: boolean;
  look?: FormLook;
  onSubmit: (submission: ClarifySubmission) => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [step, setStep] = useState(0);
  const [moved, setMoved] = useState(focusFirst);
  const [name, setName] = useState("");
  // A field that just opened and should take focus once it is on screen.
  const [focusField, setFocusField] = useState<"own" | "note" | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const ownField = useRef<HTMLTextAreaElement>(null);
  const noteField = useRef<HTMLTextAreaElement>(null);

  const total = questions.length;
  const several = total > 1;
  const index = Math.min(step, total - 1);
  const q = questions[index];
  const draft = drafts[q.id] ?? EMPTY;
  const last = index === total - 1;
  const hasOptions = q.options.length > 0;
  const showOwn = !hasOptions || draft.other;
  // One question: the note field is always there (except while the client writes their own answer).
  // Several: "Add a note" opens it.
  const showNote = withNote && hasOptions && !(draft.other && !q.multiSelect) && (!several || draft.noteOpen);

  const answered = (i: number) => isAnswered(questions[i], drafts[questions[i].id] ?? EMPTY);
  const ready = answered(index);
  const allReady = questions.every((_, i) => answered(i));

  // After Back or Next, move focus to the new question so a screen reader reads it.
  useEffect(() => {
    if (moved) heading.current?.focus();
  }, [index, moved]);

  useEffect(() => {
    if (!focusField) return;
    (focusField === "own" ? ownField : noteField).current?.focus();
    setFocusField(null);
  }, [focusField]);

  function patch(next: Partial<Draft>) {
    setDrafts((all) => ({ ...all, [q.id]: { ...(all[q.id] ?? EMPTY), ...next } }));
  }

  function pick(label: string) {
    if (q.multiSelect) {
      patch({ picked: draft.picked.includes(label) ? draft.picked.filter((p) => p !== label) : [...draft.picked, label] });
      return;
    }
    patch({ picked: [label], other: false });
  }

  function pickOther() {
    if (q.multiSelect) {
      patch({ other: !draft.other });
      if (!draft.other) setFocusField("own");
      return;
    }
    patch({ picked: [], other: true });
    setFocusField("own");
  }

  function go(i: number) {
    if (sending || i < 0 || i >= total) return;
    setMoved(true);
    setStep(i);
  }

  function send() {
    if (sending || !allReady) return;
    const answers: AnswersMap = {};
    const entries: SettledEntry[] = [];
    for (const item of questions) {
      const d = drafts[item.id] ?? EMPTY;
      const entry = toEntry(item, d);
      if (!hasAnswer(entry)) continue;
      answers[item.id] = entry;
      entries.push(toSettled(item, d, several));
    }
    onSubmit({ answers, summary: summarizeAnswers(questions, answers), name: name.trim(), entries });
  }

  const headingId = `question-${index}`;
  const hintId = "answer-hint";
  const primaryReady = last ? allReady : ready;
  const sendLabel = preview ? "Finish preview" : several ? "Send answers" : "Send answer";

  return (
    <Card className={look.card + " gap-0 ring-0 text-base"}>
      <p className={`m-0 text-sm leading-5 ${look.quiet}`}>{sender}</p>
      {several && context && <p className={`mt-0.5 text-sm leading-5 ${look.quiet}`}>{context}</p>}
      {several && (
        <>
          <p className="mt-[18px] text-[13px] font-medium leading-[18px]" aria-live="polite">Question {index + 1} of {total}</p>
          <div aria-hidden="true" className="mt-2 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }}>
            {questions.map((item, i) => (
              <span key={item.id} className={`h-1 rounded-full ${i === index ? look.step.on : i < index ? look.step.done : look.step.todo}`} />
            ))}
          </div>
        </>
      )}

      <div key={q.id} className={moved ? "pop-in flex flex-col" : "flex flex-col"}>
        <h1 id={headingId} ref={heading} tabIndex={-1} className={`${several ? "mt-[18px]" : "mt-2.5"} ${look.heading} [overflow-wrap:anywhere] outline-none`}>
          {q.prompt}
        </h1>
        {!several && context && <p className={`mt-2 text-[15px] leading-[22px] ${look.quiet}`}>{context}</p>}
        {q.multiSelect && hasOptions && <p className={`mt-2 text-sm leading-5 ${look.quiet}`}>Pick every one that fits.</p>}

        {hasOptions && (
          <div role="group" aria-labelledby={headingId} className="mt-[22px] flex flex-col gap-2.5">
            {q.options.map((o) => (
              <Option
                key={o.label}
                on={draft.picked.includes(o.label)}
                label={o.label}
                description={o.description}
                recommended={o.recommended}
                disabled={sending}
                look={look}
                onClick={() => pick(o.label)}
              />
            ))}
            {q.allowOther && <Option on={draft.other} label={OTHER} other disabled={sending} look={look} onClick={pickOther} />}
          </div>
        )}

        {/* allowOther=false is advisory (lib/core/types.ts): the client can still write their own answer,
            through a quieter text control instead of the "Other…" choice. */}
        {hasOptions && !q.allowOther && (
          <Button variant="plain" size="plain"
            type="button"
            aria-expanded={draft.other}
            aria-controls={draft.other ? `own-${index}` : undefined}
            disabled={sending}
            onClick={draft.other ? () => patch({ other: false }) : pickOther}
            className={`mt-3 inline-flex min-h-11 items-center self-start rounded-md px-1 text-[15px] font-medium ${look.link} underline underline-offset-4 transition ${look.linkHover} disabled:cursor-not-allowed ${look.focus} focus-visible:outline-solid`}
          >
            Write my own answer
          </Button>
        )}

        {showOwn && (
          <>
            <Label htmlFor={`own-${index}`} className={`${look.label} mt-4`}>In your own words</Label>
            <Textarea
              id={`own-${index}`}
              ref={ownField}
              rows={3}
              maxLength={MAX}
              value={draft.own}
              disabled={sending}
              onChange={(e) => patch({ own: e.target.value })}
              placeholder="Type a short reply"
              className={`${look.field} resize-none py-3 leading-[22px]`}
            />
          </>
        )}

        {several && withNote && hasOptions && !showNote && !(draft.other && !q.multiSelect) && (
          <Button variant="plain" size="plain"
            type="button"
            disabled={sending}
            onClick={() => { patch({ noteOpen: true }); setFocusField("note"); }}
            className={`mt-2.5 min-h-11 self-start rounded px-1 text-[15px] font-medium ${look.link} underline underline-offset-4 ${look.linkHover} ${look.focus}`}
          >
            Add a note
          </Button>
        )}

        {showNote && (
          <>
            <Label htmlFor={`note-${index}`} className={`${look.label} mt-4`}>Add a note (optional)</Label>
            <Textarea
              id={`note-${index}`}
              ref={noteField}
              rows={2}
              maxLength={MAX}
              value={draft.note}
              disabled={sending}
              onChange={(e) => patch({ note: e.target.value })}
              className={`${look.field} resize-none py-3 leading-[22px]`}
            />
          </>
        )}
      </div>

      {last && (
        <>
          <Label htmlFor="answer-name" className={`${look.label} mt-4`}>Your name (optional)</Label>
          <Input
            id="answer-name"
            type="text"
            maxLength={60}
            autoComplete="given-name"
            value={name}
            disabled={sending}
            onChange={(e) => setName(e.target.value)}
            className={`${look.field} h-12`}
          />
        </>
      )}

      {error && <SendError className={look.error}>{error}</SendError>}

      <div className="mt-4 flex gap-2.5">
        {several && index > 0 && (
          <Button variant="plain" size="plain" type="button" onClick={() => go(index - 1)} disabled={sending} className={`${look.back} ${look.focus}`}>
            Back
          </Button>
        )}
        <Button variant="plain" size="plain"
          type="button"
          disabled={sending || !primaryReady}
          aria-busy={sending}
          aria-describedby={!primaryReady && !sending ? hintId : undefined}
          onClick={last ? send : () => go(index + 1)}
          className={`${look.primary.base} flex-1 ${sending ? `${look.primary.on} cursor-wait opacity-80` : primaryReady ? look.primary.on : look.primary.off}`}
        >
          {sending ? "Sending…" : last ? sendLabel : "Next"}
        </Button>
      </div>
      {!primaryReady && !sending && (
        <p id={hintId} className={`mt-2.5 text-center text-[13px] leading-[18px] ${look.quiet}`}>{HINT}</p>
      )}
    </Card>
  );
}
