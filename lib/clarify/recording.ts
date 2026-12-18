// Rules for the voice and screen clips on the answer page. No React here, so the tests can import it.
// The server side is supabase/functions/recording and supabase/functions/_shared/recordings.ts.

export type ClipKind = "voice" | "screen" | "upload";

// A clip that is uploaded and ready to go out with the answer. `url` is a local preview of the file.
export type ClipDraft = { path: string; kind: ClipKind; durationMs?: number; mime: string; url: string };

// What the answer names for each clip. `question` is a question id, or "all" for one walkthrough.
export type ClipRef = { path: string; question: string; kind: ClipKind; duration_ms?: number };

export const WALKTHROUGH = "all";
export const MAX_SECONDS = 600;
export const MAX_BYTES = 250 * 1024 * 1024;

// The types the bucket takes, without a codecs part.
const PLAIN = ["audio/webm", "audio/mp4", "audio/ogg", "audio/mpeg", "audio/x-m4a", "video/webm", "video/mp4", "video/quicktime"];
export function plainType(mime: string | null | undefined): string | null {
  const base = (mime ?? "").split(";")[0].trim().toLowerCase();
  return PLAIN.includes(base) ? base : null;
}

// The first recording format this browser can make. Chrome and Firefox make WebM, Safari makes MP4.
// Null lets the browser choose, and plainType then checks what it chose.
export function pickMime(kind: "voice" | "screen", supported: (type: string) => boolean): string | null {
  const wanted = kind === "voice"
    ? ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]
    : ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];
  return wanted.find((type) => { try { return supported(type); } catch { return false; } }) ?? null;
}

// 42000 -> "0:42", 133000 -> "2:13".
export function clock(ms: number | undefined): string {
  const total = Math.max(0, Math.round((ms ?? 0) / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

const NAMES: Record<ClipKind, string> = { voice: "a voice note", screen: "a screen recording", upload: "a recording" };

// The written answer for a question that the client answered with a clip and no words. The asker's agent
// reads it in the summary, next to the link to the clip.
export function clipNote(clip: Pick<ClipDraft, "kind" | "durationMs">): string {
  const length = clip.durationMs ? `, ${clock(clip.durationMs)}` : "";
  return `(Answered with ${NAMES[clip.kind]}${length})`;
}
export const WALKTHROUGH_NOTE = "(Covered in the recorded walkthrough)";

// Browsers that can record a screen: desktop Chrome, Edge, Firefox and Safari, and Safari on iOS 27.
// Phones without it get the upload button, for a clip from the phone's own screen recorder.
export function canRecordScreen(nav: { mediaDevices?: { getDisplayMedia?: unknown } } | undefined): boolean {
  return typeof nav?.mediaDevices?.getDisplayMedia === "function" && typeof globalThis.MediaRecorder === "function";
}
export function canRecordVoice(nav: { mediaDevices?: { getUserMedia?: unknown } } | undefined): boolean {
  return typeof nav?.mediaDevices?.getUserMedia === "function" && typeof globalThis.MediaRecorder === "function";
}

// The words for a recorder failure. `name` is the DOMException name.
export function failureText(name: string | undefined, kind: "voice" | "screen"): string {
  if (name === "NotAllowedError" || name === "SecurityError") {
    return kind === "voice"
      ? "We could not use your microphone. Allow it in your browser and try again."
      : "Screen sharing was stopped or not allowed. Try again when you are ready.";
  }
  if (name === "NotFoundError") return "We could not find a microphone. You can type your answer instead.";
  return "Recording did not start. You can try again, or type your answer.";
}
