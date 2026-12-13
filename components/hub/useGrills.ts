"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { GRILL_COLUMNS, stateOf, type Grill } from "@/lib/grills";
import { alertState, notifyAnswered, playChime } from "@/lib/notify";
import { readReplyHistory, REPLY_HISTORY_FALLBACK, REPLY_HISTORY_MIN_INTERVAL, workspaceRow } from "@/components/hub/workspace-reads";
import type { Sb } from "@/components/hub/api";

const FAST_POLL = 2000; // while a grill I sent is waiting for an answer
const IDLE_POLL = 15000; // nothing pending: just keep the lists fresh
const PAGE = 100; // newest rows, sent and received together

function notifyIncoming(g: Grill, clarify: boolean): void {
  try {
    if (alertState() !== "granted") return;
    const n = new Notification(clarify ? "New question for you" : "New grill for you", { body: `${g.asker || "Someone"} asks: ${g.question}`, tag: `in-${g.id}` });
    n.onclick = () => { window.focus(); n.close(); };
  } catch { /* Some mobile browsers only allow notifications from a service worker. The Inbox pill still shows. */ }
}

// Every grill the signed-in user can see: the ones they sent (Outbox) and the ones sent to them (Inbox).
// One list, kept fresh by Supabase Realtime plus a poll loop, with the "answered" moment detected here.
export function useGrills(sb: Sb, userId: string, onIncoming: (fresh: Grill[]) => void, clarify = false, loadReplies?: () => Promise<void>) {
  const brand = clarify ? "please-clarify" : "grill-them";
  const [live, setLive] = useState(false);
  const [grills, setGrills] = useState<Grill[]>([]);
  const [loadErr, setLoadErr] = useState("");
  // true once the first load has succeeded, so empty states can tell "none" from "not loaded yet".
  const [ready, setReady] = useState(false);
  const [flips, setFlips] = useState<Grill[]>([]);
  const [unseen, setUnseen] = useState(0);

  // Last known status per grill. null until the first successful load, so old rows don't trigger alerts.
  const seen = useRef<Map<string, string> | null>(null);
  const ticket = useRef(0);
  const pending = useRef(true);
  // Restarts the poll loop now (set by the loop itself).
  const kick = useRef<(immediate?: boolean) => void>(() => {});
  const baseTitle = useRef("Grill Them");
  const incoming = useRef(onIncoming);
  useEffect(() => { incoming.current = onIncoming; });

  const load = useCallback(async () => {
    const mine = ++ticket.current;
    let rows: Grill[];
    try {
      // RLS already limits rows to these two cases. The explicit filter keeps the query on its indexes.
      const query = () => {
        const owned = sb.from("grills")
          .select(`${GRILL_COLUMNS},brand_variant`)
          .or(`asker_user_id.eq.${userId},recipient_user_id.eq.${userId}`);
        return owned.eq("brand_variant", brand)
          .order("created_at", { ascending: false }).order("id", { ascending: false });
      };
      const { data, error } = await query().limit(PAGE);
      if (mine !== ticket.current) return; // a newer request owns the list now
      if (error || !data) { setLoadErr(error?.message || "Could not load your grills."); return; }
      rows = data as unknown as Grill[];
      // Keep the recent history, plus every grill in the 24-hour answering window.
      // A burst of outbound traffic must not hide a still-answerable Inbox row.
      const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      let page = rows;
      while (page.length === PAGE) {
        const last = page[page.length - 1];
        if (Date.parse(last.created_at) < Date.parse(cutoff)) break;
        const more = await query().gte("created_at", cutoff)
          .or(`created_at.lt.${last.created_at},and(created_at.eq.${last.created_at},id.lt.${last.id})`)
          .limit(PAGE);
        if (mine !== ticket.current) return;
        if (more.error || !more.data) throw new Error("Could not load the rest of the answering window.");
        page = more.data as unknown as Grill[];
        rows = rows.concat(page);
      }
    } catch {
      if (mine === ticket.current) setLoadErr("Could not reach the server.");
      return;
    }
    rows = rows.filter((g) => workspaceRow(g, userId, brand));
    setLoadErr("");
    setReady(true);
    const prev = seen.current;
    const answered = prev ? rows.filter((g) => g.asker_user_id === userId && g.status === "answered" && prev.get(g.id) === "pending") : [];
    const arrived = prev ? rows.filter((g) => g.recipient_user_id === userId && g.asker_user_id !== userId && !prev.has(g.id) && stateOf(g) === "pending") : [];
    seen.current = new Map(rows.map((g) => [g.id, g.status]));
    pending.current = rows.some((g) => g.asker_user_id === userId && stateOf(g) === "pending");
    setGrills(rows);

    if (arrived.length) {
      playChime();
      for (const g of arrived) notifyIncoming(g, clarify);
      incoming.current(arrived);
    }
    if (!answered.length) return;
    // pending -> answered: banner, tab title, chime, and a system notification when allowed.
    setFlips((old) => [...answered, ...old.filter((x) => !answered.some((g) => g.id === x.id))]);
    setUnseen((n) => n + answered.length);
    playChime();
    for (const g of answered) notifyAnswered(`${g.recipient || (clarify ? "Someone" : "Your friend")} answered “${g.question}”: ${g.answer ?? ""}`, g.id, clarify);
    return true;
  }, [sb, userId, clarify, brand]);

  // Supabase Realtime: any change to a grill I sent or a grill sent to me restarts the poll at once.
  useEffect(() => {
    let ch: ReturnType<typeof sb.channel> | null = null;
    let cancelled = false;
    const wake = (event: { new: object; old: object }) => {
      const row = { ...event.old, ...event.new } as Partial<Grill>;
      if (!row.brand_variant || row.brand_variant === brand) kick.current();
    };
    sb.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      if (data.session) sb.realtime.setAuth(data.session.access_token);
      ch = sb
        .channel(`grills-${userId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "grills", filter: `asker_user_id=eq.${userId}` }, wake)
        .on("postgres_changes", { event: "*", schema: "public", table: "grills", filter: `recipient_user_id=eq.${userId}` }, wake)
        .subscribe((st) => setLive(st === "SUBSCRIBED"));
    });
    return () => { cancelled = true; if (ch) sb.removeChannel(ch); };
  }, [userId, sb, brand]);

  // One request at a time: the next poll is scheduled only after the current one settles.
  useEffect(() => {
    let stopped = false;
    let running = false;
    let lastHistoryRead = -Infinity;
    let historyDirty = false;
    let immediateHistory = false;
    let again = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async (force = false, immediate = false) => {
      if (stopped) return;
      if (loadReplies && force) historyDirty = true;
      immediateHistory ||= immediate;
      if (running) { again ||= force; return; }
      running = true;
      clearTimeout(timer);
      const started = Date.now();
      const visible = () => document.visibilityState === "visible";
      const historyDue = loadReplies && visible() && (immediateHistory || readReplyHistory(true, historyDirty, lastHistoryRead, started));
      if (historyDue) {
        lastHistoryRead = started;
        historyDirty = false;
        immediateHistory = false;
      }
      const [noticedAnswer] = await Promise.all([load(), historyDue ? loadReplies() : undefined]);
      // The parallel history read may have taken its snapshot before this answer.
      if (noticedAnswer && loadReplies) historyDirty = true;
      running = false;
      if (stopped) return;
      if (again) { again = false; void tick(); return; }
      const every = pending.current ? FAST_POLL : IDLE_POLL;
      const nextPoll = Math.max(250, every - (Date.now() - started));
      const historyInterval = historyDirty ? REPLY_HISTORY_MIN_INTERVAL : REPLY_HISTORY_FALLBACK;
      const nextHistory = loadReplies && visible() ? Math.max(0, lastHistoryRead + historyInterval - Date.now()) : Infinity;
      timer = setTimeout(tick, Math.min(nextPoll, nextHistory));
    };
    // A forced tick never gets dropped: if a request is in flight, one more runs right after it.
    kick.current = (immediate) => void tick(true, immediate);
    // Background tabs get their timers slowed down, so catch up the moment the tab is back.
    const wake = () => { if (document.visibilityState === "visible") void tick(); };
    void tick();
    window.addEventListener("focus", wake);
    const resume = () => { if (document.visibilityState === "visible") void tick(!!loadReplies, !!loadReplies); };
    document.addEventListener("visibilitychange", resume);
    return () => {
      stopped = true;
      ticket.current++;
      kick.current = () => {};
      clearTimeout(timer);
      window.removeEventListener("focus", wake);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [load, loadReplies]);

  // "(1) Answered! — Grill Them" in the tab until the banner is dismissed or the window is looked at again.
  useEffect(() => {
    if (document.title) baseTitle.current = document.title;
    const base = baseTitle.current;
    return () => { document.title = base; };
  }, []);
  useEffect(() => {
    document.title = unseen > 0 ? `(${unseen}) Answered! — ${clarify ? "Please Clarify" : "Grill Them"}` : baseTitle.current;
  }, [unseen, clarify]);
  useEffect(() => {
    const looked = () => { if (document.visibilityState === "visible") setUnseen(0); };
    window.addEventListener("focus", looked);
    document.addEventListener("visibilitychange", looked);
    return () => { window.removeEventListener("focus", looked); document.removeEventListener("visibilitychange", looked); };
  }, []);

  // Show a grill the moment it is created, and remember it as pending so a fast answer still counts as a flip.
  const track = useCallback((row: Grill) => {
    seen.current?.set(row.id, row.status);
    pending.current ||= row.status === "pending";
    ticket.current++; // a poll already in flight predates this grill: ignore its snapshot
    setGrills((gs) => [row, ...gs.filter((g) => g.id !== row.id)]);
    kick.current(); // switch to the 2-second cadence right now
  }, []);

  // Apply a change this browser just made (answering an Inbox grill) without waiting for the next poll.
  const patch = useCallback((id: string, next: Partial<Grill>) => {
    if (next.status) seen.current?.set(id, next.status);
    ticket.current++;
    setGrills((gs) => gs.map((g) => (g.id === id ? { ...g, ...next } : g)));
    kick.current();
  }, []);

  const dismiss = useCallback((id: string) => {
    setFlips((x) => x.filter((y) => y.id !== id));
    setUnseen((n) => Math.max(0, n - 1));
  }, []);
  const dismissAll = useCallback(() => { setFlips([]); setUnseen(0); }, []);
  const refresh = useCallback(() => kick.current(true), []);

  return { grills, live, loadErr, ready, flips, track, patch, dismiss, dismissAll, refresh };
}
