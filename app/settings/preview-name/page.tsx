"use client";

import { useEffect, useState } from "react";
import { hubFetch, messageOf } from "@/components/hub/api";
import { isPreviewFirstName } from "@/lib/clarify/preview-name";
import { supabaseBrowser } from "@/lib/supabase";

const path = "/api/preview-name";
type Setting = { first_name: string | null };

export default function PreviewNameSettings() {
  const [name, setName] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    const sb = supabaseBrowser();
    let owner: string | null | undefined;
    const { data: { subscription } } = sb.auth.onAuthStateChange((_, session) => {
      const next = session?.user.id ?? null;
      if (owner !== undefined && next !== owner) window.location.reload();
      owner = next;
    });
    hubFetch<Setting>(sb, path).then(data => {
      if (active) { setSaved(data.first_name); setReady(true); }
    }).catch(error => { if (active) setMessage(messageOf(error)); });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);
  async function save(clear: boolean) {
    setBusy(true);
    try {
      const data = await hubFetch<Setting>(supabaseBrowser(), path, clear
        ? { method: "DELETE" }
        : { method: "PUT", body: { first_name: name, confirmed: true } });
      setSaved(data.first_name);
      setName("");
      setMessage(clear ? "Name cleared." : "Name confirmed.");
    } catch (error) { setMessage(messageOf(error)); }
    finally { setBusy(false); }
  }
  return <main className="mx-auto max-w-lg space-y-4 p-6">
    <h1>Link preview name</h1>
    <p>Each question needs your permission to publish this first name. Anyone with its link ID can read it. Changing or clearing it affects future questions only. Existing links and cached previews keep their names.</p>
    {ready && <fieldset disabled={busy} className="space-y-3">
      <p>Confirmed first name: {saved ?? "None"}</p>
      <label>Your first name (2 to 20 letters, with optional hyphens or apostrophes)
        <input className="block border p-2" value={name} maxLength={20} onChange={e => setName(e.target.value)} />
      </label>
      <button disabled={!isPreviewFirstName(name)} onClick={() => save(false)}>Confirm {name || "first name"} for use on public previews</button>
      {saved && <button className="block underline" onClick={() => save(true)}>Clear confirmed name</button>}
    </fieldset>}
    <p role="status">{message}</p>
    <a href="/app">Open account</a>
  </main>;
}
