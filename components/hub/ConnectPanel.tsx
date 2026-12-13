"use client";
import { useCallback, useEffect, useState } from "react";
import { timeLabel } from "@/lib/grills";
import { CheckIcon, CopyIcon } from "@/components/icons";
import Segmented from "@/components/hub/Segmented";
import { hubFetch, messageOf, type ApiKey, type Prefs, type Sb } from "@/components/hub/api";
import { amberBtn, errorBox, input, label, panel, pill, primaryBtn } from "@/components/hub/ui";

const MCP_URL = "https://grillthem.app/api/mcp";
const KEY_PLACEHOLDER = "<YOUR_KEY>";

type Agent = "claude" | "grok" | "codex";
type Snippet = { title: string; note?: string; code: string };

// Setup snippets keep credentials out of copied examples.
function snippetsFor(agent: Agent, key: string): { intro: string; steps: Snippet[]; skill: string } {
  if (agent === "claude")
    return {
      intro: "Adds Grill Them as an MCP server, signed in as you. Your agent's grills then show up in this Outbox and can use your buddies.",
      skill: "skills/grill-them-claude/SKILL.md",
      steps: [{ title: "Run once in your terminal", code: `claude mcp add --transport http grill-them ${MCP_URL} --header "x-grill-key: ${key}"` }],
    };
  if (agent === "grok")
    return {
      intro: "Two halves. Outbound: your Grok Bot asks people through the MCP server. Inbound: a webhook routine shows grills sent to you as tappable cards.",
      skill: "skills/grill-them-grok/SKILL.md",
      steps: [
        { title: "1. Outbound: add the MCP server to your Grok Bot", code: `MCP server URL:  ${MCP_URL}\nHeader:          x-grill-key: ${key}` },
        {
          title: "2. Inbound: create a webhook routine",
          note: "Paste the card-enforced \"Inbound routine: quick question cards\" template from the skill file into a new inbound webhook routine. It shows every choice as a button, adds \"Other (type your own)\", and posts the answer back.",
          code: "Trigger:   Inbound webhook (JSON with request_id, answer_token, answer_url)\nTemplate:  skills/grill-them-grok/SKILL.md  →  \"Inbound routine: quick question cards\"\nAnswer to: POST https://grillthem.app/api/answer  (Authorization: Bearer <answer_token>)",
        },
        {
          title: "3. Connect the routine as a buddy",
          note: "Whoever grills that bot's human adds it in the Buddies tab: channel Bot Webhook, the routine's HTTPS webhook URL, and the routine's bearer key if it has one.",
          code: "Buddies  →  Add buddy  →  Bot Webhook\nHTTPS webhook URL:  <the routine's webhook URL>\nBearer key:         <the routine's key, optional>",
        },
      ],
    };
  return {
    intro: "Any client that speaks Streamable HTTP MCP works the same way: the URL plus one x-grill-key header.",
    skill: "skills/grill-them-codex/SKILL.md",
    steps: [
      { title: "Codex: ~/.codex/config.toml", code: `[mcp_servers.grill-them]\nurl = "${MCP_URL}"\nhttp_headers = { "x-grill-key" = "${key}" }` },
      { title: "Cursor: .cursor/mcp.json", code: `{\n  "mcpServers": {\n    "grill-them": {\n      "url": "${MCP_URL}",\n      "headers": { "x-grill-key": "${key}" }\n    }\n  }\n}` },
    ],
  };
}

function CopyButton({ id, text, copied, onCopy, children = "Copy" }: { id: string; text: string; copied: string; onCopy: (key: string, text: string) => void; children?: React.ReactNode }) {
  const done = copied === id;
  return (
    <button type="button" onClick={() => onCopy(id, text)} className={`${pill} ${done ? "border-emerald-400/40 text-emerald-200" : "text-white/75"}`}>
      {done ? <><CheckIcon className="h-3 w-3" />Copied</> : <><CopyIcon className="h-3 w-3" />{children}</>}
    </button>
  );
}

function Toggle({ checked, onChange, disabled, title, hint }: { checked: boolean; onChange: (next: boolean) => void; disabled: boolean; title: string; hint: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 transition hover:bg-white/[0.05]">
      <span className="min-w-0">
        <span className="block text-sm font-medium text-white/90">{title}</span>
        <span className="mt-0.5 block text-xs text-white/45">{hint}</span>
      </span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span aria-hidden className="relative h-6 w-11 shrink-0 rounded-full bg-white/15 transition peer-checked:bg-emerald-500 peer-focus-visible:ring-2 peer-focus-visible:ring-amber-300 peer-disabled:opacity-50 after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-5" />
    </label>
  );
}

