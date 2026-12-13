"use client";
import { useEffect, useRef } from "react";

// Shared pieces of the Please Clarify answer page and its sample. Warm paper, one centered card.
// Nothing here may use a Grill Them color, icon or name.

export const focusRing = "outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sage";
export const cardClass = "box-border flex flex-col rounded-[28px] border border-hairline bg-card";
export const primaryBase = `h-14 w-full rounded-full text-base font-semibold transition ${focusRing}`;
export const primaryOn = "bg-sage text-card hover:bg-[#1F4539]";
export const primaryButton = `${primaryBase} ${primaryOn}`;
export const textButton = `min-h-11 w-full rounded-full text-[15px] font-medium text-sage underline underline-offset-4 transition hover:text-[#1F4539] ${focusRing}`;
// The design draws fields with #D6CAB3. A field's edge needs 3:1 against the card for WCAG AA, so fields
// use the darker ring color the option buttons already use.
export const fieldClass = `mt-1.5 w-full rounded-[14px] border border-[#8F8572] bg-paper px-3.5 text-base text-ink placeholder:text-[#6B6257] disabled:opacity-60 ${focusRing}`;
export const labelClass = "text-sm leading-5 text-walnut";

// The colors and shapes of the question card. Its behavior and its words are the same in every look.
// Please Clarify uses CLARIFY_LOOK. An answer link with no known brand uses a plain look
// (components/neutral/NeutralAnswer.tsx), so it shows no color or typeface of either product.
export type FormLook = {
  focus: string;
  // The box around the card, with its padding.
  card: string;
  // The color of secondary lines.
  quiet: string;
  // The question itself.
  heading: string;
  // The progress bar of several questions: the current one, the ones before it and the ones after it.
  step: { on: string; done: string; todo: string };
  option: {
    shape: string; on: string; off: string; other: string;
    ringOn: string; ringOff: string; badge: string; descriptionOn: string;
  };
  // A text button, and its hover color.
  link: string;
  linkHover: string;
  label: string;
  field: string;
  back: string;
  primary: { base: string; on: string; off: string };
  error: string;
};

export const CLARIFY_LOOK: FormLook = {
  focus: focusRing,
  card: `${cardClass} p-6`,
  quiet: "text-walnut",
  heading: "font-display text-[27px] font-normal leading-8 tracking-[-0.2px]",
  step: { on: "bg-sage", done: "bg-[#9FB5AC]", todo: "bg-hairline" },
  option: {
    shape: "rounded-2xl",
    on: "border-sage bg-sage text-card",
    off: "border-hairline bg-card text-ink hover:border-[#B8AB92]",
    other: "border-dashed border-[#B8AB92] bg-card text-walnut hover:border-sage",
    ringOn: "border-[rgba(255,253,248,0.75)]",
    ringOff: "border-[#8F8572]",
    badge: "rounded-full bg-[#F3E7D3] px-2 py-px text-xs font-medium leading-[18px] text-ochre-deep",
    descriptionOn: "text-[#DCE6E1]",
  },
  link: "text-sage",
  linkHover: "hover:text-[#1F4539]",
  label: labelClass,
  field: fieldClass,
  back: "h-14 rounded-full border border-[#D6CAB3] bg-card px-6 text-base font-medium text-ink transition hover:border-[#8F8572]",
  primary: { base: primaryBase, on: primaryOn, off: "cursor-not-allowed bg-[#EDE6D8] text-[#6B6257]" },
  error: "mt-4 rounded-[14px] border border-[#E0B7A8] bg-[#FBEEE8] px-4 py-3 text-sm leading-5 text-[#7A2A16]",
};

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main data-brand="please-clarify" className="min-h-screen bg-paper font-sans text-ink selection:bg-sage/20">
      <div className="mx-auto flex w-full max-w-[460px] flex-col gap-3.5 px-4 pb-6 pt-5 sm:pt-14">
        {children}
        <SafetyLine />
      </div>
    </main>
  );
}

