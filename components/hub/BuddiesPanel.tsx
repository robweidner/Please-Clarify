"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { isSafeWebhookUrl, slugifyBuddy } from "@/lib/core/schema";
import { stateOf, type Grill } from "@/lib/grills";
import FollowUpButton from "@/components/FollowUpButton";
import { CloseIcon, PlusIcon } from "@/components/icons";
import GrillExchange from "@/components/hub/GrillExchange";
import Segmented from "@/components/hub/Segmented";
import { buddyBadge, hubFetch, messageOf, type BuddiesState, type Buddy, type Sb } from "@/components/hub/api";
import { amberBtn, badge, badgeTone, errorBox, input, label, panel, pill, primaryBtn, sectionTitle } from "@/components/hub/ui";

type Channel = Buddy["channel_type"];

const CHANNELS: { id: Channel; label: string; help: string }[] = [
  { id: "account", label: "Account / Email", help: "They answer in their Grill Them Inbox. If they have not signed up yet, they get an email with the answer link." },
  { id: "webhook", label: "Bot Webhook", help: "Every grill is POSTed to their bot, for example a Grok Bot inbound routine, which shows it as tappable cards." },
  { id: "link", label: "Link", help: "A saved name only. You get a private answer link to paste wherever you already talk." },
];

const blank = { name: "", channel: "account" as Channel, email: "", url: "", secret: "" };

// Only the host is shown: a webhook path often carries its own secret.
function hostOf(url: string | null): string {
  if (!url) return "";
  try { return new URL(url).host; } catch { return ""; }
}

// Every grill exchanged with this buddy, oldest first: sent to them (by id or by name) and received from them.
function historyFor(buddy: Buddy, grills: Grill[], userId: string): Grill[] {
  return grills
    .filter((g) =>
      g.buddy_id === buddy.id
      || (g.asker_user_id === userId && slugifyBuddy(g.recipient ?? "") === buddy.slug)
      || (!!buddy.linked_user_id && g.asker_user_id === buddy.linked_user_id && g.recipient_user_id === userId))
    .sort((a, b) => (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0));
}

type Props = {
  clarify?: boolean;
  sb: Sb;
  state: BuddiesState;
  grills: Grill[];
  userId: string;
  busy: boolean;
  // Bumped by "+ Add buddy" in the builder: open the form and put the cursor in it.
  addSignal: number;
  onGrill: (buddy: Buddy) => void;
  onFollowUp: (grill: Grill) => void;
  onOpenInbox: () => void;
};

