"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { GrillSubmission } from "@/components/SteppedGrill";
import { hasCredentials, readReply, type Info, type Read } from "@/lib/answer-link";
import { plainType, type ClipRef } from "@/lib/clarify/recording";

export type { Info };

// Why an answer did not send. Each brand turns this into its own words.
export type SendError = "" | "server" | "invalid" | "rejected" | "network";

export type AnswerLink = {
  // The valid reply for this link. Null while the link loads, when the read failed and when it is unavailable.
  info: Info | null;
  // The read did not work. `load` tries it again.
  loadErr: boolean;
  // The link cannot be opened: no token, a wrong token or no record. The page does not say which.
  unavailable: boolean;
  load: () => void;
  state: "idle" | "sending" | "done";
  sent: string;
  error: SendError;
  submit: (submission: GrillSubmission & { recordings?: ClipRef[] }) => Promise<boolean>;
  // Uploads one voice or screen clip for this link and returns its path. Absent where a page cannot record.
  uploadClip?: (blob: Blob) => Promise<string | null>;
};

// Loads one answer link and sends its answer. Every look of the answer page shares this, so they behave the same.
export function useAnswerLink(id: string, t: string): AnswerLink {
  // Null means that the read is in progress. A link with no token is unavailable from the first paint.
  const [read, setRead] = useState<Read | null>(() => (hasCredentials(id, t) ? null : { kind: "unavailable" }));
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [sent, setSent] = useState("");
  const [error, setError] = useState<SendError>("");
  // The number of the latest read. A reply to an older read, or to a link the page has left, is dropped.
  const turn = useRef(0);

  const load = useCallback(async () => {
    const mine = ++turn.current;
    if (!hasCredentials(id, t)) { setRead({ kind: "unavailable" }); return; }
    setRead(null);
    let next: Read;
    try {
      const r = await fetch(`/api/status?id=${encodeURIComponent(id)}&t=${encodeURIComponent(t)}`, { cache: "no-store" });
      next = readReply(r.status, await r.json().catch(() => null));
    } catch {
      next = { kind: "failed" };
    }
    if (mine === turn.current) setRead(next);
  }, [id, t]);

  useEffect(() => {
    load();
    return () => { turn.current++; };
  }, [load]);

  const info = read?.kind === "ready" ? read.info : null;
  const settle = (status: "answered" | "expired") =>
    setRead((now) => (now?.kind === "ready" ? { kind: "ready", info: { ...now.info, status } } : now));

  async function uploadClip(blob: Blob): Promise<string | null> {
    const mime = plainType(blob.type);
    if (!mime) return null;
    try {
      const r = await fetch("/api/recording", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` },
        body: JSON.stringify({ request_id: id, mime, bytes: blob.size }),
      });
      if (!r.ok) return null;
      const { path, upload_url } = await r.json();
      if (typeof path !== "string" || typeof upload_url !== "string") return null;
      // The signed URL is the only credential the upload needs.
      const put = await fetch(upload_url, { method: "PUT", headers: { "Content-Type": mime, "x-upsert": "false" }, body: blob });
      return put.ok ? path : null;
    } catch {
      return null;
    }
  }

  async function submit({ answers, summary, name, recordings }: GrillSubmission & { recordings?: ClipRef[] }): Promise<boolean> {
    if (!summary || state === "sending") return false;
    // Only a grill that came with questions[] gets the structured answers map back.
    const structured = Array.isArray(info?.questions) && info.questions.length > 0;
    setState("sending"); setError("");
    try {
      const r = await fetch("/api/answer", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` },
        body: JSON.stringify({ request_id: id, ...(structured ? { answers } : {}), answer: summary, answered_by: name || "Answered via link", ...(recordings?.length ? { recordings } : {}) }),
      });
      if (r.ok) { setSent(summary); setState("done"); return true; }
      const j = await r.json().catch(() => ({}));
      // The link keeps the brand it was opened with: only its state changes.
      if (j.error === "already_answered") { settle("answered"); setState("idle"); return false; }
      if (j.error === "expired") { settle("expired"); setState("idle"); return false; }
      setError(r.status >= 500 ? "server" : [401, 403, 404].includes(r.status) ? "invalid" : "rejected");
    } catch {
      setError("network");
    }
    setState("idle");
    return false;
  }

  return { info, loadErr: read?.kind === "failed", unavailable: read?.kind === "unavailable", load, state, sent, error, submit, uploadClip };
}
