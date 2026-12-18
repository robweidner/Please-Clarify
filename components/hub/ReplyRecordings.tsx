"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase";
import { clock, type ClipKind } from "@/lib/clarify/recording";
import type { QuestionSpec } from "@/lib/core/types";
import styles from "./ClarifyWorkspace.module.css";

// The voice notes and screen recordings that came with an answer. The status function signs a link to each
// one for an hour, for the asker only. Rows with no clip show nothing.

export type ReplyClip = { question: string; kind: ClipKind; mime: string; duration_ms?: number; url: string };

const NAME: Record<ClipKind, string> = { voice: "Voice note", screen: "Screen recording", upload: "Recording" };

export function useReplyClips(id: string) {
  const [clips, setClips] = useState<ReplyClip[]>([]);
  const [removed, setRemoved] = useState(false);
  useEffect(() => {
    let live = true;
    setClips([]);
    setRemoved(false);
    (async () => {
      const { data } = await supabaseBrowser().auth.getSession();
      const token = data.session?.access_token;
      if (!token) return;
      const r = await fetch(`/api/status?id=${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
      const j = r.ok ? await r.json().catch(() => null) : null;
      if (!live || !j) return;
      if (Array.isArray(j.recordings)) setClips(j.recordings.filter((c: ReplyClip) => typeof c?.url === "string"));
      setRemoved(j.recordings_removed === true);
    })().catch(() => {});
    return () => { live = false; };
  }, [id]);
  return { clips, removed };
}

export function ClipPlayer({ clip, questions }: { clip: ReplyClip; questions?: QuestionSpec[] }) {
  const about = clip.question === "all" && questions && questions.length > 1 ? "Walkthrough of every question" : NAME[clip.kind];
  return (
    <div className={styles.note}>
      <small>{about}{clip.duration_ms ? `, ${clock(clip.duration_ms)}` : ""}</small>
      {clip.mime.startsWith("video/")
        ? <video controls playsInline preload="metadata" src={clip.url} className={styles.clip} />
        : <audio controls preload="metadata" src={clip.url} className={styles.clip} />}
      <div><a href={clip.url} target="_blank" rel="noreferrer">Open or download</a></div>
    </div>
  );
}
