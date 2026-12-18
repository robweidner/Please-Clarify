"use client";
import { useMemo, useState } from "react";
import { normalizeQuestions } from "@/lib/core/types";
import { hasYourAnswer, senderLine, senderName, thankYou } from "@/lib/clarify/answer";
import type { AnswerLink } from "@/app/a/[id]/useAnswerLink";
import QuestionForm, { type ClarifySubmission } from "./QuestionForm";
import { AnswerBox, QuietMessage, SettledHeading, Shell, Skeleton, cardClass, focusRing } from "./ui";

// What a client sees when they open a Please Clarify answer link. It ends at Settled: no sign-in, no
// call to action. It promises no email or note, because nothing confirms the client gets one.

const COULD_NOT_SEND = "We could not send your answer. It is still here. Please try again.";

export function ClientSettled({ asker, submission }: { asker: string; submission: ClarifySubmission }) {
  return (
    <div role="status" className={`${cardClass} mt-6 px-6 pb-7 pt-7 sm:mt-24`}>
      <SettledHeading line={hasYourAnswer(asker)} />
      {submission.entries.length > 0 && <AnswerBox entries={submission.entries} />}
      <p className="mt-[22px] text-[15px] leading-[22px] text-walnut">{thankYou(submission.name)}</p>
    </div>
  );
}

// `focus` is true after the visitor pressed "Try again": the screen that then opens takes the focus.
// The tab title of this page is BRAND_TITLE in lib/answer-link.ts. The answer page sets it.
export default function ClarifyAnswer({ link, focus = false }: { link: AnswerLink; focus?: boolean }) {
  const { info, loadErr, load, state, error } = link;
  const [submission, setSubmission] = useState<ClarifySubmission | null>(null);
  const asker = senderName(info?.asker);
  const questions = useMemo(() => (info ? normalizeQuestions(info) : []), [info]);

  async function submit(next: ClarifySubmission) {
    setSubmission(next);
    await link.submit(next);
  }

  let body: React.ReactNode;
  if (loadErr) {
    body = (
      <QuietMessage
        title="We could not load this question."
        body="It may be the connection."
        action={<button type="button" onClick={load} className={`mt-3.5 h-12 rounded-full bg-sage px-6 text-base font-semibold text-card transition hover:bg-[#1F4539] ${focusRing}`}>Try again</button>}
      />
    );
  } else if (!info) {
    body = <Skeleton />;
  } else if (state === "done" && submission) {
    body = <ClientSettled asker={asker} submission={submission} />;
  } else if (info.status === "answered") {
    // An answered link that was not answered in this visit. The visitor can be a different person, so
    // the page shows no answer and no name, and it does not say who answered.
    body = <QuietMessage title="This question has already been answered." body="You can close this page." focus={focus} />;
  } else if (info.status === "expired") {
    body = <QuietMessage title="This question has closed." body="You do not need to do anything." focus={focus} />;
  } else if (info.status !== "pending" || questions.length === 0) {
    body = <QuietMessage title="This link did not open a question." body="Please check that you opened the whole link." focus={focus} />;
  } else {
    body = (
      <QuestionForm
        sender={senderLine(asker, null, questions.length)}
        context={info.context}
        questions={questions}
        withNote
        upload={link.uploadClip}
        focusFirst={focus}
        sending={state === "sending"}
        error={error ? COULD_NOT_SEND : ""}
        onSubmit={submit}
      />
    );
  }

  return <Shell>{body}</Shell>;
}
