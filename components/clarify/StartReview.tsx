"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Eye, Link2, Pencil, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { makeRequest, type Question } from "@/lib/clarify/start";
import { senderLine, senderName } from "@/lib/clarify/answer";
import { field, heading, panel, primary } from "./start-styles";
import QuestionForm from "./QuestionForm";
import { CopyButton, type Receipt } from "./StartReply";

function Editor({ value, update, index }: { value: Question; update: (q: Question) => void; index: number }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={"prompt-" + index}>Question {index + 1}</Label>
      <Textarea
        id={"prompt-" + index}
        className={field}
        value={value.prompt}
        maxLength={300}
        onChange={(e) => update({ ...value, prompt: e.target.value })}
      />
      {value.options.map((option, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input
            aria-label={"Choice " + (i + 1)}
            className="h-11"
            value={option}
            maxLength={120}
            onChange={(e) =>
              update({ ...value, options: value.options.map((v, j) => (j === i ? e.target.value : v)) })
            }
          />
          <Button
            variant="ghost"
            size="icon"
            className="size-11"
            aria-label={"Remove choice " + (i + 1)}
            onClick={() => update({ ...value, options: value.options.filter((_, j) => i !== j) })}
          >
            <X />
          </Button>
        </div>
      ))}
      {value.options.length < 4 && (
        <Button
          variant="ghost"
          className="min-h-11 text-sage"
          onClick={() => update({ ...value, options: [...value.options, ""] })}
        >
          <Plus />
          Add a choice
        </Button>
      )}
      <p className="text-walnut">They can always write their own answer.</p>
    </div>
  );
}

export default function Review({
  questions,
  setQuestions,
  from,
  setFrom,
  back,
  summary,
  onCreated,
}: {
  questions: Question[];
  setQuestions: (questions: Question[]) => void;
  from: string;
  setFrom: (value: string) => void;
  back: () => void;
  summary: string;
  onCreated: (result: Receipt) => void;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  const [editing, setEditing] = useState(-1);
  const [preview, setPreview] = useState(false);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    if (!preview) title.current?.focus({ preventScroll: true });
  }, [preview]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const invalid = questions.some(
    (q) =>
      !q.prompt.trim() ||
      q.options.some((o) => !o.trim()) ||
      new Set(q.options.map((o) => o.trim())).size !== q.options.length,
  );
  const sender = senderName(from);
  const ready = !invalid && !!sender;
  const request = ready ? makeRequest(sender, questions) : null;
  async function create() {
    if (busy || !request) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/grill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      const data = await res.json();
      if (res.status === 429) {
        setError(data.detail || "You’ve reached the hourly limit. Try again later.");
        return;
      }
      if (!res.ok || !data.answer_page_url || !data.read_token || !data.request_id) throw Error();
      onCreated({
        id: data.request_id,
        token: data.read_token,
        link: data.answer_page_url,
        expires: data.expires_at,
      });
    } catch {
      setError("We couldn’t confirm your link. Your draft is still here. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }
  if (preview && request) {
    return (
      <div className="mx-auto max-w-[428px] space-y-4">
        <div className="flex items-center justify-between gap-2">
          <Button variant="outline" className="min-h-11 rounded-full" onClick={() => setPreview(false)}>
            <ArrowLeft />
            Back to draft
          </Button>
          <p className="text-sm text-walnut">Preview only. Nothing sends.</p>
        </div>
        <QuestionForm
          sender={senderLine(sender, null, questions.length)}
          questions={request.questions}
          withNote
          focusFirst
          preview
          onSubmit={() => setPreview(false)}
        />
      </div>
    );
  }
  return (
    <Card className={panel}>
      <CardContent className="space-y-5">
        <div>
          <h1 id="step-title" tabIndex={-1} ref={title} className={heading + " outline-none"}>
            Your first <em className="text-sage">clarification.</em>
          </h1>
          <p className="mt-3 text-base text-walnut">
            Edit the questions or try answering them. Your setup notes stay out of the link.
          </p>
        </div>
        <fieldset disabled={busy} className="min-w-0 space-y-5">
          {questions.map((q, i) => (
            <div key={i} className="space-y-4">
              <Separator />
              {editing === i ? (
                <>
                  <Editor
                    value={q}
                    index={i}
                    update={(value) => setQuestions(questions.map((item, j) => (j === i ? value : item)))}
                  />
                  {invalid && (
                    <p role="alert" className="text-destructive">
                      Fill in the question. Give each choice a different answer or remove it.
                    </p>
                  )}
                  <Button
                    variant="secondary"
                    className="h-11 rounded-full px-5"
                    disabled={invalid}
                    onClick={() => setEditing(-1)}
                  >
                    Done editing
                  </Button>
                </>
              ) : (
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-display text-2xl leading-7">{q.prompt}</p>
                    <p className="mt-1.5 text-sm leading-6 text-walnut">
                      {q.options.length ? q.options.join("  ·  ") + "  ·  Other" : "Written answer"}
                    </p>
                  </div>
                  <Button
                    aria-label={"Edit question " + (i + 1)}
                    disabled={invalid}
                    variant="ghost"
                    className="h-11 text-sage"
                    onClick={() => setEditing(i)}
                  >
                    <Pencil />
                    Edit
                  </Button>
                </div>
              )}
            </div>
          ))}
          <Separator />
          <div>
            <Label className="mb-2" htmlFor="asker">
              Who is this from?
            </Label>
            <Input
              id="asker"
              className={field}
              placeholder="Your name or company"
              value={from}
              maxLength={100}
              onChange={(e) => setFrom(e.target.value)}
            />
          </div>
          <Button
            variant="outline"
            className="min-h-12 w-full rounded-full border-input bg-card text-base"
            disabled={!request}
            onClick={() => setPreview(true)}
          >
            <Eye />
            Preview as recipient
          </Button>
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <div className="flex items-center gap-2">
            <Button variant="ghost" className="h-12 rounded-full" disabled={invalid} onClick={back}>
              <ArrowLeft />
              Back
            </Button>
            <Button className={primary + " flex-1 px-3 sm:px-6"} disabled={!request} onClick={create}>
              <Link2 />
              {busy ? "Creating…" : "Create link"}
            </Button>
          </div>
        </fieldset>
        <p className="text-center text-sm text-walnut">You choose who gets the link. We won’t contact anyone.</p>
        <Separator />
        <div>
          <h2 className="font-display text-2xl">Share what you need</h2>
          <p className="mt-2 text-walnut">
            Send this summary back to whoever invited you. It includes your setup answers and the questions above.
          </p>
          <p className="mt-3 whitespace-pre-line rounded-xl bg-paper p-4">{summary}</p>
        </div>
        <CopyButton
          share
          label="Share my answers"
          value={summary + "\n\nWhat I’d ask\n" + questions.map((q) => q.prompt).join("\n")}
        />
      </CardContent>
    </Card>
  );
}