export default function BuddiesPanel({ clarify, sb, state, grills, userId, busy, addSignal, onGrill, onFollowUp, onOpenInbox }: Props) {
  const { buddies } = state;
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState(blank);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [openId, setOpenId] = useState("");
  const [confirmId, setConfirmId] = useState("");
  const [removing, setRemoving] = useState("");
  const nameInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!addSignal) return;
    setAdding(true);
    requestAnimationFrame(() => nameInput.current?.focus());
  }, [addSignal]);

  const contact = clarify ? "contact" : "buddy";
  const slug = slugifyBuddy(f.name);
  const existing = slug ? buddies.find((b) => b.slug === slug) : undefined;
  const showForm = adding || (state.state === "ready" && buddies.length === 0);
  const histories = useMemo(() => new Map(buddies.map((b) => [b.id, historyFor(b, grills, userId)])), [buddies, grills, userId]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setErr(""); setNote("");
    const display_name = f.name.trim();
    if (!slug) { setErr(`Give your ${contact} a name with at least one letter or number.`); return; }
    const body: Record<string, unknown> = { display_name, channel_type: f.channel };
    if (f.channel === "account") {
      const email = f.email.trim();
      if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) { setErr("Enter the email address they sign in with."); return; }
      body.email = email;
    }
    if (f.channel === "webhook") {
      const url = f.url.trim();
      if (!isSafeWebhookUrl(url)) { setErr("The webhook must be a public https:// address."); return; }
      body.webhook_url = url;
      if (f.secret.trim()) body.webhook_secret = f.secret.trim();
    }
    setSaving(true);
    try {
      const j = await hubFetch<{ buddy: Buddy }>(sb, "/api/buddies", { method: "POST", body });
      await state.reload();
      setF(blank); setAdding(false);
      setNote(`${j.buddy?.display_name ?? display_name} is saved${!clarify && j.buddy?.status === "invited" ? ". They get an email invite with your first grill." : "."}`);
      if (j.buddy?.id) setOpenId(j.buddy.id);
    } catch (x) {
      setErr(messageOf(x) + (f.channel === "webhook" ? " Webhook URLs must be public https:// addresses." : ""));
    }
    setSaving(false);
  }

  async function remove(b: Buddy) {
    if (removing) return;
    setRemoving(b.id); setErr(""); setNote("");
    try {
      await hubFetch(sb, `/api/buddies?id=${encodeURIComponent(b.id)}`, { method: "DELETE" });
      await state.reload();
      setNote(`${b.display_name} was removed. ${clarify ? "Your questions are still available in the workspace." : "Past grills stay in your Outbox."}`);
    } catch (x) {
      setErr(messageOf(x, `Could not remove that ${contact}.`));
    }
    setRemoving(""); setConfirmId("");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{clarify ? "Your contacts" : "Grilling Buddies"}</h1>
          <p className="mt-0.5 text-sm text-white/50">{clarify ? "People and bots who can receive your questions without a pasted link." : "People and bots you grill often. Connected buddies get your questions without a pasted link."}</p>
        </div>
        {!showForm && (
          <button type="button" onClick={() => { setAdding(true); requestAnimationFrame(() => nameInput.current?.focus()); }} className={amberBtn}>
            <PlusIcon className="h-3.5 w-3.5" />Add {contact}
          </button>
        )}
      </div>

      {note && <p className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-sm text-emerald-100" role="status">{note}</p>}
      {state.state === "error" && (
        <div className={`${errorBox} flex items-center justify-between gap-3`} role="alert">
          <span>{state.error}</span>
          <button type="button" onClick={() => void state.reload()} className={pill}>Retry</button>
        </div>
      )}

      {showForm && (
        <form onSubmit={save} className={`${panel} pop-in space-y-4`}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold">Add a {contact}</h2>
            {buddies.length > 0 && (
              <button type="button" onClick={() => { setAdding(false); setErr(""); }} aria-label={`Close the add ${contact} form`} className="grid h-8 w-8 place-items-center rounded-full text-white/50 transition hover:bg-white/10 hover:text-white"><CloseIcon /></button>
            )}
          </div>
          <label className="block">
            <span className={label}>Display name</span>
            <input ref={nameInput} className={input} placeholder={clarify ? "Priya Patel" : "My Wife, Sam, Priya's Grok Bot"} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={200} required disabled={saving} />
            <span className="mt-1.5 block px-1 text-xs text-white/40">
              {existing ? <>Saving updates your existing {contact} <span className="text-amber-200">@{existing.slug}</span>.</> : slug ? <>Handle: <span className="text-white/70">@{slug}</span></> : "The handle is made from the name."}
            </span>
          </label>

          <div>
            <span className={label}>Channel</span>
            <Segmented label="Channel type" size="md" value={f.channel} onChange={(channel) => { setErr(""); setF({ ...f, channel }); }} disabled={saving} options={CHANNELS.map(({ id, label: text }) => ({ id, label: clarify && id === "account" ? "Inbox" : text }))} />
            <p className="mt-2 px-1 text-xs text-white/45">{clarify && f.channel === "account" ? "A linked contact can answer in their inbox. You can also share the answer link." : clarify && f.channel === "webhook" ? "Send questions to this contact’s webhook." : CHANNELS.find((c) => c.id === f.channel)?.help}</p>
          </div>

          {f.channel === "account" && (
            <label className="block">
              <span className={label}>Email</span>
              <input className={input} type="email" inputMode="email" autoComplete="off" placeholder="sam@example.com" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} maxLength={254} required disabled={saving} />
            </label>
          )}
          {f.channel === "webhook" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className={label}>HTTPS webhook URL</span>
                <input className={input} type="url" inputMode="url" autoComplete="off" placeholder="https://bot.example.com/hooks/grill" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} maxLength={2048} required disabled={saving} />
              </label>
              <label className="block">
                <span className={label}>Bearer key <span className="normal-case tracking-normal text-white/35">(optional, write-only)</span></span>
                <input className={input} type="password" autoComplete="new-password" placeholder="Sent as Authorization: Bearer …" value={f.secret} onChange={(e) => setF({ ...f, secret: e.target.value })} maxLength={1024} disabled={saving} />
              </label>
              <p className="px-1 text-xs text-white/40 sm:col-span-2">The key is stored on the server and never shown again. Saving this {contact} again without a key removes the old one.</p>
            </div>
          )}

          {err && <p className={errorBox} role="alert">{err}</p>}
          <button disabled={saving} className={primaryBtn}>{saving ? "Saving…" : existing ? `Update ${contact}` : `Save ${contact}`}</button>
        </form>
      )}
      {!showForm && err && <p className={errorBox} role="alert">{err}</p>}

      {state.state === "loading" && buddies.length === 0 && <p className="px-1 text-sm text-white/40">Loading your {clarify ? "contacts" : "buddies"}…</p>}

      {buddies.length > 0 && (
        <>
          <h2 className={`${sectionTitle} px-1 pt-2`}>{clarify ? "Saved contacts" : <>Your buddies <span className="normal-case tracking-normal text-white/35">· tap one for the full thread</span></>}</h2>
          <ul className="space-y-3">
            {buddies.map((b) => {
              const info = buddyBadge(b);
              const open = openId === b.id;
              const history = histories.get(b.id) ?? [];
              const detail = b.channel_type === "webhook" ? [hostOf(b.webhook_url), b.has_webhook_secret ? "Bearer key set" : "No bearer key"].filter(Boolean).join(" · ") : b.email ?? "";
              return (
                <li key={b.id} className={`rounded-2xl border transition ${open ? "border-amber-300/30 bg-amber-300/[0.04]" : "border-white/10 bg-white/[0.03]"}`}>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2 p-4">
                    <button type="button" aria-expanded={open} onClick={() => setOpenId(open ? "" : b.id)} className="flex min-w-0 flex-1 basis-56 items-center gap-3 rounded-xl text-left">
                      <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 text-lg">{info.icon}</span>
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="truncate text-sm font-semibold text-white/90">{b.display_name}</span>
                          <span className="text-xs text-white/40">@{b.slug}</span>
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className={`${badge} ${badgeTone.plain}`}>{clarify && b.channel_type === "account" ? "Inbox" : info.channel}</span>
                          <span className={`${badge} ${badgeTone[info.tone]}`}>
                            {info.tone !== "plain" && <span className={`h-1.5 w-1.5 rounded-full ${info.tone === "ok" ? "bg-emerald-400" : "bg-amber-300"}`} />}
                            {info.status}
                          </span>
                          <span className="text-xs text-white/35">{[detail, history.length ? `${history.length} ${clarify ? "question" : "grill"}${history.length === 1 ? "" : "s"}` : clarify ? "No questions yet" : "No grills yet"].filter(Boolean).join(" · ")}</span>
                        </span>
                      </span>
                    </button>
                    <div className="flex shrink-0 items-center gap-2">
                      <button type="button" onClick={() => onGrill(b)} disabled={busy} className={amberBtn}>{clarify ? "Ask" : "Grill"} {b.display_name}</button>
                      {confirmId === b.id ? (
                        <>
                          <button type="button" onClick={() => void remove(b)} disabled={!!removing} className={`${pill} border-red-400/40 text-red-200 hover:bg-red-400/10`}>{removing === b.id ? "Deleting…" : "Yes, delete"}</button>
                          <button type="button" onClick={() => setConfirmId("")} disabled={!!removing} className={pill}>Cancel</button>
                        </>
                      ) : (
                        <button type="button" onClick={() => setConfirmId(b.id)} aria-label={`Delete ${b.display_name}`} className={`${pill} text-white/55 hover:border-red-400/40 hover:text-red-200`}>Delete</button>
                      )}
                    </div>
                  </div>

                  {open && (
                    <div className="border-t border-white/10 px-4 pb-4 pt-3">
                      <p className="mb-3 text-xs font-medium uppercase tracking-wider text-white/45">Conversation with {b.display_name}</p>
                      {history.length === 0 ? (
                        <p className="text-sm text-white/45">{clarify ? "Questions with this contact will appear here." : `Nothing yet. Send ${b.display_name} a first grill and the back-and-forth shows up here.`}</p>
                      ) : (
                        <ol className="ml-1 space-y-5 border-l border-white/10 pl-5">
                          {history.map((g) => {
                            const incoming = g.asker_user_id !== userId;
                            const gState = stateOf(g);
                            return (
                              <li key={g.id} className="relative">
                                <span aria-hidden className={`absolute -left-[25.5px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-[#12100f] ${gState === "answered" ? "bg-emerald-400" : gState === "pending" ? "pulse-amber bg-amber-300" : "bg-white/30"}`} />
                                <GrillExchange grill={g} incoming={incoming} step={incoming ? "They asked" : "You asked"}>
                                  {!incoming && gState === "answered" && <div className="mt-3"><FollowUpButton onClick={() => onFollowUp(g)} disabled={busy} /></div>}
                                  {incoming && gState === "pending" && <div className="mt-3"><button type="button" onClick={onOpenInbox} className={amberBtn}>Answer in Inbox</button></div>}
                                </GrillExchange>
                              </li>
                            );
                          })}
                        </ol>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
