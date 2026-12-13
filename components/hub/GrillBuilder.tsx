"use client";
import { useRef, useState } from "react";
import type { QuestionSpec } from "@/lib/core/types";
import { slugifyBuddy } from "@/lib/core/schema";
import { shareLead } from "@/lib/share";
import MessageBubble from "@/components/MessageBubble";
import OptionsBuilder from "@/components/OptionsBuilder";
import ToneToggle from "@/components/ToneToggle";
import { CloseIcon, PlusIcon } from "@/components/icons";
import Segmented from "@/components/hub/Segmented";
import { buddyBadge, hubFetch, messageOf, type BuddiesState, type Buddy, type Sb } from "@/components/hub/api";
import {
  HEADER_MAX, HUB_PRESETS, MAX_QUESTIONS, activePresetId, blankForm, formFromPreset, isDirty, newQuestion, questionsFromDraft,
  type Form, type QDraft,
} from "@/components/hub/form";
import { badge, badgeTone, errorBox, input, label } from "@/components/hub/ui";

type DraftResponse = { context?: string; questions?: QuestionSpec[]; poweredBy?: "ai" | "fallback" };
type Size = "1" | "3";

// The buddy a recipient resolves to: the tapped chip, or a typed name that matches a buddy's slug
// (the same match POST /api/grill makes on its side).
export function buddyFor(form: Form, buddies: Buddy[]): Buddy | undefined {
  const picked = form.buddyId ? buddies.find((b) => b.id === form.buddyId) : undefined;
  if (picked) return picked;
  const slug = slugifyBuddy(form.recipient);
  return slug ? buddies.find((b) => b.slug === slug) : undefined;
}

