"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  MAX_BYTES, MAX_SECONDS, canRecordScreen, canRecordVoice, clock, failureText, pickMime, plainType,
  type ClipDraft, type ClipKind,
} from "@/lib/clarify/recording";
import type { FormLook } from "./ui";

// Record a voice note or the screen with voice over it, or attach a file from the phone's own recorder.
// The browser records. Nothing is installed. The clip uploads as soon as it stops, so Send stays quick.

// Uploads one finished clip and returns its storage path, or null when it did not upload.
export type Uploader = (blob: Blob) => Promise<string | null>;

type Phase = { name: "idle" } | { name: "starting" } | { name: "recording"; kind: "voice" | "screen"; since: number } | { name: "saving" };

export default function Recorder({ id, look, clip, upload, disabled, onClip, onBusy, intro, warn = true }: {
  id: string;
  look: FormLook;
  clip?: ClipDraft;
  upload: Uploader;
  disabled: boolean;
  onClip: (clip: ClipDraft | null) => void;
  onBusy: (busy: boolean) => void;
  // A line above the buttons, for the walkthrough of every question.
  intro?: string;
  // The line about what a screen recording shows. The form shows it once.
  warn?: boolean;
}) {
  const [phase, setPhase] = useState<Phase>({ name: "idle" });
  const [error, setError] = useState("");
  const [now, setNow] = useState(0);
  // Which buttons this browser can use. Known only after the first paint, so the server markup has none.
  const [can, setCan] = useState({ voice: false, screen: false });
  const recorder = useRef<MediaRecorder | null>(null);
  const streams = useRef<MediaStream[]>([]);
  const file = useRef<HTMLInputElement>(null);
  // False once the recorder leaves the page. A permission that is granted after that gets its tracks stopped.
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    setCan({ voice: canRecordVoice(navigator), screen: canRecordScreen(navigator) });
    return () => {
      mounted.current = false;
      if (recorder.current?.state === "recording") recorder.current.stop();
      stopTracks();
    };
  }, []);
  // The form passes a new function each render, so the latest one is kept here.
  const busyRef = useRef(onBusy);
  busyRef.current = onBusy;
  useEffect(() => busyRef.current(phase.name !== "idle"), [phase.name]);
  useEffect(() => () => busyRef.current(false), []);
  useEffect(() => {
    if (phase.name !== "recording") return;
    const tick = setInterval(() => {
      setNow(Date.now());
      if (Date.now() - phase.since >= MAX_SECONDS * 1000) recorder.current?.stop();
    }, 500);
    return () => clearInterval(tick);
  }, [phase]);

  function stopTracks() {
    for (const s of streams.current) for (const t of s.getTracks()) t.stop();
    streams.current = [];
  }

  async function save(blob: Blob, kind: ClipKind, durationMs?: number) {
    const mime = plainType(blob.type);
    if (!mime) { setError("That file type cannot be sent. Try an MP4, MOV, WebM or M4A file."); setPhase({ name: "idle" }); return; }
    if (blob.size > MAX_BYTES) { setError("That recording is over 250 MB. Try a shorter one."); setPhase({ name: "idle" }); return; }
    setPhase({ name: "saving" });
    const path = await upload(blob.type === mime ? blob : new Blob([blob], { type: mime })).catch(() => null);
    setPhase({ name: "idle" });
    if (!path) { setError("Your recording did not upload. Check your connection and try again."); return; }
    if (clip) URL.revokeObjectURL(clip.url);
    onClip({ path, kind, mime, url: URL.createObjectURL(blob), ...(durationMs ? { durationMs } : {}) });
  }

  // Keeps a stream that a permission prompt returned, unless the recorder has left the page meanwhile.
  function keep(stream: MediaStream) {
    if (!mounted.current) {
      for (const t of stream.getTracks()) t.stop();
      throw new DOMException("The recorder closed", "AbortError");
    }
    streams.current.push(stream);
    return stream;
  }

  async function start(kind: "voice" | "screen") {
    setError("");
    // Busy from the first prompt, so the form cannot move on while the browser asks for permission.
    setPhase({ name: "starting" });
    try {
      let stream: MediaStream;
      if (kind === "screen") {
        // The screen first: the browser allows the picker only straight after the click.
        const screen = keep(await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 15 }, audio: false }));
        let mic: MediaStream | null = null;
        try { mic = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { /* a silent recording still helps */ }
        if (mic) keep(mic);
        stream = new MediaStream([...screen.getVideoTracks(), ...(mic?.getAudioTracks() ?? [])]);
        // The browser's own "Stop sharing" button ends the clip too.
        screen.getVideoTracks()[0]?.addEventListener("ended", () => recorder.current?.state === "recording" && recorder.current.stop());
      } else {
        stream = keep(await navigator.mediaDevices.getUserMedia({ audio: true }));
      }
      const mimeType = pickMime(kind, (t) => MediaRecorder.isTypeSupported(t));
      const rec = new MediaRecorder(stream, mimeType ? { mimeType, ...(kind === "screen" ? { videoBitsPerSecond: 1_500_000 } : {}) } : undefined);
      const chunks: Blob[] = [];
      const since = Date.now();
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        stopTracks();
        recorder.current = null;
        const blob = new Blob(chunks, { type: rec.mimeType || mimeType || "" });
        if (!mounted.current) return;
        if (!blob.size) { setPhase({ name: "idle" }); setError(failureText(undefined, kind)); return; }
        void save(blob, kind, Date.now() - since);
      };
      recorder.current = rec;
      rec.start(1000);
      setNow(since);
      setPhase({ name: "recording", kind, since });
    } catch (e) {
      stopTracks();
      if (!mounted.current) return;
      setPhase({ name: "idle" });
      setError(failureText((e as DOMException)?.name, kind));
    }
  }

  function remove() {
    if (clip) URL.revokeObjectURL(clip.url);
    onClip(null);
  }

  const link = `inline-flex min-h-11 items-center gap-1.5 rounded-md px-1 text-[15px] font-medium ${look.link} underline underline-offset-4 transition ${look.linkHover} disabled:cursor-not-allowed disabled:opacity-60 ${look.focus} focus-visible:outline-solid`;
  const off = disabled || phase.name !== "idle";

  return (
    <div className={`mt-3 flex flex-col${intro ? " rounded-2xl border border-dashed border-[#B8AB92] px-3.5 py-3" : ""}`} data-recorder={id}>
      {intro && <p className={`text-sm leading-5 ${look.quiet}`}>{intro}</p>}
      {phase.name === "recording" ? (
        <div className="mt-1 flex items-center gap-3" role="status" aria-live="polite">
          <span aria-hidden className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-600 motion-reduce:animate-none" />
          <span className="text-[15px] tabular-nums">
            {phase.kind === "screen" ? "Recording your screen" : "Recording"} {clock(now - phase.since)}
          </span>
          <Button variant="plain" size="plain" type="button" onClick={() => recorder.current?.stop()} className={link}>
            Stop
          </Button>
        </div>
      ) : phase.name === "starting" ? (
        <p className={`mt-1 text-[15px] ${look.quiet}`} role="status">Waiting for your browser to allow recording…</p>
      ) : phase.name === "saving" ? (
        <p className={`mt-1 text-[15px] ${look.quiet}`} role="status">Saving your recording…</p>
      ) : clip ? (
        <div className="mt-1 flex flex-col gap-1.5">
          {clip.mime.startsWith("video/")
            ? <video controls playsInline src={clip.url} className="max-h-60 w-full rounded-xl bg-black" />
            : <audio controls src={clip.url} className="w-full" />}
          <div className="flex flex-wrap items-center gap-x-3">
            <span className={`text-sm ${look.quiet}`}>{clip.kind === "voice" ? "Voice note" : clip.kind === "screen" ? "Screen recording" : "Recording"}{clip.durationMs ? `, ${clock(clip.durationMs)}` : ""} attached</span>
            <Button variant="plain" size="plain" type="button" disabled={disabled} onClick={remove} className={link}>Remove</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-x-4">
          {can.voice && (
            <Button variant="plain" size="plain" type="button" disabled={off} onClick={() => start("voice")} className={link}>
              Record my voice
            </Button>
          )}
          {can.screen && (
            <Button variant="plain" size="plain" type="button" disabled={off} onClick={() => start("screen")} className={link}>
              Show my screen
            </Button>
          )}
          <Button variant="plain" size="plain" type="button" disabled={off} onClick={() => file.current?.click()} className={link}>
            {can.screen ? "Attach a recording" : "Attach a screen recording"}
          </Button>
          <input
            ref={file}
            type="file"
            accept="video/*,audio/*"
            hidden
            onChange={(e) => {
              const picked = e.target.files?.[0];
              e.target.value = "";
              if (picked) { setError(""); void save(picked, "upload"); }
            }}
          />
        </div>
      )}
      {warn && phase.name === "idle" && !clip && can.screen && (
        <p className={`mt-0.5 text-[13px] leading-[18px] ${look.quiet}`}>A screen recording shows everything you share. Close anything private first.</p>
      )}
      {error && <p role="alert" className={`mt-1.5 text-sm ${look.error}`}>{error}</p>}
    </div>
  );
}
