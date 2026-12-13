"use client";
import { useEffect, useRef } from "react";
import { questionCount, shareQuestion, stateOf, timeLabel, type Grill } from "@/lib/grills";
import { shareLead, shareMessage, type Tone } from "@/lib/share";
import FollowUpButton from "@/components/FollowUpButton";
import MessageBubble from "@/components/MessageBubble";
import ToneToggle from "@/components/ToneToggle";
import styles from "@/components/hub/ClarifyWorkspace.module.css";
import { CheckIcon, CloseIcon, CopyIcon, LinkIcon, OpenIcon, ShareIcon } from "@/components/icons";

// webhookSource: "buddy" is a buddy's own bot webhook, "secret" a server-side WEBHOOK_<SLUG> route.
// inbox: the grill was routed to a signed-in buddy's account, so it is waiting in their Inbox.
export type ShareMeta = { context?: string; tone: Tone; webhookSource?: "buddy" | "secret" | "none"; webhookStatus?: number | "failed"; inbox?: boolean };

// Amber and pulsing while we wait, green the moment the answer lands.
export function StatusPill({ grill, long = false }: { grill: Grill; long?: boolean }) {
  const state = stateOf(grill);
  const shape = `inline-flex shrink-0 items-center gap-2 rounded-full border font-medium ${long ? "px-3 py-1.5 text-xs" : "px-2.5 py-1 text-[10px] uppercase tracking-wider"}`;
  if (state === "answered")
    return <span className={`${shape} badge-pop border-emerald-400/50 bg-emerald-500/20 text-emerald-200`}><span className="h-2 w-2 rounded-full bg-emerald-400" />Answered!</span>;
  if (state === "expired") return <span className={`${shape} border-white/15 text-white/45`}>Expired</span>;
  return (
    <span className={`${shape} border-amber-300/40 bg-amber-300/10 text-amber-200`}>
      <span className="pulse-amber h-2 w-2 rounded-full bg-amber-300" />
      {long ? `Waiting for ${grill.recipient || "an answer"}…` : "Waiting"}
    </span>
  );
}

const action = "inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl px-4 text-sm font-semibold transition active:scale-[0.98]";
const secondary = `${action} basis-[40%] border border-white/15 bg-white/[0.05] text-white/90 hover:border-white/30 hover:bg-white/10 sm:basis-0`;

type Props = {
  clarify?: boolean;
  embedded?: boolean;
  onFollowUp: () => void; busy: boolean;
  grill: Grill; link?: string; meta: ShareMeta; canShare: boolean; copied: string; unsaved: boolean;
  onCopy: (key: string, text: string) => void; onShare: (text: string) => void; onTone: (tone: Tone) => void; onClose: () => void;
};