function QuestionEditor({ clarify, q, index, solo, busy, promptRef, onChange, onRemove }: {
  clarify?: boolean;
  q: QDraft;
  index: number;
  // true in quick mode: one question, no header field, nothing to remove.
  solo: boolean;
  busy: boolean;
  promptRef?: React.Ref<HTMLTextAreaElement>;
  onChange: (next: Partial<QDraft>) => void;
  onRemove: () => void;
}) {
  const n = index + 1;
  const select = (
    <Segmented
      label={`How many options can they pick for question ${n}`}
      value={q.multi ? "multi" : "single"}
      onChange={(v) => onChange({ multi: v === "multi" })}
      disabled={busy}
      options={[{ id: "single", label: "Pick one" }, { id: "multi", label: "Pick many" }]}
    />
  );
  const prompt = (
    <textarea
      ref={promptRef}
      className={input}
      aria-label={solo ? undefined : `Question ${n}`}
      placeholder={solo ? (clarify ? "What needs a decision?" : "What are you in the mood for?") : "Ask one thing, in their words"}
      required={solo}
      rows={2}
      value={q.prompt}
      onChange={(e) => onChange({ prompt: e.target.value })}
      maxLength={2000}
      disabled={busy}
    />
  );

  if (solo)
    return (
      <div className="space-y-4">
        <label className="block">
          <span className={label}>Your one question</span>
          {prompt}
        </label>
        <OptionsBuilder value={q.options} onChange={(options) => onChange({ options })} disabled={busy} />
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          {!clarify && <span className="text-xs text-white/45">They can always write their own answer.</span>}
          {select}
        </div>
      </div>
    );

  return (
    <li className="pop-in rounded-2xl border border-white/10 bg-black/25 p-3.5 sm:p-4">
      <div className="flex items-center gap-2">
        <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-amber-300 text-xs font-bold text-black">{n}</span>
        <input
          className={`${input} min-w-0 flex-1`}
          aria-label={`Short label for question ${n}`}
          placeholder={`Short label, e.g. ${["Size", "Timing", "Budget", "Scope", "Owner"][index % 5]}`}
          value={q.header}
          onChange={(e) => onChange({ header: e.target.value })}
          maxLength={HEADER_MAX}
          disabled={busy}
        />
        <span className="hidden shrink-0 text-xs tabular-nums text-white/30 sm:inline">{q.header.length}/{HEADER_MAX}</span>
        <button type="button" onClick={onRemove} disabled={busy} aria-label={`Remove question ${n}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-white/40 transition hover:bg-red-400/10 hover:text-red-300 disabled:opacity-40">
          <CloseIcon />
        </button>
      </div>
      <div className="mt-3">{prompt}</div>
      <div className="mt-3"><OptionsBuilder value={q.options} onChange={(options) => onChange({ options })} disabled={busy} /></div>
      <div className="mt-3 flex justify-end">{select}</div>
    </li>
  );
}

type Props = {
  clarify?: boolean;
  sb: Sb;
  form: Form;
  setForm: React.Dispatch<React.SetStateAction<Form>>;
  buddies: BuddiesState;
  busy: boolean;
  err: string;
  questionRef: React.Ref<HTMLTextAreaElement>;
  onSubmit: (e: React.FormEvent) => void;
  onClearErr: () => void;
  onAddBuddy: () => void;
};

export default function GrillBuilder({ clarify, sb, form: f, setForm, buddies, busy, err, questionRef, onSubmit, onClearErr, onAddBuddy }: Props) {
  const [goal, setGoal] = useState("");
  const [size, setSize] = useState<Size>("1");
  const [drafting, setDrafting] = useState(false);
  const [draftErr, setDraftErr] = useState("");
  // Questions set aside when switching to Quick, so switching back to Extensive loses nothing.
  const stash = useRef<{ firstKey: number; rest: QDraft[] } | null>(null);

  const solo = f.questions.length === 1;
  const full = f.questions.length >= MAX_QUESTIONS;
  const active = buddyFor(f, buddies.buddies);
  const preset = activePresetId(f);
  const first = f.questions[0];
  const set = (next: Partial<Form>) => setForm((cur) => ({ ...cur, ...next }));

  function setQuestion(key: number, next: Partial<QDraft>) {
    setForm((cur) => ({ ...cur, questions: cur.questions.map((q) => (q.key === key ? { ...q, ...next } : q)) }));
  }

  function addQuestion() {
    if (full) return;
    setForm((cur) => ({ ...cur, questions: [...cur.questions, newQuestion()] }));
  }

  function removeQuestion(key: number) {
    setForm((cur) => (cur.questions.length <= 1 ? cur : { ...cur, questions: cur.questions.filter((q) => q.key !== key) }));
  }

  function setMode(mode: "quick" | "extensive") {
    if (mode === "quick" && !solo) {
      stash.current = { firstKey: first.key, rest: f.questions.slice(1) };
      set({ questions: f.questions.slice(0, 1) });
    } else if (mode === "extensive" && solo) {
      const back = stash.current?.firstKey === first.key ? stash.current.rest : [newQuestion()];
      stash.current = null;
      set({ questions: [...f.questions, ...back].slice(0, MAX_QUESTIONS) });
    }
  }

  async function draft() {
    const text = goal.trim();
    if (drafting || busy) return;
    if (!text) { setDraftErr("Type a rough goal first."); return; }
    setDraftErr(""); setDrafting(true); onClearErr();
    try {
      const recipient = f.recipient.trim();
      const j = await hubFetch<DraftResponse>(sb, "/api/ai/draft", {
        method: "POST",
        body: { goal: text.slice(0, 2000), size: Number(size), tone: f.tone, ...(recipient ? { recipient } : {}) },
      });
      const questions = questionsFromDraft(Array.isArray(j.questions) ? j.questions : []);
      if (!questions.length) throw new Error("The draft came back empty. Try a more specific goal.");
      const context = typeof j.context === "string" ? j.context.trim() : "";
      stash.current = null;
      setForm((current) => current === f
        ? { ...current, questions, context, rawContext: !!context, drafted: j.poweredBy === "ai" ? "ai" : "fallback" }
        : current);
    } catch (x) {
      setDraftErr(messageOf(x, "Could not draft that. Try again."));
    }
    setDrafting(false);
  }

  const previewQuestion = first.prompt.trim()
    ? `${first.prompt.trim()}${f.questions.length > 1 ? ` (+${f.questions.length - 1} more)` : ""}`
    : "Your question shows up here.";

  const questionFields = <>
          {solo ? (
            <QuestionEditor clarify={clarify} q={first} index={0} solo busy={busy} promptRef={questionRef} onChange={(next) => setQuestion(first.key, next)} onRemove={() => {}} />
          ) : (
            <div>
              <div className="flex items-baseline justify-between px-1 pb-2 text-xs text-white/50">
                <span className="font-medium uppercase tracking-wider">Your questions</span>
                <span className="tabular-nums text-white/35">{f.questions.length}/{MAX_QUESTIONS}</span>
              </div>
              <ol className="space-y-3">
                {f.questions.map((q, i) => (
                  <QuestionEditor clarify={clarify} key={q.key} q={q} index={i} solo={false} busy={busy} promptRef={i === 0 ? questionRef : undefined} onChange={(next) => setQuestion(q.key, next)} onRemove={() => removeQuestion(q.key)} />
                ))}
              </ol>
            </div>
          )}
          <button
            type="button"
            onClick={addQuestion}
            disabled={busy || full}
            className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-white/20 px-3.5 py-2 text-xs font-medium text-white/70 transition hover:border-amber-300/60 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <PlusIcon className="h-3.5 w-3.5" />{full ? `${MAX_QUESTIONS} questions max` : solo ? "Add another question" : "Add question"}
          </button>

  </>;

  const DraftTools = clarify ? "details" : "div";
  const presets = (
      <div className="mb-3">
        <p className="mb-2 px-1 text-xs font-medium uppercase tracking-wider text-white/50">
          Quick start <span className="normal-case tracking-normal text-white/35">{clarify ? "· choose a starting point" : "· one tap fills everything"}</span>
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(clarify ? [...HUB_PRESETS].sort((a, b) => Number(b.tone === "professional") - Number(a.tone === "professional")) : HUB_PRESETS).map((p) => {
            const on = preset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={on}
                disabled={busy}
                onClick={() => { onClearErr(); stash.current = null; setForm(formFromPreset(p)); }}
                className={`group rounded-2xl border px-3.5 py-3 text-left transition active:scale-[0.97] ${
                  on ? "border-ember/70 bg-ember/15 shadow-[0_10px_30px_-14px_rgba(255,106,26,0.9)]" : "border-white/10 bg-white/[0.04] hover:border-ember/40 hover:bg-white/[0.07]"
                }`}
              >
                <span className="flex items-center justify-between">
                  <span aria-hidden className="text-xl transition group-hover:scale-110">{p.emoji}</span>
                  <span className={`rounded-full px-1.5 py-0.5 text-[10px] uppercase tracking-wider ${p.work ? "bg-sky-400/15 text-sky-200" : "bg-heat/15 text-heat"}`}>{p.work ? "Work" : "Personal"}</span>
                </span>
                <span className="mt-1.5 block text-sm font-semibold text-white/90">{p.label}</span>
                <span className="mt-0.5 block text-[11px] text-white/40">{p.questions.length > 1 ? `${p.questions.length} questions · Extensive` : "1 question · Quick"}</span>
              </button>
            );
          })}
        </div>
      </div>
  );

  return (
    <>
      {!clarify && presets}
      <section aria-label={clarify ? "Write a question" : "Build your grill"} className={clarify ? "min-w-0" : "glow-card rounded-3xl border border-white/10 bg-[#141110]/90 p-5 sm:p-6"}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {!clarify && <h1 className="text-xl font-semibold">Build your grill</h1>}
          <Segmented
            label={clarify ? "Number of questions" : "Grill size"}
            value={solo ? "quick" : "extensive"}
            onChange={setMode}
            disabled={busy}
            options={[
              { id: "quick", label: clarify ? "One question" : "Quick · 1Q", hint: clarify ? "Ask one question" : "One question, answered in one tap" },
              { id: "extensive", label: clarify ? "Multiple questions" : "Extensive · 2–5Q", hint: "A short stepped card of 2 to 5 questions" },
            ]}
          />
        </div>

        {/* Outside the <form> on purpose: Enter here drafts questions, it never sends the grill. */}
        <DraftTools className={clarify ? "mb-2" : "contents"}>
        {clarify && <summary>Templates and drafting</summary>}
        {clarify && presets}
        <div className="mt-4 rounded-2xl border border-amber-300/20 bg-amber-300/[0.05] p-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex min-w-0 flex-1 basis-56 items-center gap-2 rounded-xl border border-white/10 bg-black/30 px-3 transition focus-within:border-amber-300/60">
              <span aria-hidden className="shrink-0 text-sm">✨</span>
              <span className="sr-only">Draft with AI: describe what you need to find out</span>
              <input
                className="min-w-0 flex-1 bg-transparent py-2.5 text-sm text-white placeholder-white/35 outline-none"
                placeholder={clarify ? "Confirm the scope for the next delivery" : "e.g. Pick Christmas clothes for my wife"}
                value={goal}
                maxLength={2000}
                disabled={drafting}
                onChange={(e) => { setGoal(e.target.value); if (draftErr) setDraftErr(""); }}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); void draft(); } }}
              />
            </label>
            <Segmented
              label="Draft size"
              value={size}
              onChange={setSize}
              disabled={drafting}
              options={[{ id: "1", label: "1Q Quick" }, { id: "3", label: "3Q Extensive" }]}
            />
            <button
              type="button"
              onClick={() => void draft()}
              disabled={drafting || busy}
              aria-busy={drafting}
              className="inline-flex items-center gap-2 rounded-full bg-amber-300 px-4 py-2 text-sm font-semibold text-black transition hover:bg-amber-200 active:scale-[0.98] disabled:cursor-wait disabled:opacity-60"
            >
              {drafting && <span aria-hidden className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-black/30 border-t-black/80" />}
              {drafting ? "Drafting…" : "✨ Draft with AI"}
            </button>
          </div>
          <div className="mt-2 flex min-h-5 flex-wrap items-center gap-2 px-1 text-xs" aria-live="polite">
            {draftErr ? <span className="text-red-300" role="alert">{draftErr}</span>
              : f.drafted ? (
                <>
                  <span className={`${badge} ${f.drafted === "ai" ? badgeTone.wait : badgeTone.plain}`}>{f.drafted === "ai" ? "✨ Drafted with AI" : "Smart template"}</span>
                  <span className="text-white/45">{f.drafted === "ai" ? "Review it, tweak anything, then send." : "AI was not available, so this is a starter. Edit it to fit."}</span>
                </>
              ) : <span className="text-white/40">Type a rough goal and get the context, questions and options filled in.</span>}
          </div>
        </div>

        </DraftTools>

        <form onSubmit={onSubmit} className="mt-5 space-y-4">
          {f.parent && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.07] px-3.5 py-2.5 text-sm">
              <p className="min-w-0 text-emerald-100/90">
                <span aria-hidden>↳ </span>Follow-up in the thread <span className="text-white/60">“{f.parent.question.length > 70 ? `${f.parent.question.slice(0, 70).trimEnd()}…` : f.parent.question}”</span>
              </p>
              <button type="button" onClick={() => set({ parent: null })} className="shrink-0 rounded-full px-2 py-1 text-xs text-white/55 transition hover:bg-white/10 hover:text-white">Send as new</button>
            </div>
          )}

          {clarify && questionFields}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block">
                <span className={label}>Who are you asking?</span>
                <input
                  className={input}
                  placeholder={clarify ? "Name or contact" : "Sam, or tap a buddy below"}
                  value={f.recipient}
                  onChange={(e) => set({ recipient: e.target.value, buddyId: null })}
                  maxLength={200}
                  disabled={busy}
                />
              </label>
            </div>
            <label className="block">
              <span className={label}>{f.rawContext ? "Context" : "Why you're asking"} <span className="normal-case tracking-normal text-white/35">(optional)</span></span>
              <span className="flex items-center rounded-xl border border-white/10 bg-white/[0.04] transition focus-within:border-ember/60 focus-within:bg-white/[0.07]">
                {!f.rawContext && <span aria-hidden className="whitespace-nowrap pl-3.5 text-sm text-white/45">To help</span>}
                <input
                  className={`min-w-0 flex-1 bg-transparent py-2.5 text-sm text-white placeholder-white/30 outline-none ${f.rawContext ? "px-3.5" : "px-2"}`}
                  aria-label={f.rawContext ? "Context shown under the question" : "Why you're asking. Finishes the sentence: To help"}
                  placeholder={f.rawContext ? "One line of background" : clarify ? "confirm the project scope" : "book dinner for Saturday"}
                  value={f.context}
                  onChange={(e) => set({ context: e.target.value, ...(e.target.value ? {} : { rawContext: false }) })}
                  maxLength={3900}
                  disabled={busy}
                />
              </span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 px-1 text-xs" role="group" aria-label={clarify ? "Contacts" : "Grilling Buddies"}>
            <span className="text-white/50">{clarify ? "Contacts" : "Grilling Buddies"}</span>
            {buddies.state === "loading" && <span className="text-white/35">Loading…</span>}
            {buddies.state === "error" && (
              <button type="button" onClick={() => void buddies.reload()} className="rounded-full border border-red-400/30 px-2.5 py-1 text-red-200 transition hover:bg-red-400/10">Couldn&apos;t load. Retry</button>
            )}
            {buddies.buddies.map((b) => {
              const info = buddyBadge(b);
              const on = active?.id === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  aria-pressed={on}
                  disabled={busy}
                  onClick={() => set(on ? { recipient: "", buddyId: null } : { recipient: b.display_name, buddyId: b.id })}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 transition active:scale-[0.97] disabled:opacity-50 ${
                    on ? "border-amber-300/60 bg-amber-300/15 text-amber-50" : "border-white/15 text-white/75 hover:border-amber-300/50 hover:bg-white/5"
                  }`}
                >
                  <span aria-hidden>{info.icon}</span>
                  <span className="font-medium">{b.display_name}</span>
                  <span className={`inline-flex items-center gap-1 ${info.tone === "ok" ? "text-emerald-300/90" : info.tone === "wait" ? "text-amber-200/90" : "text-white/45"}`}>
                    <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${info.tone === "ok" ? "bg-emerald-400" : info.tone === "wait" ? "bg-amber-300" : "bg-white/35"}`} />
                    {info.chip}
                  </span>
                </button>
              );
            })}
            {buddies.state === "ready" && buddies.buddies.length === 0 && <span className="text-white/35">None yet. Add one to send without pasting links.</span>}
            <button type="button" onClick={onAddBuddy} className="inline-flex items-center gap-1 rounded-full border border-dashed border-white/20 px-3 py-1.5 font-medium text-white/65 transition hover:border-amber-300/60 hover:text-white">
              <PlusIcon className="h-3 w-3" />{clarify ? "Add contact" : "Add buddy"}
            </button>
          </div>
          {active && (
            <p className="-mt-1 px-1 text-xs text-white/45">
              {clarify ? (active.linked_user_id ? `The question will also appear in ${active.display_name}’s inbox.` : "You can send the private answer link directly.")
                : buddyBadge(active).delivers === "bot" ? `Goes straight to ${active.display_name}'s bot. You also get a link as a backup.`
                : buddyBadge(active).delivers === "inbox" ? `Lands in ${active.display_name}'s ${clarify ? "inbox" : "Grill Them Inbox"}, with an email heads-up. You also get a link.`
                : buddyBadge(active).delivers === "email" ? `${active.display_name} gets an email with the answer link. You also get the link to share.`
                : `You get a private answer link to send to ${active.display_name}.`}
            </p>
          )}

          {!clarify && questionFields}

          <div className="rounded-2xl border border-white/10 bg-black/25 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="px-1 text-xs font-medium uppercase tracking-wider text-white/50">Message tone</span>
              <ToneToggle clarify={clarify} value={f.tone} onChange={(tone) => set({ tone })} />
            </div>
            <MessageBubble className="mt-3" lead={shareLead({ clarify, recipient: f.recipient, context: f.rawContext ? "" : f.context, question: previewQuestion, tone: f.tone })} />
            <p className="mt-2 px-1 text-xs text-white/35">Live preview of your ready-to-paste message.</p>
          </div>

          {err && <p className={errorBox} role="alert">{err}</p>}
          <div className="flex items-center gap-3">
            <button disabled={busy} className="bg-fire rounded-full px-7 py-3 text-sm font-semibold text-white shadow-[0_12px_40px_-10px_rgba(255,77,31,0.9)] transition hover:brightness-110 active:scale-[0.98] disabled:cursor-wait disabled:opacity-50">
              {busy ? "Creating…" : f.parent ? "Send follow-up" : clarify ? "Create answer link" : solo ? "Grill them" : `Grill them · ${f.questions.length} questions`}
            </button>
            {isDirty(f) && !busy && (
              <button type="button" onClick={() => { onClearErr(); stash.current = null; setGoal(""); setDraftErr(""); setForm(blankForm(f.tone)); }} className="rounded-full px-3 py-2 text-sm text-white/45 transition hover:text-white">Clear</button>
            )}
          </div>
        </form>
      </section>
    </>
  );
}
