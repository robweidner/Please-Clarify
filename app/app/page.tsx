"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabaseBrowser, displayName } from "@/lib/supabase";
import { isClarifyHost } from "@/lib/cloud/brand";
import { isIncoming, isSent, shareQuestion, sortInbox, stateOf, threadsOf, type Grill } from "@/lib/grills";
import { contextPhrase, contextSentence, isTone, safeAnswerUrl, shareMessage, type Tone } from "@/lib/share";
import { alertState, playChime, primeAudio, requestAlerts, type AlertState } from "@/lib/notify";
import AnsweredBanner from "@/components/AnsweredBanner";
import ShareCard, { type ShareMeta } from "@/components/ShareCard";
import { BellIcon, OpenIcon } from "@/components/icons";
import ActivityFeed from "@/components/hub/ActivityFeed";
import BuddiesPanel from "@/components/hub/BuddiesPanel";
import ConnectPanel from "@/components/hub/ConnectPanel";
import GrillBuilder, { buddyFor } from "@/components/hub/GrillBuilder";
import InboxPanel from "@/components/hub/InboxPanel";
import OutboxList from "@/components/hub/OutboxList";
import { useBuddies, type Buddy, type Sb } from "@/components/hub/api";
import { blankForm, buildQuestions, type Form } from "@/components/hub/form";
import { headerPill, pill, sectionTitle } from "@/components/hub/ui";
import { signInWithGoogle } from "@/components/SignInButton";
import { REPLY_RETURN_PARAM, replyIdFromHash, takeReplyReturn } from "@/lib/clarify/reply-return";
import { useClarifyReplies } from "@/components/hub/useClarifyReplies";
import { useGrills } from "@/components/hub/useGrills";
import ClarifyWorkspace from "@/components/hub/ClarifyWorkspace";
import { replyLocation, type ReplyView } from "@/components/hub/clarify-replies";
import clarifyStyle from "@/components/hub/ClarifyWorkspace.module.css";

type Tab = "outbox" | "inbox" | "buddies" | "connect";
const TABS: { id: Tab; label: string; hint: string }[] = [
  { id: "outbox", label: "Outbox", hint: "Build a grill and follow the ones you sent" },
  { id: "inbox", label: "Inbox", hint: "Grills waiting on you" },
  { id: "buddies", label: "Buddies", hint: "Connected contacts and their threads" },
  { id: "connect", label: "Connect", hint: "API keys, agent setup and email alerts" },
];
const isTab = (v: string): v is Tab => TABS.some((t) => t.id === v);

type View = Tab | ReplyView;

const MAX_BANNERS = 3; // the sticky banner stack must not cover the whole screen

// Prefer the Google profile name; fall back to a capitalized email prefix.
function askerFor(user: User): string {
  const m = user.user_metadata ?? {};
  const n = (m.full_name || m.name || "").toString().trim();
  return displayName(n || user.email, "Someone");
}

