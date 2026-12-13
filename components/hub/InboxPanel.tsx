"use client";
import { useEffect, useState } from "react";
import { displayName } from "@/lib/supabase";
import { questionCount, questionsOf, stateOf, timeLabel, type Grill } from "@/lib/grills";
import SteppedGrill, { type GrillSubmission } from "@/components/SteppedGrill";
import { CheckIcon } from "@/components/icons";
import type { Sb } from "@/components/hub/api";
import { badge, badgeTone } from "@/components/hub/ui";

type Props = {
  clarify?: boolean;
  sb: Sb;
  // Incoming grills, already sorted: waiting first, then settled.
  grills: Grill[];
  // The signed-in user's display name, sent as answered_by when they leave the name field empty.
  me: string;
  loaded: boolean;
  onAnswered: (id: string, next: Partial<Grill>) => void;
  onRefresh: () => void;
};

function StatePill({ grill }: { grill: Grill }) {
  const state = stateOf(grill);
  if (state === "answered") return <span className={`${badge} ${badgeTone.ok} uppercase tracking-wider`}><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />Answered</span>;
  if (state === "expired") return <span className={`${badge} ${badgeTone.plain} uppercase tracking-wider`}>Expired</span>;
  return <span className={`${badge} ${badgeTone.wait} uppercase tracking-wider`}><span className="pulse-amber h-1.5 w-1.5 rounded-full bg-amber-300" />Needs you</span>;
}