export function SafetyLine() {
  return (
    <p className="m-0 px-2 text-xs leading-[18px] text-walnut">
      Sent with{" "}
      <a href="https://pleaseclarify.com" className={`rounded-sm text-sage underline underline-offset-[3px] hover:text-[#1F4539] ${focusRing}`}>Please Clarify</a>
      . It never asks for passwords, codes or payment.
    </p>
  );
}

// The round check that draws itself. Reduced motion shows it already drawn (globals.css).
export function DrawnCheck() {
  return (
    <span aria-hidden="true" className="grid h-11 w-11 place-items-center rounded-full border-[1.5px] border-sage text-sage">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <path className="check-draw" d="M5 13l4 4L19 7" />
      </svg>
    </span>
  );
}

// Moves focus to a heading once it appears, so a screen reader reads the new state.
export function useFocusOnMount<T extends HTMLElement>(on = true) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (on) ref.current?.focus();
  }, [on]);
  return ref;
}

export type SettledEntry = { prompt?: string; answer: string; note?: string };

// What the client sent, shown back in their words.
export function AnswerBox({ entries }: { entries: SettledEntry[] }) {
  return (
    <div className="mt-[18px] flex flex-col gap-3 rounded-2xl border border-hairline bg-paper px-4 py-3.5">
      {entries.map((entry, i) => (
        <div key={i} className="flex flex-col gap-1.5">
          {entry.prompt && <p className="m-0 text-[13px] leading-[18px] text-walnut">{entry.prompt}</p>}
          <p className="m-0 whitespace-pre-line font-display text-[21px] leading-7 [overflow-wrap:anywhere]">{entry.answer}</p>
          {entry.note && <p className="m-0 whitespace-pre-line text-[15px] leading-[22px] text-walnut [overflow-wrap:anywhere]">{entry.note}</p>}
        </div>
      ))}
    </div>
  );
}

export function SettledHeading({ line }: { line: string }) {
  const heading = useFocusOnMount<HTMLHeadingElement>();
  return (
    <>
      <DrawnCheck />
      <h1 ref={heading} tabIndex={-1} className="mt-[18px] font-display text-[46px] font-medium italic leading-[48px] tracking-[-0.8px] text-sage outline-none">Settled.</h1>
      <p className="mt-2.5 text-[17px] leading-6">{line}</p>
    </>
  );
}

// A quiet message: one full screen, a heading and a plain line, sometimes a button. `focus` moves the
// keyboard and the screen reader to the heading when the message appears.
export function QuietMessage({ title, body, action, focus = false }: { title: string; body: string; action?: React.ReactNode; focus?: boolean }) {
  const heading = useFocusOnMount<HTMLHeadingElement>(focus);
  return (
    <div role="status" className={`${cardClass} mt-6 items-start px-6 py-5 sm:mt-10`}>
      <h1 ref={heading} tabIndex={focus ? -1 : undefined} className={`m-0 font-display text-[22px] font-normal leading-7${focus ? " outline-none" : ""}`}>{title}</h1>
      <p className="mt-1.5 text-[15px] leading-[22px] text-walnut">{body}</p>
      {action}
    </div>
  );
}

export function SendError({ children, className = CLARIFY_LOOK.error }: { children: React.ReactNode; className?: string }) {
  return (
    <p role="alert" className={className}>
      {children}
    </p>
  );
}

export function Skeleton() {
  return (
    <div className={`${cardClass} p-6`} aria-busy="true">
      <span className="sr-only">Loading…</span>
      <div aria-hidden className="animate-pulse space-y-3 motion-reduce:animate-none">
        <div className="h-3.5 w-40 rounded-full bg-hairline" />
        <div className="h-7 w-full rounded-lg bg-hairline" />
        <div className="h-7 w-2/3 rounded-lg bg-hairline" />
        <div className="!mt-6 h-[52px] rounded-2xl bg-oat" />
        <div className="h-[52px] rounded-2xl bg-oat" />
        <div className="h-[52px] rounded-2xl bg-oat" />
      </div>
    </div>
  );
}