function save(key: string, value: unknown): boolean {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

// Stored values are re-checked on the way in, so only real answer links ever reach an href.
function readLinks(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (raw && typeof raw === "object") for (const [id, v] of Object.entries(raw)) { const url = safeAnswerUrl(v); if (url) out[id] = url; }
  return out;
}

function webhookMeta(source: unknown, status: unknown): Pick<ShareMeta, "webhookSource" | "webhookStatus"> {
  return {
    webhookSource: source === "buddy" || source === "secret" || source === "none" ? source : undefined,
    webhookStatus: typeof status === "number" || status === "failed" ? status : undefined,
  };
}

function readMeta(raw: unknown): Record<string, ShareMeta> {
  const out: Record<string, ShareMeta> = {};
  if (raw && typeof raw === "object")
    for (const [id, v] of Object.entries(raw as Record<string, { tone?: unknown; context?: unknown; webhookSource?: unknown; webhookStatus?: unknown; inbox?: unknown }>))
      if (v && isTone(v.tone))
        out[id] = { tone: v.tone, ...webhookMeta(v.webhookSource, v.webhookStatus), ...(v.inbox === true ? { inbox: true } : {}), ...(typeof v.context === "string" && v.context ? { context: v.context } : {}) };
  return out;
}

// POST /api/grill failures, in words the person can act on.
function sendError(status: number, j: { error?: string; detail?: string }, clarify = false): string {
  switch (j.error) {
    case "parent_not_found": return clarify ? "The original question is unavailable. Choose “Send as new” to continue." : "The grill you are following up on is no longer available. Tap “Send as new” and try again.";
    case "buddy_not_found": return clarify ? "That contact is unavailable. Choose another recipient." : "That buddy no longer exists. Pick another recipient and try again.";
    case "invalid_questions": return "One of the questions could not be accepted. Keep each short label under 16 characters and each option unique.";
    case "unauthorized": return "Your session ended. Sign in again to send.";
    default: return clarify ? "Could not send the question. Try again." : j.detail || j.error || `Request failed (${status})`;
  }
}

// Clipboard for pages where the async API is blocked (older browsers, some embedded views).
function legacyCopy(text: string): boolean {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch { return false; }
}

async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return legacyCopy(text); }
}

export default function AppPage() {
  const [sb] = useState(() => supabaseBrowser());
  const [user, setUser] = useState<User | null>(null);
  const [signInReply, setSignInReply] = useState<string | null>(null);
  useEffect(() => {
    const { data } = sb.auth.onAuthStateChange((_event, session) => {
      if (isClarifyHost(window.location.host)) {
        const url = new URL(window.location.href);
        const returning = url.searchParams.get(REPLY_RETURN_PARAM) === "1";
        let intended: string | null = null;
        try { intended = takeReplyReturn(window.sessionStorage); } catch { /* Storage may be blocked. */ }
        if (returning) {
          url.searchParams.delete(REPLY_RETURN_PARAM);
          if (session && !url.hash && intended) url.hash = `answered/${intended}`;
          window.history.replaceState(window.history.state, "", url);
        }
        const reply = replyIdFromHash(url.hash);
        if (!session && reply) {
          setSignInReply(reply);
          setUser(null);
          return;
        }
      }
      setUser(session?.user ?? null);
      if (!session) window.location.replace("/");
    });
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted && isClarifyHost(window.location.host)) {
        try { takeReplyReturn(window.sessionStorage); } catch { /* Storage may be blocked. */ }
      }
    };
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      data.subscription.unsubscribe();
    };
  }, [sb]);

  if (!user && signInReply) return (
    <main className={clarifyStyle.workspace}>
      <div className={clarifyStyle.wrap}>
        <h1 className="mb-4 text-2xl font-semibold">Sign in to see this reply</h1>
        <button type="button" className={clarifyStyle.primary} onClick={() => void signInWithGoogle(replyIdFromHash(window.location.hash))}>Sign in with Google</button>
        <a href="/" className={`${clarifyStyle.link} ml-4`}>Cancel</a>
      </div>
    </main>
  );
  if (!user) return <main className="grid min-h-screen place-items-center text-white/50">Loading...</main>;
  return <Hub key={user.id} user={user} sb={sb} clarify={isClarifyHost(window.location.host)} />;
}