// Grills waiting on the signed-in user. A pending one opens into the same stepped card the answer
// page uses, and the answer goes to POST /api/answer with the user's own session. No link needed.
export default function InboxPanel({ clarify, sb, grills, me, loaded, onAnswered, onRefresh }: Props) {
  // undefined: nothing chosen yet, so the first waiting grill is open. null: the person closed it.
  const [open, setOpen] = useState<string | null | undefined>(undefined);
  const [sending, setSending] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [justSent, setJustSent] = useState("");

  const firstPending = grills.find((g) => stateOf(g) === "pending")?.id ?? null;
  const openId = open === undefined ? firstPending : open;
  // Pin the default choice. A newer grill arriving must not close the card someone is filling in.
  useEffect(() => {
    if (open === undefined && firstPending) setOpen(firstPending);
  }, [open, firstPending]);
  const waiting = grills.filter((g) => stateOf(g) === "pending").length;

  async function submit(g: Grill, { answers, summary, name }: GrillSubmission) {
    if (!summary || sending) return;
    setSending(g.id);
    setErrors((e) => ({ ...e, [g.id]: "" }));
    const fail = (message: string) => setErrors((e) => ({ ...e, [g.id]: message }));
    try {
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (!token) { fail("Your session ended. Sign in again to answer."); setSending(""); return; }
      const answered_by = name || me;
      // Only a grill that came with questions[] gets the structured answers map back (same rule as the answer page).
      const structured = Array.isArray(g.questions) && g.questions.length > 0;
      const r = await fetch("/api/answer", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ request_id: g.id, ...(structured ? { answers } : {}), answer: summary, answered_by }),
      });
      if (r.ok) {
        setJustSent(g.id);
        setOpen(g.id); // keep the row open so the confirmation is seen
        onAnswered(g.id, { status: "answered", answer: summary, answered_by, answered_at: new Date().toISOString(), ...(structured ? { answers } : {}) });
      } else {
        const j = (await r.json().catch(() => ({}))) as { error?: string };
        if (j.error === "already_answered" || j.error === "expired") {
          fail(j.error === "expired" ? clarify ? "This question expired before your answer arrived." : "This grill expired before your answer arrived." : clarify ? "This question already has an answer." : "This grill was already answered.");
          onRefresh();
        } else {
          fail(
            r.status >= 500 ? "Something went wrong on our side. Your answer is still here, try again."
            : r.status === 401 ? clarify ? "This question is unavailable to this account." : "This grill is not addressed to this account. Refresh and try again."
            : "That answer could not be sent. Check it and try again.",
          );
        }
      }
    } catch {
      fail("Couldn't reach the server. Check your connection and try again. Your answer is still here.");
    }
    setSending("");
  }

  if (grills.length === 0)
    return (
      <div className="rounded-3xl border border-dashed border-white/15 bg-white/[0.02] px-6 py-12 text-center">
        <p aria-hidden className="text-3xl">{clarify ? "" : "📥"}</p>
        <p className="mt-3 text-base font-semibold text-white/85">{loaded ? "Nothing is waiting on you" : "Loading your inbox…"}</p>
        {loaded && <p className="mx-auto mt-1.5 max-w-sm text-sm text-white/45">{clarify ? "Questions sent to your account appear here." : "When someone grills your account, the question lands here and you answer it in one tap. No link to hunt for."}</p>}
      </div>
    );

  return (
    <div>
      <p className="mb-3 px-1 text-sm text-white/55" role="status">
        {waiting > 0 ? <><span className="font-semibold text-amber-200">{waiting}</span> waiting on you</> : "You're all caught up."}
      </p>
      <ul className="space-y-3">
        {grills.map((g) => {
          const state = stateOf(g);
          const isOpen = openId === g.id;
          const asker = displayName(g.asker);
          const count = questionCount(g);
          const questions = state === "pending" && isOpen ? questionsOf(g) : [];
          return (
            <li key={g.id} className={`rounded-2xl border transition ${state === "pending" ? "border-amber-300/25 bg-amber-300/[0.04]" : state === "answered" ? "border-emerald-400/20 bg-emerald-400/[0.04]" : "border-white/10 bg-white/[0.03]"}`}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : g.id)}
                className="flex w-full items-start gap-3 rounded-2xl p-4 text-left transition hover:bg-white/[0.03]"
              >
                <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10 text-sm font-semibold text-white/80">{asker.slice(0, 1).toUpperCase()}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-start justify-between gap-3">
                    <span className="min-w-0 break-words text-sm font-medium text-white/90">{g.question}</span>
                    <StatePill grill={g} />
                  </span>
                  <span className="mt-1 block text-xs text-white/40">
                    {[`From ${asker}`, count > 1 ? `${count} questions` : "", timeLabel(g.created_at)].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </button>

              {isOpen && (
                <div className="px-4 pb-4">
                  {state === "pending" && questions.length > 0 && (
                    <div className={clarify ? "pt-3" : "flex justify-center pt-1"}>
                      <SteppedGrill
                        key={g.id}
                        clarify={clarify}
                        asker={asker}
                        context={g.context}
                        questions={questions}
                        sending={sending === g.id}
                        error={errors[g.id] ?? ""}
                        onSubmit={(submission) => void submit(g, submission)}
                      />
                    </div>
                  )}
                  {state === "pending" && questions.length === 0 && <p className="text-sm text-white/50">{clarify ? "This question has no answerable fields." : "This grill has no question to answer."}</p>}
                  {state === "answered" && (
                    <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-4 py-3 text-sm text-white">
                      {justSent === g.id && (
                        <p className="pop-in mb-2 flex items-center gap-2 font-semibold text-emerald-200">
                          <span className="badge-pop grid h-5 w-5 place-items-center rounded-full bg-emerald-400 text-black"><CheckIcon className="h-3 w-3" /></span>
                          Sent. {asker} has your answer.
                        </p>
                      )}
                      <p className="whitespace-pre-line break-words">{g.answer}</p>
                      <span className="mt-1 block text-xs text-emerald-100/70">{[g.answered_by, timeLabel(g.answered_at)].filter(Boolean).join(" · ")}</span>
                    </div>
                  )}
                  {state === "expired" && <p className="text-sm text-white/50">{clarify ? "This question closed before it was answered." : `Nobody answered within 24 hours, so this one closed. ${asker} can send a fresh grill.`}</p>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
