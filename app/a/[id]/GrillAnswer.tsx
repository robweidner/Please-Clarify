"use client";
import { useEffect, useMemo, useRef } from "react";
import { displayName } from "@/lib/supabase";
import { normalizeQuestions } from "@/lib/core/types";
import SignInButton from "@/components/SignInButton";
import Confetti from "@/components/Confetti";
import SteppedGrill, { cardClass as card } from "@/components/SteppedGrill";
import type { AnswerLink, SendError } from "./useAnswerLink";

// The Grill Them answer page. Its markup, look and words must not change. tests/answer-page.test.tsx
// compares it with a saved copy. `focus` is true only after the visitor pressed "Try again": the screen
// that then opens takes the focus, and a message gets the one attribute that lets it take it.

const SEND_ERRORS: Record<Exclude<SendError, "">, string> = {
  server: "Something went wrong on our side. Your answer is still here, try again.",
  invalid: "This link is not valid. Check that you opened the full link.",
  rejected: "That answer could not be sent. Check it and try again.",
  network: "Couldn't reach the server. Check your connection and try again. Your answer is still here.",
};

function Message({ title, body, action, focus = false }: { title: string; body?: string; action?: React.ReactNode; focus?: boolean }) {
  const heading = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (focus) heading.current?.focus();
  }, [focus]);
  return (
    <div className={card} role="status">
      <p ref={heading} tabIndex={focus ? -1 : undefined} className={`text-xl font-semibold leading-snug${focus ? " outline-none" : ""}`}>{title}</p>
      {body && <p className="mt-2 text-white/60">{body}</p>}
      {action}
    </div>
  );
}

function Skeleton() {
  return (
    <div className={card} aria-busy="true">
      <span className="sr-only">Loading…</span>
      <div aria-hidden className="animate-pulse space-y-3 motion-reduce:animate-none">
        <div className="h-3.5 w-40 rounded-full bg-white/10" />
        <div className="h-7 w-full rounded-lg bg-white/10" />
        <div className="h-7 w-2/3 rounded-lg bg-white/10" />
        <div className="!mt-6 h-14 rounded-2xl bg-white/[0.06]" />
        <div className="h-14 rounded-2xl bg-white/[0.06]" />
        <div className="h-14 rounded-2xl bg-white/[0.06]" />
      </div>
    </div>
  );
}

function Done({ asker, answer }: { asker: string; answer: string }) {
  return (
    <div className={`${card} pop-in relative overflow-hidden text-center`} role="status">
      <Confetti count={18} />
      <div className="badge-pop relative mx-auto grid h-20 w-20 place-items-center rounded-full bg-emerald-400/15 ring-1 ring-emerald-300/50 shadow-[0_0_50px_-8px_rgba(52,211,153,0.7)]">
        <svg aria-hidden width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.75} strokeLinecap="round" strokeLinejoin="round" className="text-emerald-300">
          <path className="check-draw" d="M5 13l4 4L19 7" />
        </svg>
      </div>
      <h1 className="relative mt-5 text-2xl font-semibold leading-snug">Got it, thanks! {asker} has your answer.</h1>
      {answer && <p className="relative mt-4 whitespace-pre-line break-words rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-3 text-left text-white/85">{answer}</p>}
      <p className="relative mt-4 text-white/55">You can close this page.</p>
      <section className="relative mt-6 rounded-2xl border border-amber-300/20 bg-amber-300/[0.05] p-4 text-left">
        <h2 className="font-semibold text-amber-100">Want easy follow-ups?</h2>
        <p className="mb-4 mt-1 text-sm leading-relaxed text-white/70">Sign in in one tap so {asker} can follow up without another link — or ask someone a quick question yourself.</p>
        <SignInButton variant="hero" label="Continue with Google" />
      </section>
    </div>
  );
}

function AnswerForm({ link, focus }: { link: AnswerLink; focus: boolean }) {
  const { info, loadErr, load, state, sent, error } = link;
  const asker = displayName(info?.asker);
  const sending = state === "sending";
  // One question or several, legacy or new: the form below only ever sees QuestionSpec[].
  const questions = useMemo(() => (info ? normalizeQuestions(info) : []), [info]);

  if (loadErr)
    return (
      <Message
        title="We couldn't load this question."
        body="It may be a connection hiccup."
        action={<button onClick={load} className="mt-5 rounded-full bg-amber-400 px-6 py-2.5 font-semibold text-black transition hover:bg-amber-300">Retry</button>}
      />
    );
  if (!info) return <Skeleton />;
  if (state === "done") return <Done asker={asker} answer={sent} />;
  // An answered link that was not answered in this visit. The visitor can be a different person, so the
  // page names no one. The words are those of the Please Clarify page and of the neutral screen.
  if (info.status === "answered") return <Message title="This question has already been answered." body="You can close this page." focus={focus} />;
  if (info.status === "expired") return <Message title="This question has expired." body="No action needed." focus={focus} />;
  if (info.status !== "pending" || questions.length === 0)
    return <Message title="This link is not valid." body="Check that you opened the full link." focus={focus} />;

  return <SteppedGrill asker={asker} context={info.context} questions={questions} sending={sending} error={error ? SEND_ERRORS[error] : ""} focusFirst={focus} onSubmit={link.submit} />;
}

export default function GrillAnswer({ link, focus = false }: { link: AnswerLink; focus?: boolean }) {
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center px-5 pb-28 pt-10">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[420px] overflow-hidden">
        <div className="absolute left-1/2 top-[-280px] h-[480px] w-[760px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(251,191,36,0.18),transparent)] blur-2xl" />
      </div>
      <div className="relative z-10 flex w-full justify-center">
        <AnswerForm link={link} focus={focus} />
      </div>
      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-white/10 bg-[#0b0a0a]/90 px-5 py-3 text-center text-xs text-white/55 backdrop-blur">
        This is one quick question. It never asks for passwords, codes, or payment.
      </footer>
    </main>
  );
}
