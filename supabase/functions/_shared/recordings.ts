// Voice and screen clips that a recipient records with an answer. The clips live in the private
// answer-recordings bucket, in a folder named after the clarification. grills.recordings lists them.
// The bucket and its read policy are in supabase/migrations/20261218140000_answer_recordings.sql.

import { serviceKey } from "./service-key.ts";

export const BUCKET = "answer-recordings";
// At most this many clips for one clarification, sent or not: one for each question and a few retakes.
export const MAX_CLIPS = 12;
export const MAX_BYTES = 250 * 1024 * 1024;
export const MAX_SECONDS = 600;
// An answered clarification keeps its clips this long. An expired one loses them at the next sweep.
export const KEEP_DAYS = 30;
// How long a link to a clip works for the asker.
export const LINK_SECONDS = 3600;

const EXT: Record<string, string> = {
  "audio/webm": "webm",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "video/webm": "webm",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
};
// "video/webm;codecs=vp9,opus" -> "video/webm". Null for a type the bucket does not take.
export function plainType(mime: unknown): string | null {
  if (typeof mime !== "string") return null;
  const base = mime.split(";")[0].trim().toLowerCase();
  return base in EXT ? base : null;
}
export const extension = (mime: string) => EXT[mime];

export type Kind = "voice" | "screen" | "upload";
export type Clip = {
  path: string;
  mime: string;
  bytes: number;
  issued_at: string;
  sent: boolean;
  // Set when the clip went out with the answer: the question it answers, or "all" for a walkthrough.
  question?: string;
  kind?: Kind;
  duration_ms?: number;
};

export function clipsOf(value: unknown): Clip[] {
  return Array.isArray(value) ? value.filter((c) => c && typeof c.path === "string") : [];
}

// The clips that the answer page names in its answer, checked against the clips issued for this clarification.
// Throws on anything it cannot use. Clips the answer does not name come back in `unsent`.
export function settleClips(issued: Clip[], questionIds: string[], input: unknown) {
  if (input === undefined || input === null) return { sent: [] as Clip[], unsent: issued };
  if (!Array.isArray(input) || input.length > MAX_CLIPS) throw Error("invalid_recordings");
  const byPath = new Map(issued.map((c) => [c.path, c]));
  const sent: Clip[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw Error("invalid_recordings");
    const { path, question, kind, duration_ms } = raw as Record<string, unknown>;
    const clip = typeof path === "string" ? byPath.get(path) : undefined;
    if (!clip || sent.some((c) => c.path === clip.path)) throw Error("invalid_recordings");
    if (typeof question !== "string" || (question !== "all" && !questionIds.includes(question))) {
      throw Error("invalid_recordings");
    }
    if (kind !== "voice" && kind !== "screen" && kind !== "upload") throw Error("invalid_recordings");
    const ms = duration_ms === undefined || duration_ms === null ? undefined : Number(duration_ms);
    if (ms !== undefined && (!Number.isFinite(ms) || ms < 0 || ms > MAX_SECONDS * 1000 + 5000)) {
      throw Error("invalid_recordings");
    }
    sent.push({ ...clip, sent: true, question, kind, ...(ms !== undefined ? { duration_ms: Math.round(ms) } : {}) });
  }
  return { sent, unsent: issued.filter((c) => !sent.some((s) => s.path === c.path)) };
}

type Env = { sbUrl: string; key: string };
const env = (): Env => ({ sbUrl: Deno.env.get("SUPABASE_URL")!, key: serviceKey() });
const auth = ({ key }: Env) => ({ apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" });

// A URL that takes one upload of this path, with no other credential. Null when storage refuses.
export async function signUpload(path: string): Promise<string | null> {
  const e = env();
  const r = await fetch(`${e.sbUrl}/storage/v1/object/upload/sign/${BUCKET}/${path}`, {
    method: "POST",
    headers: auth(e),
    // The storage service answers 400 to a JSON call with no body.
    body: "{}",
  });
  if (!r.ok) return null;
  const j = await r.json().catch(() => null);
  return typeof j?.url === "string" ? `${e.sbUrl}/storage/v1${j.url.startsWith("/") ? "" : "/"}${j.url}` : null;
}

// Short-lived links for the asker. A clip that storage cannot sign is left out.
export async function signDownloads(clips: Clip[]) {
  const sent = clips.filter((c) => c.sent);
  if (!sent.length) return [];
  const e = env();
  const r = await fetch(`${e.sbUrl}/storage/v1/object/sign/${BUCKET}`, {
    method: "POST",
    headers: auth(e),
    body: JSON.stringify({ expiresIn: LINK_SECONDS, paths: sent.map((c) => c.path) }),
  });
  const list = r.ok ? await r.json().catch(() => []) : [];
  const urls = new Map<string, string>();
  for (const item of Array.isArray(list) ? list : []) {
    if (item && typeof item.path === "string" && typeof item.signedURL === "string" && !item.error) {
      urls.set(item.path, `${e.sbUrl}/storage/v1${item.signedURL.startsWith("/") ? "" : "/"}${item.signedURL}`);
    }
  }
  return sent.flatMap((c) =>
    urls.has(c.path)
      ? [{
        question: c.question ?? "all",
        kind: c.kind ?? "upload",
        mime: c.mime,
        bytes: c.bytes,
        ...(c.duration_ms !== undefined ? { duration_ms: c.duration_ms } : {}),
        url: urls.get(c.path)!,
        url_expires_in: LINK_SECONDS,
      }]
      : []
  );
}

export async function removeClips(paths: string[]): Promise<boolean> {
  if (!paths.length) return true;
  const e = env();
  const r = await fetch(`${e.sbUrl}/storage/v1/object/${BUCKET}`, {
    method: "DELETE",
    headers: auth(e),
    body: JSON.stringify({ prefixes: paths }),
  });
  return r.ok;
}

// Deletes the clips of expired clarifications, and of answered ones older than KEEP_DAYS. A few rows a run:
// it runs in the background of each upload, so the work is spread out and needs no scheduler.
export async function sweep(limit = 10) {
  const e = env();
  const old = new Date(Date.now() - KEEP_DAYS * 86400000).toISOString();
  const base = `${e.sbUrl}/rest/v1/grills?recordings=not.is.null&recordings_purged_at=is.null&select=id,recordings&limit=${limit}`;
  for (const filter of ["status=eq.expired", `status=eq.answered&answered_at=lt.${encodeURIComponent(old)}`]) {
    const r = await fetch(`${base}&${filter}`, { headers: auth(e) });
    if (!r.ok) continue;
    for (const row of await r.json()) {
      if (!(await removeClips(clipsOf(row.recordings).map((c) => c.path)))) continue;
      await fetch(`${e.sbUrl}/rest/v1/grills?id=eq.${row.id}`, {
        method: "PATCH",
        headers: auth(e),
        body: JSON.stringify({ recordings_purged_at: new Date().toISOString() }),
      });
    }
  }
}
