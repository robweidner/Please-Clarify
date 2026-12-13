"use client";
import { useEffect, useRef, useState } from "react";
import type { AnswerEntry, AnswersMap, QuestionSpec } from "@/lib/core/types";
import { hasAnswer, summarizeAnswers } from "@/lib/core/types";
import { CheckIcon } from "@/components/icons";

export const cardClass = "w-full max-w-md rounded-3xl border border-white/10 bg-[#17130f]/95 p-6 shadow-2xl sm:p-7";
export const fieldClass =
  "w-full rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-3 text-base text-white placeholder-white/35 outline-none transition focus:border-amber-300/60 focus:bg-white/[0.08] disabled:opacity-50";

export type GrillSubmission = { answers: AnswersMap; summary: string; name: string };

const MAX = 400;

// What the person has entered for one question. Typed text is sent only while `otherOn` is true, so
// going back to a listed option never sends text they have moved away from.
type Draft = { selected: string[]; otherOn: boolean; otherText: string };
const EMPTY: Draft = { selected: [], otherOn: false, otherText: "" };

function toEntry(question: QuestionSpec, draft: Draft): AnswerEntry {
  const typed = draft.otherOn || question.options.length === 0 ? draft.otherText.trim() : "";
  return { selected: draft.selected, ...(typed ? { otherText: typed } : {}) };
}

