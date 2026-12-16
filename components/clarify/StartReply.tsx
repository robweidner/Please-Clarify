"use client";

import { useEffect, useState } from "react";
import { Check, Copy, LockKeyhole, RefreshCw, Share } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { isReplyId } from "@/lib/clarify/reply-return";
import { Separator } from "@/components/ui/separator";
import { heading, panel, primary } from "./start-styles";
import type { AnswerEntry, QuestionSpec } from "@/lib/core/types";

export type Receipt = { id: string; token: string; link?: string; expires?: string };
type Result = {
  status: "pending" | "answered" | "expired";
  answer?: string;
  answered_by?: string;
  questions?: QuestionSpec[];
  answers?: Record<string, AnswerEntry>;
};

// A private bookmark carries the read capability in a fragment, never in a server URL.
// The recipient gets only the single-use link returned by the create endpoint.
export function readReceipt(hash: string): Receipt | null {
  const match = /^#reply=([a-f0-9-]+)\.([\w-]{43})$/i.exec(hash);
  return match && isReplyId(match[1]) ? { id: match[1], token: match[2] } : null;
}

export function CopyButton({
  value,
  label,
  prominent = false,
  share = false,
}: {
  value: string;
  label: string;
  prominent?: boolean;
  share?: boolean;
}) {
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => setStatus(""), 3000);
    return () => clearTimeout(timer);
  }, [status]);
  async function copy() {
    if (share && navigator.share) {
      try {
        await navigator.share({ text: value });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(value);
      setStatus(share ? "Copied to clipboard" : "Copied");
    } catch {
      setStatus("Select and copy below");
    }
  }
  return (
    <>
      <Button
        type="button"
        variant={prominent ? "default" : "outline"}
        className={primary + " w-full px-3 sm:px-6 " + (prominent ? "" : "border-input bg-card hover:bg-oat")}
        onClick={copy}
        aria-live="polite"
      >
        {status.startsWith("Copied") ? <Check /> : share ? <Share /> : <Copy />}
        {status || label}
      </Button>
      {status === "Select and copy below" && (
        <Textarea aria-label={label} readOnly value={value} onFocus={(e) => e.target.select()} />
      )}
    </>
  );
}

function Answers({ result }: { result: Result }) {
  return (
    <div className="mt-5 space-y-5 whitespace-pre-wrap">
      {result.answered_by && <p>From {result.answered_by}</p>}
      {result.answers && result.questions?.length ? (
        result.questions.map((q) => {
          const answer = result.answers?.[q.id];
          return (
            <div key={q.id}>
              <p className="text-walnut">{q.prompt}</p>
              <p className="mt-1 font-display text-2xl">
                {[...(answer?.selected ?? []), answer?.otherText].filter(Boolean).join(", ")}
              </p>
            </div>
          );
        })
      ) : (
        <p>{result.answer}</p>
      )}
    </div>
  );
}

export function Reply({ receipt }: { receipt: Receipt }) {
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const { id, token, link, expires } = receipt;
  useEffect(() => {
    const controller = new AbortController();
    async function check() {
      setBusy(true);
      setError(false);
      try {
        const res = await fetch("/api/status?id=" + id, {
          headers: { "X-Read-Token": token },
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) throw Error();
        const data = await res.json();
        if (!controller.signal.aborted) setResult(data);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    }
    void check();
    return () => controller.abort();
  }, [id, token, reload]);

  const bookmark = window.location.origin + "/clarify/start#reply=" + id + "." + token;
  const open = result?.status !== "answered" && result?.status !== "expired";
  return (
    <Card className={panel}>
      <CardContent className="space-y-5">
        <h1 id="step-title" className={heading}>
          {result?.status === "answered"
            ? "Here’s your reply."
            : !open
              ? "This link has expired."
              : link
                ? "Your link is ready."
                : result
                  ? "Waiting for a reply."
                  : "Your private reply"}
        </h1>
        {result?.status === "answered" && <Answers result={result} />}
        {open && link && (
          <>
            <p className="text-base text-walnut">
              Send this to one person. They can answer once
              {expires &&
                " before " +
                  new Date(expires).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
              .
            </p>
            <CopyButton value={link} label="Copy link to send" prominent />
            <Separator />
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <LockKeyhole size={17} />
              Keep your reply private
            </h2>
            <p className="text-walnut">
              Save this second link before closing the page. Anyone with it can read the reply.
            </p>
            <CopyButton value={bookmark} label="Copy private reply link" />
          </>
        )}
        <div aria-live="polite">
          {error && (
            <p className="mb-3 text-destructive">
              We couldn’t check for a reply. Check your private link and try again.
            </p>
          )}
          {open && (
            <Button
              variant="ghost"
              className="min-h-11 w-full text-sage"
              disabled={busy}
              onClick={() => setReload(reload + 1)}
            >
              <RefreshCw className={busy ? "animate-spin" : ""} />
              {busy ? "Checking…" : "Check for a reply"}
            </Button>
          )}
        </div>
        <Button asChild variant="link" className="w-full">
          <a
            href="/clarify/start"
            onClick={() => {
              window.history.replaceState({ ...window.history.state, clarification: null }, "");
            }}
          >
            Start another clarification
          </a>
        </Button>
      </CardContent>
    </Card>
  );
}