// The Clarification Hub: Outbox (build, sent, threads), Inbox (grills waiting on me),
// Buddies (contacts and their history) and Connect (keys, agent setup, email alerts).
function Hub({ user, sb, clarify }: { user: User; sb: Sb; clarify: boolean }) {
  const me = askerFor(user);
  const [location, setLocation] = useState<{ view: View; selection: string; fromHistory?: boolean }>(() => {
    const hash = window.location.hash;
    const id = hash.slice(1);
    return (clarify && replyLocation(hash)) || { view: isTab(id) ? id : clarify ? "answered" : "outbox", selection: "" };
  });
  const { view: tab, selection } = location;
  // Buddies and Connect load their data on first visit, then stay mounted so nothing typed is lost.
  const [visited, setVisited] = useState<Record<Tab, boolean>>({ outbox: true, inbox: true, buddies: false, connect: false });
  const [links, setLinks] = useState<Record<string, string>>({});
  const [meta, setMeta] = useState<Record<string, ShareMeta>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState("");
  const [toast, setToast] = useState("");
  const [canShare, setCanShare] = useState(false);
  const [alerts, setAlerts] = useState<AlertState>("unsupported");
  const [f, setF] = useState<Form>(() => blankForm(clarify ? "professional" : "friendly"));
  // The grill on the big share card, and whether its link failed to save in this browser.
  const [card, setCard] = useState<Grill | null>(null);
  const [unsaved, setUnsaved] = useState("");
  const [addBuddySignal, setAddBuddySignal] = useState(0);
  const questionInput = useRef<HTMLTextAreaElement>(null);

  const onIncoming = useCallback((fresh: Grill[]) => {
    const who = displayName(fresh[0].asker);
    setToast(clarify
      ? (fresh.length > 1 ? `${fresh.length} new questions are waiting in your inbox.` : `${who} sent you a question.`)
      : (fresh.length > 1 ? `${fresh.length} new grills are waiting in your Inbox.` : `${who} just grilled you. It is waiting in your Inbox.`));
  }, [clarify]);
  const replies = useClarifyReplies(sb, user.id, clarify && tab === "answered" ? selection : "");
  const { grills, live, loadErr, ready, flips, track, patch, dismiss, dismissAll, refresh } =
    useGrills(sb, user.id, onIncoming, clarify, clarify ? replies.load : undefined);
  const buddies = useBuddies(sb);

  const sent = useMemo(() => grills.filter((g) => isSent(g, user.id)), [grills, user.id]);
  const incoming = useMemo(() => sortInbox(grills.filter((g) => isIncoming(g, user.id))), [grills, user.id]);
  const threads = useMemo(() => threadsOf(sent), [sent]);
  const waiting = incoming.filter((g) => stateOf(g) === "pending").length;
  // The first successful load, or a load error, ends the "Loading…" empty states.
  const loaded = ready || !!loadErr;

  const linksKey = `grill-them:links:${user.id}`;
  const metaKey = `grill-them:share:${user.id}`;

  const go = useCallback((next: View, id = "") => {
    setLocation({ view: next, selection: id });
    if (isTab(next)) setVisited((v) => (v[next] ? v : { ...v, [next]: true }));
    try {
      const hash = `#${next}${id ? `/${id}` : ""}`;
      if (clarify) {
        if (window.location.hash !== hash) window.history.pushState(null, "", hash);
      } else {
        window.history.replaceState(null, "", next === "outbox" ? window.location.pathname + window.location.search : hash);
      }
    } catch { /* sandboxed frame */ }
  }, [clarify]);

  useEffect(() => {
    const fromHash = (event?: Event) => {
      const hash = window.location.hash;
      const id = hash.slice(1);
      const reply = clarify ? replyLocation(hash) : null;
      if (reply) setLocation({ ...reply, fromHistory: !!event });
      else if (isTab(id)) {
        setLocation({ view: id, selection: "", fromHistory: !!event });
        setVisited((v) => ({ ...v, [id]: true }));
      } else if (clarify) setLocation({ view: "answered", selection: "", fromHistory: !!event });
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    if (clarify) window.addEventListener("popstate", fromHash);
    return () => {
      window.removeEventListener("hashchange", fromHash);
      if (clarify) window.removeEventListener("popstate", fromHash);
    };
  }, [clarify]);

  useEffect(() => {
    setCanShare(typeof navigator.share === "function");
    setAlerts(alertState());
    try {
      localStorage.removeItem("grill-links");
      setLinks(readLinks(JSON.parse(localStorage.getItem(linksKey) || "{}")));
      setMeta(readMeta(JSON.parse(localStorage.getItem(metaKey) || "{}")));
    } catch { /* Storage may be disabled. Links still work in this tab. */ }
  }, [linksKey, metaKey]);

  // Browsers only allow sound after a click or key press, so wake the audio on the first one.
  useEffect(() => {
    window.addEventListener("pointerdown", primeAudio, { once: true });
    window.addEventListener("keydown", primeAudio, { once: true });
    return () => { window.removeEventListener("pointerdown", primeAudio); window.removeEventListener("keydown", primeAudio); };
  }, []);

  // An answered or expired grill's link is spent. Drop it from this browser.
  useEffect(() => {
    const spent = grills.filter((g) => g.status !== "pending" && (links[g.id] || meta[g.id])).map((g) => g.id);
    if (!spent.length) return;
    const nextLinks = { ...links };
    const nextMeta = { ...meta };
    for (const id of spent) { delete nextLinks[id]; delete nextMeta[id]; }
    setLinks(nextLinks); setMeta(nextMeta);
    save(linksKey, nextLinks); save(metaKey, nextMeta);
  }, [grills, links, meta, linksKey, metaKey]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const metaFor = (id: string): ShareMeta => meta[id] ?? { tone: clarify ? "professional" : "friendly" };
  const messageFor = (g: Grill, link: string) =>
    shareMessage({ recipient: g.recipient, context: metaFor(g.id).context, question: shareQuestion(g), tone: metaFor(g.id).tone, clarify }, link);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setErr(""); setBusy(true);
    try {
      const { data } = await sb.auth.getSession();
      if (!data.session || data.session.user.id !== user.id) throw new Error("Your session changed. Sign in again to send.");
      const built = buildQuestions(f);
      if (built.error) throw new Error(built.error);
      const { questions } = built;
      const buddy = buddyFor(f, buddies.buddies);
      const recipient = f.recipient.trim() || buddy?.display_name || "";
      const context = f.rawContext ? f.context.trim().slice(0, 4000) : contextSentence(f.context);
      // `question` repeats the first prompt for older servers. `questions` is what this server reads.
      const body: Record<string, unknown> = { source: "app", asker: me, question: questions[0].prompt, questions };
      if (recipient) body.recipient = recipient;
      if (context) body.context = context;
      if (f.buddyId || buddy) body.buddy_id = f.buddyId ?? buddy?.id;
      if (f.parent) body.parent_grill_id = f.parent.id; // makes the follow-up part of that grill's thread
      // Asked from pleaseclarify.*: the clarification records the Please Clarify brand. The grill function then puts its answer link on pleaseclarify.com.
      if (clarify) body.brand_variant = "please-clarify";
      const r = await fetch("/api/grill", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify(body),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (j.error === "buddy_not_found") void buddies.reload();
        throw new Error(sendError(r.status, j, clarify));
      }
      const url = safeAnswerUrl(j.answer_page_url);
      const id = typeof j.request_id === "string" ? j.request_id : "";
      if (!url || !id) throw new Error("The server did not return an answer link.");

      const why = f.rawContext ? "" : contextPhrase(f.context);
      const nextLinks = { ...links, [id]: url };
      const nextMeta = {
        ...meta,
        [id]: { tone: f.tone, ...webhookMeta(j.webhook_source, j.webhook_status), ...(buddy?.linked_user_id ? { inbox: true } : {}), ...(why ? { context: why } : {}) },
      };
      setLinks(nextLinks); setMeta(nextMeta);
      const stored = save(linksKey, nextLinks);
      save(metaKey, nextMeta);
      setUnsaved(stored ? "" : id);

      // Show it right away. The next poll replaces this row with the server's copy.
      const row: Grill = {
        id, recipient: recipient || null, question: questions[0].prompt, status: "pending", answer: null, answered_by: null, answered_at: null,
        expires_at: typeof j.expires_at === "string" ? j.expires_at : null, created_at: new Date().toISOString(),
        asker: me, context: context || null,
        questions,
        parent_grill_id: f.parent?.id ?? null, buddy_id: buddy?.id ?? null,
        asker_user_id: user.id, recipient_user_id: buddy?.linked_user_id ?? null, source: "app",
        brand_variant: clarify ? "please-clarify" : "grill-them",
      };
      track(row);
      setCard(row);
      setF(blankForm(f.tone));
    } catch (x) { setErr(x instanceof Error ? x.message : "Something went wrong"); }
    setBusy(false);
  }

  async function copy(key: string, text: string) {
    if (await copyText(text)) {
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? "" : c)), 1800);
    } else setToast("Couldn't copy. Select the text and copy it by hand.");
  }

  async function share(text: string) {
    try { await navigator.share({ text }); }
    catch (x) {
      if (x instanceof DOMException && x.name === "AbortError") return; // closed the share sheet
      setToast((await copyText(text)) ? "Sharing isn't available here, so the message was copied instead." : "Couldn't share. Select the text and copy it by hand.");
    }
  }

  function setTone(id: string, tone: Tone) {
    const next = { ...meta, [id]: { ...metaFor(id), tone } };
    setMeta(next);
    save(metaKey, next);
  }

  async function enableAlerts() {
    primeAudio();
    const state = await requestAlerts();
    setAlerts(state);
    if (state === "granted") playChime();
  }

  // Bring the builder into view with the cursor in the question, from any tab.
  function focusBuilder() {
    go("outbox");
    requestAnimationFrame(() => {
      const field = questionInput.current;
      field?.focus({ preventScroll: true });
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      field?.closest("section")?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    });
  }

  // A follow-up carries parent_grill_id, so it joins the original grill's thread.
  function followUp(grill: Grill) {
    const excerpt = (grill.answer || "").trim().replace(/\s+/g, " ").slice(0, 120).trimEnd();
    setErr("");
    setF({
      ...blankForm(f.tone),
      recipient: grill.recipient || grill.answered_by || "",
      buddyId: grill.buddy_id && buddies.buddies.some((b) => b.id === grill.buddy_id) ? grill.buddy_id : null,
      parent: { id: grill.id, question: grill.question },
      context: excerpt ? `follow up on "${excerpt}"` : "",
    });
    if (card?.id === grill.id) setCard(null);
    if (flips.some((flip) => flip.id === grill.id)) dismiss(grill.id);
    focusBuilder();
  }

  function grillBuddy(buddy: Buddy) {
    setErr("");
    setF({ ...blankForm(f.tone), recipient: buddy.display_name, buddyId: buddy.id });
    focusBuilder();
  }

  function onTabKey(e: React.KeyboardEvent<HTMLDivElement>) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const i = TABS.findIndex((t) => t.id === tab);
    const next = step ? TABS[(i + step + TABS.length) % TABS.length] : e.key === "Home" ? TABS[0] : e.key === "End" ? TABS[TABS.length - 1] : null;
    if (!next) return;
    e.preventDefault();
    go(next.id);
    document.getElementById(`tab-${next.id}`)?.focus();
  }

  const cardGrill = card && (grills.find((g) => g.id === card.id) ?? card);
  const liveTitle = live ? "Connected to Supabase Realtime. Answers show up the moment they land." : "Realtime is reconnecting. Checking for answers every few seconds meanwhile.";

  const shareCard = cardGrill && (
    <ShareCard
      clarify={clarify}
      key={cardGrill.id}
      embedded={clarify && tab === "waiting"}

      grill={cardGrill}
      link={links[cardGrill.id]}
      meta={metaFor(cardGrill.id)}
      canShare={canShare}
      copied={copied}
      unsaved={unsaved === cardGrill.id}
      onCopy={copy}
      onShare={share}
      onTone={(tone) => setTone(cardGrill.id, tone)}
      onFollowUp={() => followUp(cardGrill)}
      busy={busy}
      onClose={() => {
        setCard(null);
        if (clarify && tab === "waiting") {
          requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-share-opener="${CSS.escape(cardGrill.id)}"]`)?.focus());
        } else if (clarify) {
          requestAnimationFrame(() => questionInput.current?.focus());
        }
      }}
    />
  );
  const composer = <>
    {(!clarify || tab === "outbox") && shareCard}
    <GrillBuilder
      clarify={clarify}
      sb={sb}
      form={f}
      setForm={setF}
      buddies={buddies}
      busy={busy}
      err={err}
      questionRef={questionInput}
      onSubmit={send}
      onClearErr={() => setErr("")}
      onAddBuddy={() => { go("buddies"); setAddBuddySignal((n) => n + 1); }}
    />
  </>;

  const inboxPanel = <InboxPanel clarify={clarify} sb={sb} grills={incoming} me={me} loaded={loaded} onAnswered={patch} onRefresh={refresh} />;
  const buddiesPanel = <BuddiesPanel
      clarify={clarify}
    sb={sb} state={buddies} grills={grills} userId={user.id} busy={busy}
    addSignal={addBuddySignal} onGrill={grillBuddy} onFollowUp={followUp} onOpenInbox={() => go("inbox")}
  />;
  const connectPanel = <ConnectPanel clarify={clarify} sb={sb} userEmail={user.email ?? ""} copied={copied} onCopy={copy} />;

  if (clarify) return (
    <ClarifyWorkspace
      me={me} view={tab} selection={selection} fromHistory={location.fromHistory} sent={sent}
      ready={tab === "answered" ? replies.ready : ready}
      error={tab === "answered" ? replies.error : !!loadErr}
      replies={replies.history} atReplyLimit={replies.atLimit}
      selectionRow={replies.selectionRow} selectionLoading={replies.selectionLoading} selectionError={replies.selectionError}
      onRetrySelection={replies.retrySelection}
      waitingOnYou={waiting} busy={busy} go={go}
      onAsk={focusBuilder} onFollowUp={followUp} onRetry={refresh}
      onSignOut={async () => { await sb.auth.signOut(); window.location.replace("/"); }}
      notices={(open) => <>
        {flips.length > 0 && <div className="my-4" role="status">
          <button type="button" className={clarifyStyle.link} onClick={() => { open("answered", flips[0].id); dismiss(flips[0].id); }}>
            Open new reply
          </button>
          {flips.length > 1 && <button type="button" className={`${clarifyStyle.link} ml-4`} onClick={dismissAll}>Dismiss reply notices</button>}
        </div>}
        {toast && <p role="status" className="my-3">{toast}</p>}
      </>}
      waitingActions={(row) => {
        const link = links[row.id];
        if (!link) return <p>{row.recipient_user_id ? "Sent to their inbox." : "The answer link is available in the browser or agent that created this question."}</p>;
        if (cardGrill?.id === row.id) return <div className="min-w-0 w-full">{shareCard}</div>;
        return <>
          <input readOnly aria-label="Answer link" value={link} className="mb-1 w-full rounded-md border border-current/25 p-2 text-sm" onFocus={(e) => e.target.select()} />
          <button type="button" className={clarifyStyle.link} onClick={() => copy(`m:${row.id}`, messageFor(row, link))}>{copied === `m:${row.id}` ? "Copied" : "Copy message"}</button>
          <button type="button" className={clarifyStyle.link} onClick={() => copy(`l:${row.id}`, link)}>{copied === `l:${row.id}` ? "Copied" : "Copy link"}</button>
          <a href={link} target="_blank" rel="noopener noreferrer" className={`${clarifyStyle.link} inline-flex items-center gap-1`}>Open link<OpenIcon className="h-3 w-3" /></a>
          <button type="button" className={clarifyStyle.link} data-share-opener={row.id} onClick={() => setCard(row)}>Share card</button>
        </>;
      }}
    >
      <div hidden={tab !== "outbox"} className={clarifyStyle.panel}>{composer}</div>
      <div hidden={tab !== "inbox"} className={clarifyStyle.panel}>{inboxPanel}</div>
      {visited.buddies && <div hidden={tab !== "buddies"} className={clarifyStyle.panel}>{buddiesPanel}</div>}
      {visited.connect && <div hidden={tab !== "connect"} className={clarifyStyle.panel}>
        <section className={clarifyStyle.browserAlerts} aria-labelledby="browser-alerts-title">
          <h2 id="browser-alerts-title">Browser alerts</h2>
          {alerts === "default" && <button type="button" className={clarifyStyle.link} onClick={enableAlerts}>Enable browser alerts</button>}
          {alerts === "granted" && <>
            <p>Browser alerts are on.</p>
            <button type="button" className={clarifyStyle.link} onClick={() => { primeAudio(); playChime(); }}>Play the answer chime</button>
          </>}
          {alerts === "denied" && <p>Browser alerts are blocked by your browser settings.</p>}
          {alerts === "unsupported" && <p>Browser alerts are unavailable here.</p>}
        </section>
        {connectPanel}
      </div>}
    </ClarifyWorkspace>
  );

  return (
    <main className="relative min-h-screen">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[500px] overflow-hidden">
        <div className="grid-bg absolute inset-0" />
        <div className="absolute left-1/2 top-[-300px] h-[520px] w-[800px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(255,106,26,0.35),rgba(225,29,46,0.12),transparent)] blur-2xl" />
      </div>
      <div className="relative z-10 mx-auto max-w-3xl px-5 py-8 sm:px-8">
        <header className="mb-6 flex items-center justify-between gap-3">
          <a href="/" className="shrink-0 font-semibold tracking-tight">Grill <span className="text-fire">Them</span></a>
          <div className="flex items-center gap-2 text-sm text-white/60 sm:gap-3">
            {alerts === "default" && (
              <button type="button" onClick={enableAlerts} aria-label="Enable browser alerts" className={`${headerPill} border-amber-300/40 bg-amber-300/10 text-amber-100 hover:bg-amber-300/20`}>
                <BellIcon className="h-3.5 w-3.5" /><span>Enable <span className="hidden sm:inline">browser </span>alerts</span>
              </button>
            )}
            {alerts === "granted" && (
              <button type="button" onClick={() => { primeAudio(); playChime(); }} title="Browser alerts are on. Tap to hear the answer chime." className={`${headerPill} border-emerald-400/40 bg-emerald-400/10 text-emerald-200 hover:bg-emerald-400/20`}>
                <span className="h-2 w-2 rounded-full bg-emerald-400" />Alerts on
              </button>
            )}
            {alerts === "denied" && (
              <span title="Notifications are blocked for this site. Allow them in your browser's site settings. The banner and chime still work." className={`${headerPill} border-white/10 text-white/40`}>Alerts blocked</span>
            )}
            <span className="hidden md:inline">{me}</span>
            <button
              type="button"
              onClick={async () => { await sb.auth.signOut(); window.location.replace("/"); }}
              className={`${headerPill} border-white/15 hover:bg-white/5`}
            >Sign out</button>
          </div>
        </header>

        <nav aria-label="Clarification Hub" className="relative mb-6 flex items-center gap-3">
          {/* Phones have no room for the Live badge beside four tabs, so it becomes a status dot on the strip. */}
          <span title={liveTitle} className={`absolute -right-0.5 -top-0.5 z-10 h-2.5 w-2.5 rounded-full ring-2 ring-[#0b0a0a] sm:hidden ${live ? "pulse-dot bg-emerald-400" : "bg-white/35"}`}>
            <span className="sr-only">{live ? "Live" : "Polling"}</span>
          </span>
          <div role="tablist" aria-label="Hub sections" onKeyDown={onTabKey} className="flex min-w-0 flex-1 gap-1 overflow-x-auto rounded-full border border-white/10 bg-[#141110]/80 p-1 backdrop-blur">
            {TABS.map((t) => {
              const on = tab === t.id;
              const count = t.id === "inbox" ? waiting : 0;
              return (
                <button
                  key={t.id}
                  id={`tab-${t.id}`}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  aria-controls={`panel-${t.id}`}
                  aria-label={count ? `${t.label}, ${count} waiting on you` : undefined}
                  tabIndex={on ? 0 : -1}
                  title={t.hint}
                  onClick={() => go(t.id)}
                  className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2 py-2 text-[13px] font-medium transition sm:gap-2 sm:px-4 sm:text-sm ${
                    on ? "bg-white/[0.11] text-white shadow-[inset_0_0_0_1px_rgba(255,138,43,0.45),0_8px_24px_-14px_rgba(255,106,26,0.9)]" : "text-white/55 hover:bg-white/[0.05] hover:text-white"
                  }`}
                >
                  {t.label}
                  {count > 0 && (
                    <span key={count} className="badge-pop pulse-amber inline-grid h-5 min-w-5 place-items-center rounded-full bg-amber-300 px-1.5 text-[11px] font-bold leading-none text-black">{count > 99 ? "99+" : count}</span>
                  )}
                </button>
              );
            })}
          </div>
          <span
            title={liveTitle}
            className={`hidden shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] sm:inline-flex ${live ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300" : "border-white/15 text-white/40"}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${live ? "pulse-dot bg-emerald-400" : "bg-white/30"}`} />
            {live ? "Live" : "Polling"}
          </span>
        </nav>

        {flips.length > 0 && (
          <div className="sticky top-3 z-30 mb-6 space-y-3" role="status" aria-live="polite">
            {flips.slice(0, MAX_BANNERS).map((fl) => <AnsweredBanner key={fl.id} flip={fl} onFollowUp={() => followUp(fl)} busy={busy} onDismiss={() => dismiss(fl.id)} />)}
            {flips.length > MAX_BANNERS && (
              <button type="button" onClick={dismissAll} className="w-full rounded-full border border-emerald-300/50 bg-emerald-800 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-700">
                +{flips.length - MAX_BANNERS} more answered. Dismiss all
              </button>
            )}
          </div>
        )}

        {loadErr && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-red-400/30 bg-red-400/10 px-3 py-2 text-sm text-red-200" role="alert">
            <span>Couldn&apos;t refresh your grills: {loadErr}</span>
            <button type="button" onClick={refresh} className={pill}>Retry</button>
          </div>
        )}

        <div role="tabpanel" id="panel-outbox" aria-labelledby="tab-outbox" hidden={tab !== "outbox"}>
          {composer}

          <h2 className={`${sectionTitle} mb-3 mt-10 flex items-center gap-2`}>
            Sent grills
            <span className="normal-case tracking-normal text-white/35">· follow-ups stay in their thread</span>
          </h2>
          {threads.length === 0 && !loadErr && (
            <p className="text-sm text-white/40">{loaded ? "Nothing yet. Tap a quick start above and send your first grill." : "Loading your grills…"}</p>
          )}
          <OutboxList
            threads={threads}
            buddies={buddies.buddies}
            links={links}
            copied={copied}
            cardId={cardGrill?.id}
            busy={busy}
            messageFor={messageFor}
            onCopy={copy}
            onFollowUp={followUp}
            onShareCard={setCard}
          />

          <h2 className={`${sectionTitle} mb-3 mt-10`}>Database activity</h2>
          <ActivityFeed sb={sb} userId={user.id} />
        </div>

        <div role="tabpanel" id="panel-inbox" aria-labelledby="tab-inbox" hidden={tab !== "inbox"}>
          {inboxPanel}
        </div>

        <div role="tabpanel" id="panel-buddies" aria-labelledby="tab-buddies" hidden={tab !== "buddies"}>
          {visited.buddies && buddiesPanel}
        </div>

        <div role="tabpanel" id="panel-connect" aria-labelledby="tab-connect" hidden={tab !== "connect"}>
          {visited.connect && connectPanel}
        </div>
      </div>

      {toast && (
        <p role="alert" className="pop-in fixed inset-x-4 bottom-5 z-40 mx-auto max-w-sm rounded-2xl border border-white/15 bg-[#1c1815] px-4 py-3 text-center text-sm text-white shadow-2xl">{toast}</p>
      )}
    </main>
  );
}
