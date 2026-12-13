"use client";
import { useEffect, useRef, useState } from "react";
import { trackBrandEvent } from "@/lib/cloud/brand";
import { hasYourAnswer, senderLine } from "@/lib/clarify/answer";
import { nextSampleId, rememberSample, sampleById } from "@/lib/clarify/samples";
import type { QuestionSpec } from "@/lib/core/types";
import { signInWithGoogle } from "@/components/SignInButton";
import { supabaseBrowser } from "@/lib/supabase";
import QuestionForm, { type ClarifySubmission } from "./QuestionForm";
import { AnswerBox, SettledHeading, Shell, cardClass, primaryButton, textButton } from "./ui";

// "See what your client sees": a sample question the visitor answers the way a client would.
// It stays in this page. It creates no Clarification, stores no answer and sends no message.
// The only request it makes is the funnel event that the landing page already sends.

function toQuestions(id: string): QuestionSpec[] {
  const s = sampleById(id);
  return [{ id: "q1", header: "Question", prompt: s.question, multiSelect: false, options: s.options.map((label) => ({ label })), allowOther: true }];
}

// Goes where the landing page's "Sign in to ask your own" goes: Google sign-in, or the app when signed in.
async function askYourOwn(sample: string) {
  trackBrandEvent("please-clarify", "post_answer_signup", { sample });
  const sb = supabaseBrowser();
  const { data } = await sb.auth.getSession();
  if (data.session) {
    window.location.assign("/app");
    return;
  }
  await signInWithGoogle();
}

export function SampleSettled({ sample, submission, onAnother }: { sample: string; submission: ClarifySubmission; onAnother: () => void }) {
  return (
    <div role="status" className={`${cardClass} mt-9 px-6 pb-6 pt-7`}>
      <SettledHeading line={hasYourAnswer(sampleById(sample).from)} />
      <AnswerBox entries={submission.entries} />
      <p className="mt-[22px] text-[15px] leading-[22px] text-walnut">That is all your client does. No app and no account.</p>
      <button type="button" onClick={() => askYourOwn(sample)} className={`${primaryButton} mt-4`}>Ask your own question</button>
      <button type="button" onClick={onAnother} className={`${textButton} mt-1.5`}>See another sample</button>
    </div>
  );
}

export default function ClarifySample({ assigned }: { assigned: string }) {
  const [current, setCurrent] = useState(assigned);
  const [round, setRound] = useState(0);
  const [submission, setSubmission] = useState<ClarifySubmission | null>(null);
  const opened = useRef<string | null>(null);
  const sample = sampleById(current);

  // A new visitor keeps this sample on later visits.
  useEffect(() => rememberSample(assigned), [assigned]);

  // One "opened" event for each sample the visitor sees.
  useEffect(() => {
    const key = `${current}:${round}`;
    if (opened.current === key) return;
    opened.current = key;
    trackBrandEvent("please-clarify", "try_it_start", { sample: current });
  }, [current, round]);

  function answered(next: ClarifySubmission) {
    setSubmission(next);
    trackBrandEvent("please-clarify", "try_it_complete", { sample: current });
  }

  function another() {
    setSubmission(null);
    setCurrent(nextSampleId(current));
    setRound((r) => r + 1);
  }

  return (
    <Shell>
      {submission ? (
        <SampleSettled sample={current} submission={submission} onAnother={another} />
      ) : (
        <>
          <p className="m-0 px-2 text-[13px] leading-[18px] text-ochre-deep">This is a sample. Answer it the way your client would.</p>
          <QuestionForm
            key={round}
            sender={senderLine(sample.from, sample.role)}
            context={sample.context}
            questions={toQuestions(current)}
            withNote={false}
            focusFirst={round > 0}
            onSubmit={answered}
          />
        </>
      )}
    </Shell>
  );
}
