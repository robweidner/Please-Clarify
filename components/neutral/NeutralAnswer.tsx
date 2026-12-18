"use client";
import { useMemo, useState } from "react";
import { normalizeQuestions } from "@/lib/core/types";
import { senderLine, senderName } from "@/lib/clarify/answer";
import type { AnswerLink } from "@/app/a/[id]/useAnswerLink";
import QuestionForm, { type ClarifySubmission } from "@/components/clarify/QuestionForm";
import { useFocusOnMount, type FormLook, type SettledEntry } from "@/components/clarify/ui";

// The answer page while its brand is not known. It shows no name, color, typeface or mark of either
// product: white, system type, one left-aligned column. The page uses it while a link loads, when a link
// cannot be opened, when the read fails, and for a valid reply that names no brand the page knows.
// The unavailable screen is the same for a missing token, a wrong token and a missing record.

const INK = "text-[#202327]";
const QUIET = "text-[#50555B]";
const FOCUS = "outline-none focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-[#24282c]";
const HEADING = "m-0 text-[length:clamp(26px,3vw,34px)] font-[640] leading-[1.16] tracking-[-0.036em] [text-wrap:balance] [overflow-wrap:anywhere]";
const BODY = `mt-3.5 max-w-[38ch] text-[17px] leading-[1.55] ${QUIET}`;
const ACTION = `mt-6 min-h-12 cursor-pointer rounded-lg border border-[#24282c] bg-[#24282c] px-[22px] py-3 text-base font-semibold leading-[1.4] text-white transition hover:bg-[#080a0b] max-sm:w-full ${FOCUS}`;
// Edges of choices and fields. The tone reaches 3:1 on white.
const EDGE = "border-[#868b91]";

export const NEUTRAL_LOOK: FormLook = {
  focus: FOCUS,
  card: "box-border flex flex-col",
  quiet: QUIET,
  heading: HEADING,
  step: { on: "bg-[#24282c]", done: "bg-[#868b91]", todo: "bg-[#dcdfe2]" },
  option: {
    shape: "rounded-lg",
    on: `border-[#24282c] bg-[#f4f5f6] ${INK} shadow-[inset_0_0_0_1px_#24282c]`,
    off: `${EDGE} bg-white ${INK} hover:border-[#24282c]`,
    other: `border-dashed ${EDGE} bg-white ${QUIET} hover:border-[#24282c]`,
    ringOn: "border-[#24282c] bg-[#24282c] text-white",
    ringOff: EDGE,
    badge: "rounded-full bg-[#e9ebee] px-2 py-px text-xs font-medium leading-[18px] text-[#292d30]",
    descriptionOn: QUIET,
  },
  link: INK,
  linkHover: "hover:text-black",
  label: `text-sm leading-5 ${QUIET}`,
  field: `mt-1.5 w-full rounded-lg border ${EDGE} bg-white px-3.5 text-base ${INK} placeholder:text-[#6b7076] disabled:opacity-60 ${FOCUS}`,
  back: `h-12 cursor-pointer rounded-lg border ${EDGE} bg-white px-6 text-base font-medium ${INK} transition hover:border-[#24282c]`,
  primary: {
    base: `min-h-12 w-full rounded-lg text-base font-semibold transition ${FOCUS}`,
    on: "cursor-pointer bg-[#24282c] text-white hover:bg-[#080a0b]",
    off: "cursor-not-allowed bg-[#e9ebee] text-[#5d6268]",
  },
  error: "mt-4 rounded-lg border border-[#d9a9a0] bg-[#fdf1ee] px-4 py-3 text-sm leading-5 text-[#7a2a16]",
};

// The form has no product words. A failed send keeps the answer on screen, as on every answer page.
const COULD_NOT_SEND = "We could not send your answer. It is still here. Please try again.";

type SymbolName = "unavailable" | "answered" | "expired" | "retry";

// Outline symbols. Each one is decoration: the words beside it carry the meaning.
function Mark({ name }: { name: SymbolName }) {
  return (
    <svg aria-hidden="true" width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" className="mb-[22px] block">
      {name === "unavailable" && <path d="M7 12l-2 2a5 5 0 0 0 7 7l2-2M11 6l2-2a5 5 0 0 1 7 7l-2 2M4 3l17 18" />}
      {name === "answered" && <><circle cx="12" cy="12" r="9.5" /><path d="m7.8 12.2 2.9 2.9 5.8-6.2" /></>}
      {name === "expired" && <><circle cx="12" cy="12" r="9.5" /><path d="M12 6.3V12l4.3 2.5" /></>}
      {name === "retry" && <path d="M3 4v6h6M3.4 10a9 9 0 1 1 1.5 7" />}
    </svg>
  );
}