function Choice({ kind, on, label, description, recommended, quiet, disabled, onClick }: {
  kind: "radio" | "checkbox";
  on: boolean;
  label: string;
  description?: string;
  recommended?: boolean;
  quiet?: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const shape = kind === "checkbox" ? "rounded-md" : "rounded-full";
  return (
    <button
      type="button"
      role={kind}
      aria-checked={on}
      disabled={disabled}
      onClick={onClick}
      className={`flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 text-left text-base transition active:scale-[0.98] disabled:opacity-50 ${
        on
          ? "border-amber-300 bg-amber-300/15 font-medium text-white ring-2 ring-amber-300/70 shadow-[0_10px_30px_-12px_rgba(251,191,36,0.6)]"
          : `${quiet ? "border-dashed border-white/20 text-white/70" : "border-white/10 text-white/85"} bg-white/[0.04] hover:border-white/25 hover:bg-white/[0.07]`
      }`}
    >
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="min-w-0 break-words">{label}</span>
          {recommended && (
            <span className="rounded-full bg-amber-300/10 px-2 py-0.5 text-[11px] font-medium leading-4 text-amber-200/90 ring-1 ring-amber-300/25">Recommended</span>
          )}
        </span>
        {description && <span className="mt-0.5 block break-words text-sm font-normal text-white/55">{description}</span>}
      </span>
      {on ? (
        <span className={`badge-pop grid h-6 w-6 shrink-0 place-items-center ${shape} bg-amber-300 text-black`}><CheckIcon className="h-3.5 w-3.5" /></span>
      ) : (
        <span aria-hidden className={`h-6 w-6 shrink-0 ${shape} border border-white/25`} />
      )}
    </button>
  );
}

export default function SteppedGrill({ clarify, asker, context, questions, sending, error, focusFirst = false, onSubmit }: {
  clarify?: boolean;
  asker: string;
  context?: string | null;
  questions: QuestionSpec[];
  sending: boolean;
  error: string;
  // Moves focus to the first question when the form appears. Leave it off for a form that is on the
  // page from the start, so the page does not jump.
  focusFirst?: boolean;
  onSubmit: (submission: GrillSubmission) => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [step, setStep] = useState(0);
  const [moved, setMoved] = useState(focusFirst);
  const [name, setName] = useState("");
  const note = useRef<HTMLTextAreaElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const total = questions.length;
  const stepped = total > 1;
  const index = Math.min(step, total - 1);
  const q = questions[index];
  const draft = drafts[q.id] ?? EMPTY;
  const last = index === total - 1;
  const multi = q.multiSelect === true;
  const hasOptions = q.options.length > 0;

  const answered = (i: number) => hasAnswer(toEntry(questions[i], drafts[questions[i].id] ?? EMPTY));
  const ready = answered(index);
  const allReady = questions.every((_, i) => answered(i));
  // A step opens once every earlier question has an answer.
  const reachable = (i: number) => i <= index || questions.slice(0, i).every((_, j) => answered(j));

  // After a step change, move focus to the new question so screen readers announce it.
  useEffect(() => {
    if (moved) heading.current?.focus();
  }, [index, moved]);

  function patch(next: Partial<Draft>) {
    setDrafts((all) => ({ ...all, [q.id]: { ...(all[q.id] ?? EMPTY), ...next } }));
  }

  function go(i: number) {
    if (sending || i === index || i < 0 || i >= total || !reachable(i)) return;
    setMoved(true);
    setStep(i);
  }

  // The field is inert while folded away, so focus it once React has opened it.
  const focusNote = () => requestAnimationFrame(() => note.current?.focus());

  function pick(label: string) {
    if (multi) {
      patch({ selected: draft.selected.includes(label) ? draft.selected.filter((s) => s !== label) : [...draft.selected, label] });
      return;
    }
    // Picking a listed option leaves "write my own" mode. An open note on a previous pick stays open.
    patch({ selected: [label], otherOn: draft.otherOn && draft.selected.length > 0 });
  }

  function pickOther() {
    if (multi) {
      patch({ otherOn: !draft.otherOn });
      if (!draft.otherOn) focusNote();
      return;
    }
    patch({ selected: [], otherOn: true });
    focusNote();
  }

  function addNote() {
    patch({ otherOn: true });
    focusNote();
  }

  function send() {
    if (sending || !allReady) return;
    const answers: AnswersMap = {};
    for (const item of questions) {
      const entry = toEntry(item, drafts[item.id] ?? EMPTY);
      if (hasAnswer(entry)) answers[item.id] = entry;
    }
    onSubmit({ answers, summary: summarizeAnswers(questions, answers), name: name.trim() });
  }

  const ownAnswer = draft.otherOn && (multi || draft.selected.length === 0);
  const showNote = !hasOptions || draft.otherOn;
  const noteLabel = !hasOptions ? "Your answer" : ownAnswer ? "Your own answer" : "Add a note";
  const noteId = `ans-${index}`;
  const headingId = `q-${index}`;
  const sendLabel = stepped ? "Send answers" : "Send answer";
  const primaryLabel = sending ? "Sending…" : !last ? "Next" : error ? `Retry: ${sendLabel.toLowerCase()}` : sendLabel;
  const primaryReady = last ? allReady : ready;
  const verb = last ? "send" : "continue";
  const hint = clarify ? "Choose an option or write your own reply." : !hasOptions ? `Type a short reply to ${verb}.`
    : multi ? `Tap every one that fits, or write your own, to ${verb}.`
    : `Tap an option, or write your own, to ${verb}.`;

  return (
    <div data-clarify-reply={clarify || undefined} className={clarify ? "w-full min-w-0 border-t pt-4" : `${cardClass} pop-in`}>
      <p className="text-sm font-medium text-amber-300/90">
        {clarify ? `From ${asker}` : stepped ? `${total} quick questions from ${asker}` : `Quick question from ${asker}`}
      </p>
      {stepped && context && <p className="mt-1.5 text-sm text-white/60">{context}</p>}

      {stepped && (
        <nav aria-label="Progress" className="mt-4">
          <p className="text-xs font-medium text-white/55" aria-live="polite">
            <span className="text-white/90">{index + 1} of {total}</span> · {q.header}
          </p>
          <ol className="mt-1 flex gap-1.5">
            {questions.map((item, i) => (
              <li key={item.id} className="flex-1">
                <button
                  type="button"
                  onClick={() => go(i)}
                  disabled={sending || !reachable(i)}
                  aria-current={i === index ? "step" : undefined}
                  aria-label={`${i + 1} of ${total}: ${item.header}${answered(i) ? ", answered" : ""}`}
                  className="block w-full py-2 disabled:cursor-default"
                >
                  <span className={`block h-1.5 rounded-full transition-colors duration-300 ${i === index ? "bg-amber-300" : answered(i) ? "bg-amber-300/45" : "bg-white/10"}`} />
                </button>
              </li>
            ))}
          </ol>
        </nav>
      )}

      {/* Keyed by question so each step arrives with the same small pop as the card itself. */}
      <div key={q.id} className={moved ? "pop-in" : undefined}>
        <h1 id={headingId} ref={heading} tabIndex={-1} className="mt-2 text-2xl font-semibold leading-snug outline-none">{q.prompt}</h1>
        {!stepped && context && <p className="mt-2 text-white/60">{context}</p>}
        {multi && hasOptions && <p className="mt-2 text-sm text-white/50">Pick every one that fits.</p>}

        {hasOptions && (
          <div className="mt-6 grid gap-2.5" role={multi ? "group" : "radiogroup"} aria-labelledby={headingId}>
            {q.options.map((o) => (
              <Choice
                key={o.label}
                kind={multi ? "checkbox" : "radio"}
                on={draft.selected.includes(o.label)}
                label={o.label}
                description={o.description}
                recommended={o.recommended}
                disabled={sending}
                onClick={() => pick(o.label)}
              />
            ))}
            {q.allowOther && (
              <Choice kind={multi ? "checkbox" : "radio"} on={ownAnswer} label="Other / write my own" quiet disabled={sending} onClick={pickOther} />
            )}
          </div>
        )}

        {hasOptions && !draft.otherOn && (!q.allowOther || (!multi && draft.selected.length > 0)) && (
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1">
            {!multi && draft.selected.length > 0 && (
              <button type="button" onClick={addNote} disabled={sending} className="rounded-full px-1 py-1 text-sm font-medium text-amber-200/90 underline decoration-amber-200/30 underline-offset-4 transition hover:text-amber-100 disabled:opacity-50">
                Add a note
              </button>
            )}
            {!q.allowOther && (
              <button type="button" onClick={pickOther} disabled={sending} className="rounded-full px-1 py-1 text-sm font-medium text-amber-200/90 underline decoration-amber-200/30 underline-offset-4 transition hover:text-amber-100 disabled:opacity-50">
                Other / write my own
              </button>
            )}
          </div>
        )}

        {/* Folds open smoothly: a 0fr to 1fr grid row animates height without measuring anything. */}
        <div className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${showNote ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
          <div className="min-h-0 overflow-hidden" inert={!showNote}>
            <label className="mt-5 block text-sm text-white/55" htmlFor={noteId}>{noteLabel}</label>
            <textarea
              id={noteId}
              ref={note}
              value={draft.otherText}
              onChange={(e) => patch({ otherText: e.target.value })}
              rows={3}
              maxLength={MAX}
              disabled={sending}
              placeholder="Type a short reply"
              className={`${fieldClass} mt-1.5`}
            />
            <p className="mt-1 text-right text-xs text-white/35">{draft.otherText.length}/{MAX}</p>
          </div>
        </div>
      </div>

      {last && (
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} disabled={sending} aria-label="Your name (optional)" placeholder="Your name (optional)" autoComplete="given-name" className={`${fieldClass} ${showNote ? "mt-2" : "mt-4"}`} />
      )}

      {error && (
        <p className="mt-3 rounded-xl border border-red-400/30 bg-red-400/10 px-3 py-2 text-sm text-red-200" role="alert">{error}</p>
      )}

      <div className="mt-5 flex gap-2.5">
        {stepped && index > 0 && (
          <button type="button" onClick={() => go(index - 1)} disabled={sending} className="rounded-full border border-white/15 px-6 py-4 text-base font-medium text-white/80 transition hover:border-white/30 hover:bg-white/5 active:scale-[0.98] disabled:opacity-50">
            Back
          </button>
        )}
        <button
          type="button"
          disabled={sending || !primaryReady}
          aria-busy={sending}
          onClick={last ? send : () => go(index + 1)}
          className={`flex flex-1 items-center justify-center gap-2.5 rounded-full px-6 py-4 text-base font-semibold transition ${
            sending ? "cursor-wait bg-amber-400/60 text-black/70"
            : primaryReady ? "bg-amber-400 text-black shadow-[0_14px_40px_-12px_rgba(251,191,36,0.75)] hover:bg-amber-300 active:scale-[0.98]"
            : "cursor-not-allowed border border-white/10 bg-white/[0.06] text-white/35"
          }`}
        >
          {sending && <span aria-hidden className="h-4 w-4 animate-spin rounded-full border-2 border-black/30 border-t-black/80" />}
          {primaryLabel}
        </button>
      </div>
      {!primaryReady && !sending && (
        <p className="mt-2.5 text-center text-xs text-white/40">{hint}</p>
      )}
    </div>
  );
}