type Props = { clarify?: boolean; sb: Sb; userEmail: string; copied: string; onCopy: (key: string, text: string) => void };

export default function ConnectPanel({ clarify, sb, userEmail, copied, onCopy }: Props) {
  // API keys
  const [keys, setKeys] = useState<ApiKey[] | null>(null);
  const [keysErr, setKeysErr] = useState("");
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  // The raw key, shown once. It lives only in this component's memory until dismissed.
  const [fresh, setFresh] = useState<{ key: string; name: string } | null>(null);
  const [confirmId, setConfirmId] = useState("");
  const [revoking, setRevoking] = useState("");
  // Snippets
  const [agent, setAgent] = useState<Agent>("claude");
  // Email prefs
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [saved, setSaved] = useState<Prefs | null>(null);
  const [prefsErr, setPrefsErr] = useState("");
  const [prefsNote, setPrefsNote] = useState("");
  const [saving, setSaving] = useState(false);

  const loadKeys = useCallback(async () => {
    try {
      const j = await hubFetch<{ keys: ApiKey[] }>(sb, "/api/keys");
      setKeys(Array.isArray(j.keys) ? j.keys : []); setKeysErr("");
    } catch (x) { setKeysErr(messageOf(x, "Could not load your keys.")); }
  }, [sb]);

  const loadPrefs = useCallback(async () => {
    try {
      const j = await hubFetch<{ prefs: Partial<Prefs> }>(sb, "/api/prefs");
      const next: Prefs = { email_on_answer: j.prefs?.email_on_answer !== false, email_on_incoming: j.prefs?.email_on_incoming !== false, notify_email: j.prefs?.notify_email ?? null };
      setPrefs(next); setSaved(next); setPrefsErr("");
    } catch (x) { setPrefsErr(messageOf(x, "Could not load your email settings.")); }
  }, [sb]);

  useEffect(() => { void loadKeys(); void loadPrefs(); }, [loadKeys, loadPrefs]);

  async function createKey(e: React.FormEvent) {
    e.preventDefault();
    const keyName = name.trim();
    if (creating) return;
    if (!keyName) { setKeysErr("Name the key after the agent that will use it."); return; }
    setCreating(true); setKeysErr("");
    try {
      // The route returns the record's fields next to `key`. An older shape nested them under `record`.
      const j = await hubFetch<{ key?: string; record?: Partial<ApiKey> } & Partial<ApiKey>>(sb, "/api/keys", { method: "POST", body: { name: keyName } });
      if (typeof j.key !== "string" || !j.key) throw new Error("The server did not return a key. Try again.");
      setFresh({ key: j.key, name: j.record?.name ?? j.name ?? keyName });
      setName("");
      await loadKeys();
    } catch (x) { setKeysErr(messageOf(x, "Could not create the key.")); }
    setCreating(false);
  }

  async function revoke(k: ApiKey) {
    if (revoking) return;
    setRevoking(k.id); setKeysErr("");
    try {
      await hubFetch(sb, `/api/keys?id=${encodeURIComponent(k.id)}`, { method: "DELETE" });
      if (fresh && fresh.key.startsWith(k.key_prefix)) setFresh(null);
      await loadKeys();
    } catch (x) { setKeysErr(messageOf(x, "Could not revoke that key.")); }
    setRevoking(""); setConfirmId("");
  }

  async function savePrefs(e: React.FormEvent) {
    e.preventDefault();
    if (!prefs || saving) return;
    const email = (prefs.notify_email ?? "").trim();
    if (email && !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) { setPrefsErr("That notification email does not look right."); return; }
    setSaving(true); setPrefsErr(""); setPrefsNote("");
    try {
      const j = await hubFetch<{ prefs: Prefs }>(sb, "/api/prefs", {
        method: "PATCH",
        body: { email_on_answer: prefs.email_on_answer, email_on_incoming: prefs.email_on_incoming, notify_email: email },
      });
      const next: Prefs = { email_on_answer: j.prefs.email_on_answer !== false, email_on_incoming: j.prefs.email_on_incoming !== false, notify_email: j.prefs.notify_email ?? null };
      setPrefs(next); setSaved(next); setPrefsNote("Saved.");
    } catch (x) { setPrefsErr(messageOf(x, "Could not save your email settings.")); }
    setSaving(false);
  }

  const Technical = clarify ? "details" : "div";
  const setup = snippetsFor(agent, KEY_PLACEHOLDER);
  const prefsDirty = !!prefs && !!saved
    && (prefs.email_on_answer !== saved.email_on_answer || prefs.email_on_incoming !== saved.email_on_incoming || (prefs.notify_email ?? "").trim() !== (saved.notify_email ?? ""));

  return (
    <div className="space-y-5">
      {!clarify && <div>
        <h1 className="text-xl font-semibold">Connect &amp; alerts</h1>
        <p className="mt-0.5 text-sm text-white/50">Give your agents a key, paste one snippet, and choose which emails you get.</p>
      </div>}

      <section aria-labelledby="keys-title" className={panel}>
        <h2 id="keys-title" className="text-base font-semibold">Personal API keys</h2>
        <p className="mt-1 text-sm text-white/50">{clarify ? "A key lets an agent ask questions on your behalf." : "A key lets an agent grill people as you. Its grills land in your Outbox and can reach your buddies."}</p>

        <form onSubmit={createKey} className="mt-4 flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 basis-56">
            <span className={label}>Key name</span>
            <input className={input} placeholder="Grok Bot, Claude Code, Codex…" value={name} onChange={(e) => { setName(e.target.value); if (keysErr) setKeysErr(""); }} maxLength={120} disabled={creating} />
          </label>
          <button disabled={creating} className={primaryBtn}>{creating ? "Creating…" : "Create key"}</button>
        </form>

        {fresh && (
          <div className="pop-in mt-4 rounded-2xl border border-amber-300/50 bg-amber-300/10 p-4" role="alert">
            <p className="text-sm font-semibold text-amber-100">Copy “{fresh.name}” now. This is the only time it is shown.</p>
            <p className="mt-1 text-xs text-amber-100/70">We store only a hash, so nobody can look it up later. If you lose it, revoke it and create a new one.</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 basis-64 select-all break-all rounded-xl border border-amber-300/30 bg-black/40 px-3 py-2.5 font-mono text-xs text-amber-50">{fresh.key}</code>
              <CopyButton id="key:fresh" text={fresh.key} copied={copied} onCopy={onCopy}>Copy key</CopyButton>
              <button type="button" onClick={() => setFresh(null)} className={pill}>I saved it</button>
            </div>
          </div>
        )}

        {keysErr && (
          <div className={`${errorBox} mt-4 flex items-center justify-between gap-3`} role="alert">
            <span>{keysErr}</span>
            {keys === null && <button type="button" onClick={() => void loadKeys()} className={pill}>Retry</button>}
          </div>
        )}

        <div className="mt-4">
          {keys === null && !keysErr && <p className="text-sm text-white/40">Loading your keys…</p>}
          {keys?.length === 0 && <p className="text-sm text-white/40">No active keys. Create one for each agent, so you can revoke them one at a time.</p>}
          {!!keys?.length && (
            <ul className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-white/[0.03]">
              {keys.map((k) => (
                <li key={k.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-white/90">{k.name}</p>
                    <p className="mt-0.5 text-xs text-white/40">
                      <code className="font-mono text-white/60">{k.key_prefix}…</code>
                      {" · "}{k.last_used_at ? `Last used ${timeLabel(k.last_used_at)}` : "Never used"}
                      {" · "}Created {timeLabel(k.created_at)}
                    </p>
                  </div>
                  {confirmId === k.id ? (
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => void revoke(k)} disabled={!!revoking} className={`${pill} border-red-400/40 text-red-200 hover:bg-red-400/10`}>{revoking === k.id ? "Revoking…" : "Yes, revoke"}</button>
                      <button type="button" onClick={() => setConfirmId("")} disabled={!!revoking} className={pill}>Cancel</button>
                    </div>
                  ) : (
                    <button type="button" onClick={() => setConfirmId(k.id)} aria-label={`Revoke ${k.name}`} className={`${pill} text-white/55 hover:border-red-400/40 hover:text-red-200`}>Revoke</button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section aria-labelledby="setup-title" className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="setup-title" className="text-base font-semibold">{clarify ? "Agent setup" : "1-click agent setup"}</h2>
          <Segmented
            label="Agent"
            value={agent}
            onChange={setAgent}
            options={[{ id: "claude", label: "Claude Code" }, { id: "grok", label: "Grok Bot" }, { id: "codex", label: "Codex / Cursor" }]}
          />
        </div>
        <p className="mt-2 text-sm text-white/50">{clarify ? "The shared MCP service supports agent setup. Questions sent through it do not appear in Please Clarify." : setup.intro}</p>
        <Technical className={clarify ? "mt-3" : "contents"}>
          {clarify && <summary>Technical setup details</summary>}
        <div className="mt-4 space-y-4">
          {setup.steps.map((s, i) => (
            <div key={s.title}>
              <div className="mb-1.5 flex items-center justify-between gap-3">
                <p className="text-xs font-medium uppercase tracking-wider text-white/50">{s.title}</p>
                <CopyButton id={`snip:${agent}:${i}`} text={s.code} copied={copied} onCopy={onCopy} />
              </div>
              <pre className="overflow-x-auto rounded-2xl border border-white/10 bg-black/40 p-3.5 font-mono text-xs leading-relaxed text-white/85"><code>{s.code}</code></pre>
              {s.note && <p className="mt-1.5 px-1 text-xs text-white/45">{clarify ? "Use the specified template and webhook settings." : s.note}</p>}
            </div>
          ))}
        </div>
        <p className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs text-white/55">
          Replace <code className="font-mono text-amber-200">{KEY_PLACEHOLDER}</code> with your key. Then teach the agent how to ask well with the skill at <code className="font-mono text-white/80">{setup.skill}</code> {clarify ? "in the project repository." : "in the Grill Them repo."}
        </p>
        </Technical>
      </section>

      <section aria-labelledby="email-title" className={panel}>
        <h2 id="email-title" className="text-base font-semibold">{clarify ? "Email preferences" : "Email notifications"}</h2>
        <p className="mt-1 text-sm text-white/50">{clarify ? "Email delivery is not active. You can save your preferences here." : "Browser alerts only work while this tab is open. Email reaches you anywhere."}</p>
        {prefs === null ? (
          prefsErr
            ? <div className={`${errorBox} mt-4 flex items-center justify-between gap-3`} role="alert"><span>{prefsErr}</span><button type="button" onClick={() => void loadPrefs()} className={pill}>Retry</button></div>
            : <p className="mt-4 text-sm text-white/40">Loading your email settings…</p>
        ) : (
          <form onSubmit={savePrefs} className="mt-4 space-y-3">
            <Toggle checked={prefs.email_on_answer} disabled={saving} onChange={(v) => { setPrefsNote(""); setPrefs({ ...prefs, email_on_answer: v }); }} title={clarify ? "Replies to my questions" : "Email me when someone answers my grill"} hint={clarify ? "Preference for replies to your questions." : "One email per answer, with the answer inside."} />
            <Toggle checked={prefs.email_on_incoming} disabled={saving} onChange={(v) => { setPrefsNote(""); setPrefs({ ...prefs, email_on_incoming: v }); }} title={clarify ? "Questions sent to me" : "Email me when someone grills me"} hint={clarify ? "Preference for questions sent to you." : "One email per incoming grill, with a link to answer."} />
            <label className="block pt-1">
              <span className={label}>{clarify ? "Notification address" : "Send them to"} <span className="normal-case tracking-normal text-white/35">(optional)</span></span>
              <input className={input} type="email" inputMode="email" autoComplete="email" placeholder={userEmail || "you@example.com"} value={prefs.notify_email ?? ""} onChange={(e) => { setPrefsNote(""); setPrefs({ ...prefs, notify_email: e.target.value }); }} maxLength={254} disabled={saving} />
              <span className="mt-1.5 block px-1 text-xs text-white/40">Leave empty to use your sign-in email{userEmail ? ` (${userEmail})` : ""}.</span>
            </label>
            {prefsErr && <p className={errorBox} role="alert">{prefsErr}</p>}
            <div className="flex items-center gap-3">
              <button disabled={saving || !prefsDirty} className={amberBtn}>{saving ? "Saving…" : "Save"}</button>
              <span className="text-xs text-emerald-300" role="status">{prefsNote}</span>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