// One plain message. `focus` moves the keyboard and the screen reader to it when it appears.
function Message({ symbol, title, body, focus = false, children }: {
  symbol?: SymbolName; title: string; body?: string; focus?: boolean; children?: React.ReactNode;
}) {
  const heading = useFocusOnMount<HTMLHeadingElement>(focus);
  return (
    <div>
      {symbol && <Mark name={symbol} />}
      <h1 ref={heading} tabIndex={-1} className={`${HEADING} outline-none`}>{title}</h1>
      {body && <p className={BODY}>{body}</p>}
      {children}
    </div>
  );
}

// The answer that was just sent, in the words of the person who sent it.
function Sent({ entries }: { entries: SettledEntry[] }) {
  return (
    <div className="mt-6">
      {entries.map((entry, i) => (
        <div key={i} className="border-t border-[#dddddd] py-[13px]">
          {entry.prompt && <p className={`m-0 text-sm leading-5 ${QUIET}`}>{entry.prompt}</p>}
          <p className="m-0 whitespace-pre-line text-[17px] font-semibold leading-[1.55] [overflow-wrap:anywhere]">{entry.answer}</p>
          {entry.note && <p className={`m-0 whitespace-pre-line text-[15px] leading-[22px] [overflow-wrap:anywhere] ${QUIET}`}>{entry.note}</p>}
        </div>
      ))}
    </div>
  );
}

export function NeutralShell({ children }: { children: React.ReactNode }) {
  return (
    <main data-answer-look="neutral" className={`answer-neutral flex min-h-screen flex-col justify-center bg-white ${INK}`}>
      <div className="mx-auto box-border w-full max-w-[476px] px-[22px] py-14">{children}</div>
    </main>
  );
}

export default function NeutralAnswer({ link, focus = false }: {
  link: AnswerLink;
  // True after the visitor pressed "Try again": the next screen takes the focus.
  focus?: boolean;
}) {
  const { info, loadErr, unavailable, load, state, sent, error } = link;
  const [submission, setSubmission] = useState<ClarifySubmission | null>(null);
  const questions = useMemo(() => (info ? normalizeQuestions(info) : []), [info]);

  async function submit(next: ClarifySubmission) {
    setSubmission(next);
    await link.submit(next);
  }

  let screen: string;
  let message: React.ReactNode = null;
  let form: React.ReactNode = null;
  if (unavailable) {
    screen = "unavailable";
  } else if (loadErr) {
    screen = "failed";
    message = (
      <Message symbol="retry" title="We couldn’t open the link." body="Check your connection and try again." focus={focus}>
        <button type="button" onClick={load} className={ACTION}>Try again</button>
      </Message>
    );
  } else if (!info) {
    screen = "loading";
    message = <Message title="Opening the link…" focus={focus} />;
  } else if (state === "done") {
    screen = "sent";
    // Only this visit shows the answer. A later visit to the same link shows the answered screen.
    const entries = submission?.entries.length ? submission.entries : sent ? [{ answer: sent }] : [];
    message = (
      <Message symbol="answered" title="Settled." body="Your answer was sent. You can close this page." focus>
        {entries.length > 0 && <Sent entries={entries} />}
      </Message>
    );
  } else if (info.status === "answered") {
    screen = "answered";
    message = <Message symbol="answered" title="This question has already been answered." body="You can close this page." focus={focus} />;
  } else if (info.status === "expired") {
    screen = "expired";
    message = <Message symbol="expired" title="This link has expired." body="If you still need to answer, ask the sender for a new link." focus={focus} />;
  } else if (info.status === "pending" && questions.length > 0) {
    screen = "question";
    form = (
      <QuestionForm
        sender={senderLine(senderName(info.asker), null, questions.length)}
        context={info.context}
        questions={questions}
        withNote
        upload={link.uploadClip}
        sending={state === "sending"}
        error={error ? COULD_NOT_SEND : ""}
        focusFirst={focus}
        look={NEUTRAL_LOOK}
        onSubmit={submit}
      />
    );
  } else {
    // A waiting reply with no question the page can show.
    screen = "unavailable";
  }
  if (screen === "unavailable") {
    message = <Message symbol="unavailable" title="This link is unavailable." body="Ask the person who sent it for a new link." focus={focus} />;
  }

  return (
    <NeutralShell>
      {/* One live region for the messages, so a screen reader says each new one once. The form stays
          outside it: a change inside the form must not read the whole form again. */}
      <div aria-live="polite" aria-atomic="true" data-screen={screen}>
        {message && <div key={screen}>{message}</div>}
      </div>
      {form}
    </NeutralShell>
  );
}
