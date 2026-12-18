"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { summarizeAnswers } from "@/lib/core/types";
import { questionsOf, timeLabel, type Grill } from "@/lib/grills";
import { REPLY_VIEWS, replyRows, type ReplyView } from "@/components/hub/clarify-replies";
import styles from "./ClarifyWorkspace.module.css";
import { ClipPlayer, useReplyClips } from "./ReplyRecordings";

type View = ReplyView | "outbox" | "inbox" | "buddies" | "connect";
const labels: Record<View, string> = {
  answered: "Answered", waiting: "Waiting", closed: "Closed",
  outbox: "Ask a question", inbox: "Inbox", buddies: "Contacts", connect: "Connect",
};
const tones = ["lavender", "peach", "green"] as const;

function person(row: Grill, answered: boolean) {
  return (answered && row.answered_by?.trim()) || row.recipient?.trim() || "Recipient";
}

function Avatar({ name, tone = "lavender" }: { name: string; tone?: typeof tones[number] }) {
  return <span aria-hidden className={styles.avatar} data-tone={tone}>{name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}</span>;
}

function Reply({ row }: { row: Grill }) {
  const questions = questionsOf(row);
  const { clips, removed } = useReplyClips(row.id);
  const walkthrough = clips.filter((c) => c.question === "all");
  const clipsFor = (id: string) => clips.filter((c) => c.question === id);
  const replies = questions.flatMap((question) => {
    const entry = row.answers?.[question.id];
    if (!entry || (!entry.selected.length && !entry.otherText?.trim())) return [];
    return [{ question, picked: entry.selected.join(", "), other: entry.otherText?.trim() }];
  });
  const removedNote = removed && <div className={styles.note}><small>Recordings</small><div>The recordings were removed after 30 days.</div></div>;
  if (!replies.length) return <div className={styles.answer}><small>Answer</small><p>{row.answer || "No answer text is available."}</p>{clips.map((c) => <ClipPlayer key={c.url} clip={c} questions={questions} />)}{removedNote}</div>;
  const extra = row.answer?.trim();
  const hasExtra = extra && row.answers && extra !== summarizeAnswers(questions, row.answers);
  return <div className={styles.answer}>
    <small>{questions.length > 1 ? "Answers" : "Answer"}</small>
    {walkthrough.map((c) => <ClipPlayer key={c.url} clip={c} questions={questions} />)}
    {replies.map(({ question, picked, other }) => (
      <div key={question.id}>
        {question !== questions[0] && <div>{question.prompt}</div>}
        <p>{picked || other}</p>
        {picked && other && <div className={styles.note}><small>Note</small><div>{other}</div></div>}
        {clipsFor(question.id).map((c) => <ClipPlayer key={c.url} clip={c} />)}
      </div>
    ))}
    {hasExtra && <div className={styles.note}><small>Written answer</small><div>{extra}</div></div>}
    {removedNote}
  </div>;
}

type Props = {
  me: string;
  view: View;
  selection: string;
  fromHistory?: boolean;
  sent: Grill[];
  ready: boolean;
  error: boolean;
  replies: Grill[];
  atReplyLimit: boolean;
  selectionRow?: Grill;
  selectionLoading: boolean;
  selectionError: boolean;
  onRetrySelection: () => void;
  waitingOnYou: number;
  busy: boolean;
  go: (view: View, selection?: string) => void;
  onAsk: () => void;
  onFollowUp: (row: Grill) => void;
  onRetry: () => void;
  onSignOut: () => void;
  waitingActions: (row: Grill) => ReactNode;
  notices?: (open: (view: View, selection?: string) => void) => ReactNode;
  children: ReactNode;
};