export default function ShareCard({ clarify, embedded, grill, link, meta, canShare, copied, unsaved, onFollowUp, busy, onCopy, onShare, onTone, onClose }: Props) {
  const state = stateOf(grill);
  const box = useRef<HTMLElement>(null);
  const primary = useRef<HTMLButtonElement>(null);

  // A new card takes the stage: bring it into view and put "Copy message" one key press away.
  useEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
    primary.current?.focus({ preventScroll: true });
  }, []);

  const parts = { clarify, recipient: grill.recipient, context: meta.context, question: shareQuestion(grill), tone: meta.tone };
  const routed = meta.webhookSource === "buddy" || meta.webhookSource === "secret";
  const delivered = routed && typeof meta.webhookStatus === "number" && meta.webhookStatus >= 200 && meta.webhookStatus < 300;
  const inbox = meta.inbox === true || !!grill.recipient_user_id;
  const who = grill.recipient || "them";
  const count = questionCount(grill);
  const chip = "inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium";

  if (clarify) return (
    <section ref={box} aria-label="Ready to share" className={styles.shareCard}>
      <div className={styles.shareHeading}>
        <h2>{state === "answered" ? "Reply received" : state === "expired" ? "Question expired" : "Share your question"}</h2>
        <button type="button" className={styles.link} onClick={onClose} aria-label="Close share card">Close</button>
      </div>
      {!embedded && <p className={styles.shareQuestion}>{shareQuestion(grill)}</p>}
      {state === "answered" ? <>
        <p className={styles.shareMessage}>{grill.answer}</p>
        <button ref={primary} type="button" className={styles.primary} onClick={onFollowUp} disabled={busy}>Ask a follow-up</button>
      </> : state === "expired" || !link ? (
        <p>{state === "expired" ? "This answer link has expired." : "This answer link is unavailable in this browser."}</p>
      ) : <>
        <p className={styles.shareInstructions}>{inbox
          ? "The question is in their inbox. You can also share this link."
          : delivered ? "The question was sent to their bot. You can also share this link."
          : routed ? "Bot delivery failed. You can send the answer link directly."
          : "Send this message or share the answer link directly."}</p>
        <p className={styles.shareMessage}>{shareLead(parts)} <span>{link}</span></p>
        <div className={styles.shareTone}><span>Message tone</span><ToneToggle compact clarify={clarify} value={meta.tone} onChange={onTone} /></div>
        <div className={styles.shareGrid}>
          <button ref={primary} type="button" className={styles.primary} onClick={() => onCopy(`m:${grill.id}`, shareMessage(parts, link))}>
            {copied === `m:${grill.id}` ? "Copied" : "Copy message"}
          </button>
          <button type="button" onClick={() => onCopy(`l:${grill.id}`, link)}>{copied === `l:${grill.id}` ? "Copied" : "Copy link"}</button>
          <a href={link} target="_blank" rel="noopener noreferrer">Open answer link</a>
          {canShare && <button type="button" onClick={() => onShare(shareMessage(parts, link))}>Share message</button>}
        </div>
        {unsaved && <p role="alert">This browser could not save the link. Copy it before closing this tab.</p>}
      </>}
    </section>
  );

  return (
    <section
      ref={box}
      aria-label="Ready to share"
      className={`pop-in relative mb-6 scroll-mt-28 rounded-3xl border p-5 sm:p-6 ${
        state === "answered" ? "border-emerald-400/40 bg-[#0f1613]/95 shadow-[0_30px_80px_-30px_rgba(16,185,129,0.55)]" : "glow-card border-ember/30 bg-[#141110]/95"
      }`}
    >
      <button type="button" onClick={onClose} aria-label="Close share card" className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full text-white/50 transition hover:bg-white/10 hover:text-white">
        <CloseIcon />
      </button>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pr-9">
        <h2 className="text-xl font-bold tracking-tight sm:text-2xl">
          {state === "answered" ? <>{grill.recipient || "They"} <span className="text-emerald-300">answered!</span></> : state === "expired" ? "This grill expired" : <>Ready to <span className="text-fire">share!</span></>}
        </h2>
        <span role="status"><StatusPill grill={grill} long /></span>
      </div>

      {state === "answered" ? (
        <>
          <p className="mt-2 text-sm text-white/60">{shareQuestion(grill)}</p>
          <div className="pop-in mt-4 rounded-2xl border border-emerald-400/40 bg-emerald-500/15 p-4">
            <p className="whitespace-pre-line break-words text-lg font-semibold leading-snug text-white">{grill.answer}</p>
            <p className="mt-1.5 text-xs text-emerald-100/70">{[grill.answered_by, timeLabel(grill.answered_at)].filter(Boolean).join(" · ")}</p>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <FollowUpButton onClick={onFollowUp} disabled={busy} />
            <button type="button" onClick={onClose} className={`${action} border border-white/15 bg-white/[0.05] text-white/90 hover:bg-white/10 sm:w-auto sm:flex-none`}>Done</button>
          </div>
        </>
      ) : state === "expired" || !link ? (
        <p className="mt-2 text-sm text-white/60">
          {state === "expired" ? "Nobody answered within 24 hours. Send a fresh grill below." : "This grill's link is not saved in this browser."}
        </p>
      ) : (
        <>
          {(routed || inbox || count > 1) && (
            <div className="mt-3 flex flex-wrap gap-2" role="status">
              {routed && (
                <span className={`${chip} ${delivered ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-200" : "border-amber-300/40 bg-amber-300/10 text-amber-200"}`}>
                  {delivered ? `⚡ Sent to ${grill.recipient ? `${grill.recipient}'s` : "their"} bot` : "Bot delivery failed. Share the link below."}
                </span>
              )}
              {inbox && <span className={`${chip} border-sky-300/30 bg-sky-400/10 text-sky-200`}>📥 Inbox</span>}
              {count > 1 && <span className={`${chip} border-white/15 bg-white/[0.04] text-white/65`}>{count} questions</span>}
            </div>
          )}
          <p className="mt-2 text-sm text-white/60">
            {delivered || inbox
              ? `Already on its way to ${who}${inbox ? (clarify ? ", waiting in their inbox" : ", waiting in their Grill Them Inbox") : ""}. The link below is a backup you can paste anywhere.`
              : `Paste this anywhere you already talk to ${who}. One tap to answer, no sign-in.`}
          </p>
          <MessageBubble className="mt-4" lead={shareLead(parts)} link={link} />
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            <span className="text-xs text-white/40">Tone</span>
            <ToneToggle compact clarify={clarify} value={meta.tone} onChange={onTone} />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              ref={primary}
              type="button"
              onClick={() => onCopy(`m:${grill.id}`, shareMessage(parts, link))}
              className={`${action} bg-fire basis-full text-base text-white shadow-[0_14px_40px_-12px_rgba(255,77,31,0.9)] hover:brightness-110 sm:basis-0 sm:text-sm`}
            >
              {copied === `m:${grill.id}` ? <><CheckIcon />Copied!</> : <><CopyIcon />Copy message</>}
            </button>
            <button type="button" onClick={() => onCopy(`l:${grill.id}`, link)} className={secondary}>
              {copied === `l:${grill.id}` ? <><CheckIcon />Copied!</> : <><LinkIcon />Copy link</>}
            </button>
            {canShare && (
              <button type="button" onClick={() => onShare(shareMessage(parts, link))} className={secondary}><ShareIcon />Share…</button>
            )}
            <a href={link} target="_blank" rel="noopener noreferrer" className={secondary}><OpenIcon />Open answer link</a>
          </div>
          {unsaved && (
            <p className="mt-3 rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-2 text-xs text-amber-100" role="alert">
              This browser could not save the link. Copy it before you close this tab.
            </p>
          )}
        </>
      )}
    </section>
  );
}
