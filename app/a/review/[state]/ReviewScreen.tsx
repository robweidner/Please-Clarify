"use client";
import { useEffect, useRef, useState } from "react";
import { AnswerScreen } from "@/app/a/[id]/AnswerPage";
import type { AnswerLink } from "@/app/a/[id]/useAnswerLink";
import { reviewInfo, type ReviewState } from "../states";

// One review screen. It draws the real answer page from a made-up state. It reads no record and sends
// nothing: "Try again" and "Send" only move to the next made-up state.
export default function ReviewScreen({ state, brand }: { state: ReviewState; brand?: string }) {
  const [now, setNow] = useState<ReviewState>(state);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(state === "sent" ? "Thursday" : "");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const later = (next: () => void) => { clearTimeout(timer.current); timer.current = setTimeout(next, 700); };

  const link: AnswerLink = {
    info: reviewInfo(now, brand),
    loadErr: now === "read-failure",
    unavailable: now === "unavailable",
    // After "Try again": the loading screen, then the question.
    load: () => { if (now === "read-failure") { setNow("loading"); later(() => setNow("question")); } },
    state: now === "sent" ? "done" : sending ? "sending" : "idle",
    sent,
    error: "",
    submit: ({ summary }) => new Promise<boolean>((resolve) => {
      setSending(true);
      later(() => { setSent(summary); setSending(false); setNow("sent"); resolve(true); });
    }),
  };
  return <AnswerScreen link={link} />;
}