export default function ClarifyWorkspace({ me, view, selection, fromHistory, sent, ready, error, replies, atReplyLimit, selectionRow, selectionLoading, selectionError, onRetrySelection, waitingOnYou, busy, go, onAsk, onFollowUp, onRetry, onSignOut, waitingActions, notices, children }: Props) {
  const replyView = REPLY_VIEWS.find((item) => item === view);
  const answered = view === "answered";
  const rows = replyView ? replyRows(answered ? replies : sent, replyView) : [];
  const selected = selection ? rows.find((row) => row.id === selection) ?? (answered ? selectionRow : undefined) : rows[0];
  const selectedIndex = selected ? Math.max(0, rows.indexOf(selected)) : 0;
  const explicit = !!selection && selection !== "list";
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const detail = useRef<HTMLHeadingElement>(null);
  const previous = useRef({ view, selection, selectedId: selected?.id });
  const focusAfter = useRef<{ view: View; selection: string; opener?: string } | null>(null);

  useEffect(() => {
    const prior = previous.current;
    previous.current = { view, selection, selectedId: selected?.id };
    if (fromHistory && (prior.view !== view || prior.selection !== selection)) {
      focusAfter.current = { view, selection, opener: prior.selectedId };
    }
    const intent = focusAfter.current;
    if (!intent) return;
    if (intent.view !== view || intent.selection !== selection) {
      focusAfter.current = null;
      return;
    }

    if (explicit && !selected && ((!ready && !error) || selectionLoading)) return;
    const opener = Array.from(list.current?.querySelectorAll("button") ?? [])
      .find((button) => button.dataset.reply === intent.opener && button.getClientRects().length > 0);
    const target = explicit ? detail.current ?? heading.current : opener ?? heading.current;
    if (target) {
      target.focus();
      focusAfter.current = null;
    }
  }, [view, selection, fromHistory, explicit, selected, ready, error, selectionLoading]);

  function open(next: View, id = "") {
    if (next === view && id === selection) {
      if (id && id !== "list" && !detail.current && ((!ready && !error) || selectionLoading)) {
        focusAfter.current = { view: next, selection: id };
        return;
      }
      (id && id !== "list" ? detail.current ?? heading.current : heading.current)?.focus();
      return;
    }
    focusAfter.current = { view: next, selection: id, opener: id === "list" ? selected?.id : undefined };
    go(next, id);
  }

  const waitingCount = replyRows(sent, "waiting").length;
  const closedCount = replyRows(sent, "closed").length;

  return (
    <main className={styles.workspace}>
      <div className={styles.wrap}>
        <header className={styles.header}>
          <a className={styles.brand} href="/">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 38" aria-hidden="true" focusable="false">
              <path fill="#463dcf" d="M0 15Q0 0 18 0q18 0 18 15T18 30H8L1 36l1-14Z" />
              <path fill="#fa603a" d="M52 21Q52 7 37 7T22 21Q22 34 37 34h8l6 4-1-10Z" />
              <path d="M22 21Q22 8 34 7Q41 23 24 29Z" fill="#211844" />
              <circle cx="14" cy="14" r="3" fill="#fff" />
              <circle cx="41" cy="20" r="3" fill="#fff" />
            </svg>
            Please Clarify
          </a>
          <div className={styles.account}><Avatar name={me} /><span>{me}</span><button type="button" onClick={onSignOut}>Sign out</button></div>
        </header>
        <div className={styles.grid}>
          <nav aria-label="Workspace" className={styles.nav}>
            <div><small>Questions</small>
              <button type="button" aria-current={answered ? "page" : undefined} onClick={() => open("answered")}>Answered{!atReplyLimit && <span>{replies.length || (answered && ready ? "0" : "")}</span>}</button>
              <button type="button" aria-current={view === "waiting" ? "page" : undefined} onClick={() => open("waiting")}>Waiting<span>{ready ? waitingCount : ""}</span></button>
              {(closedCount > 0 || view === "closed") && <button type="button" aria-current={view === "closed" ? "page" : undefined} onClick={() => open("closed")}>Closed<span>{closedCount}</span></button>}
            </div>
            <div><small>Workspace</small>
              <button type="button" aria-current={view === "inbox" ? "page" : undefined} onClick={() => open("inbox")}>Inbox{waitingOnYou > 0 && <span>{waitingOnYou}</span>}</button>
              <button type="button" aria-current={view === "buddies" ? "page" : undefined} onClick={() => open("buddies")}>Contacts</button>
              <button type="button" aria-current={view === "connect" ? "page" : undefined} onClick={() => open("connect")}>Connect</button>
            </div>
          </nav>
          <div className={styles.content}>
            <div className={styles.title}>
              <h1 ref={heading} tabIndex={-1}>{labels[view]}</h1>
              {view !== "outbox" && <button type="button" className={styles.primary} onClick={onAsk}>+ Ask</button>}
            </div>
            {notices?.(open)}
            {error && <div className={styles.status} role="alert"><p>{ready ? "Couldn’t refresh your questions." : "Couldn’t load your questions."}</p><button type="button" className={styles.link} onClick={onRetry}>Retry</button></div>}
            {replyView && !ready && !error && !selected && <p className={styles.status} role="status">Loading your questions…</p>}
            {answered && selectionLoading && <p className={styles.status} role="status">Loading this reply…</p>}
            {answered && selectionError && <div className={styles.status} role="alert"><p>Couldn’t load this reply.</p><button type="button" className={styles.link} onClick={onRetrySelection}>Retry reply</button></div>}
            {replyView && ready && !error && !explicit && rows.length === 0 && (
              <div className={styles.status}>
                <h2>{answered ? "No replies yet" : view === "waiting" ? "No questions waiting" : "No closed questions"}</h2>
                <p>{answered ? "When someone answers a question you send, their reply will appear here." : view === "waiting" ? "Questions you send will appear here until they’re answered or expire." : "Expired questions will appear here."}</p>
                <button type="button" className={styles.link} onClick={answered && waitingCount ? () => open("waiting") : onAsk}>
                  {answered && waitingCount ? "View waiting questions" : sent.length ? "Ask a question" : "Ask your first question"}
                </button>
              </div>
            )}
            {replyView && ready && !error && explicit && !selected && !selectionLoading && !selectionError && (
              <div className={styles.status}><p>This question is unavailable.</p><button type="button" className={styles.link} onClick={() => open(replyView, "list")}>Back to list</button></div>
            )}
            {replyView && (rows.length > 0 || selected) && (
              <div className={styles.split} data-open={!!selected}>
                <div className={styles.entries}>
                {answered && atReplyLimit && <p className={styles.historyNote}>Showing the latest {replies.length} replies.</p>}
                <ul ref={list} aria-label={`${labels[view]} questions`}>
                  {rows.map((row, index) => {
                    const name = person(row, answered);
                    const at = answered ? row.answered_at : row.created_at;
                    return <li key={row.id}>
                      <button type="button" className={styles.entry} data-reply={row.id} aria-current={row === selected ? "true" : undefined} onClick={() => open(replyView, row.id)}>
                        <Avatar name={name} tone={tones[index % tones.length]} />
                        <span className={styles.entryText}>
                          <span className={styles.row}><strong>{name}</strong>{timeLabel(at) && <time dateTime={at ?? undefined}>{timeLabel(at)}</time>}</span>
                          <span>{row.question}</span>
                        </span>
                      </button>
                    </li>;
                  })}
                </ul>
                </div>
                {selected ? (
                  <article className={styles.detail} data-tone={tones[selectedIndex % tones.length]}>
                    <button type="button" className={`${styles.link} ${styles.back}`} onClick={() => open(replyView, "list")}>← Back to list</button>
                    <div className={styles.row}>
                      <div className={styles.recipient}><Avatar name={person(selected, answered)} tone={tones[selectedIndex % tones.length]} /><strong>{person(selected, answered)}</strong></div>
                      {timeLabel(answered ? selected.answered_at : selected.created_at) && <time dateTime={(answered ? selected.answered_at : selected.created_at) ?? undefined}>{timeLabel(answered ? selected.answered_at : selected.created_at)}</time>}
                    </div>
                    <h2 tabIndex={-1} ref={detail}>{selected.question}</h2>
                    {selected.context && <p className={styles.context}>{selected.context}</p>}
                    {answered ? <>
                      <Reply row={selected} />
                      <div className={styles.actions}><button type="button" className={styles.primary} disabled={busy} onClick={() => onFollowUp(selected)}>Ask a follow-up</button></div>
                    </> : <>
                      <div className={styles.answer}><small>{view === "waiting" ? "Awaiting reply" : "Expired"}</small>
                        {questionsOf(selected).length > 1 && <ol>{questionsOf(selected).map((question) => <li key={question.id}>{question.prompt}</li>)}</ol>}
                        {selected.expires_at && <p>{view === "waiting" ? "Answer link expires" : "Answer link expired"} {timeLabel(selected.expires_at)}.</p>}
                      </div>
                      {view === "waiting" && <div className={styles.actions}>{waitingActions(selected)}</div>}
                    </>}
                  </article>
                ) : <p className={styles.choose}>Select a question to open it.</p>}
              </div>
            )}
            {children}
          </div>
        </div>
      </div>
    </main>
  );
}
