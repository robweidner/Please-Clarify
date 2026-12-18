"use client";
import { useState } from "react";
import {
  ArrowRight,
  Check,
  Mail,
  LoaderCircle,
  Globe,
  CornerDownRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { titles } from "@/lib/discovery/shared";

type View = {
  verify?: boolean;
  site?: string;
  observation?: string;
  question?: string;
  choices?: string[];
  turn?: number;
  report?: string[];
  researched?: boolean;
  sent?: boolean;
};
const primary =
  "h-auto rounded-full bg-[#d9ae4b] px-6 py-3 text-base font-bold text-black hover:bg-[#edc974]";
const field =
  "mt-2 h-auto rounded-xl border-zinc-300 bg-white p-3 text-base font-normal md:text-base";
export default function Interview({ enabled }: { enabled: boolean }) {
  const [view, set] = useState<View>({}),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [events, log] = useState<string[]>([]),
    [answer, edit] = useState(""),
    [recover, retry] = useState(false);
  async function send(action: string, data: Record<string, unknown> = {}) {
    if (busy) return;
    wait(true);
    fail("");
    retry(false);
    log([
      action === "start"
        ? "Requesting your email code"
        : action === "verify"
          ? "Checking your code"
          : action === "mail"
            ? "Requesting delivery"
            : "Opening your session",
    ]);
    try {
      const r = await fetch("/api/discovery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...data }),
      });
      if (!r.body) throw Error();
      const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      function consume(line: string) {
        const obj = JSON.parse(line);
        if (obj.status) log((prev) => [...prev, obj.status]);
        else if (obj.error) {
          fail(obj.error);
          retry(!!obj.recover || r.status === 409);
        } else {
          set(obj);
          edit("");
        }
      }
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) if (line) consume(line);
      }
      if (buffer) consume(buffer);
    } catch {
      fail(
        "The connection dropped. Resume your interview or return to the quick assessment.",
      );
      retry(true);
    } finally {
      wait(false);
    }
  }
  const { verify, site, question, report, turn = 0 } = view;
  const start = !verify && !site;
  return (
    <>
      <div className="mb-4 flex items-center gap-2 text-sm font-bold text-[#856412]">
        <span className="size-2 rounded-full bg-[#d9ae4b]" />
        If I Were Your CTO · AI discovery
      </div>
      {busy ? (
        <section role="status" className="space-y-5 py-8">
          {events.map((e, i) => (
            <div className="flex items-center gap-3 font-semibold" key={i}>
              {i === events.length - 1 ? (
                <LoaderCircle className="motion-safe:animate-spin" />
              ) : (
                <Check className="text-green-700" />
              )}
              {e}
            </div>
          ))}
          <div className="h-1 w-full rounded bg-[#d9ae4b] motion-safe:animate-pulse" />
        </section>
      ) : (
        <section className="space-y-6 text-lg leading-relaxed [&_h1]:text-4xl [&_h1]:font-extrabold [&_h1]:tracking-tight sm:[&_h1]:text-5xl">
          {error && (
            <div role="alert" className="rounded-lg bg-amber-50 p-4 text-base">
              {error}
            </div>
          )}
          {recover ? (
            <Button className={primary} onClick={() => send("resume")}>
              Resume interview
            </Button>
          ) : start ? (
            <>
              <h1>What keeps landing back on your desk?</h1>
              <p>
                Bring one recurring decision. I’ll use your public homepage and
                three follow-up questions to put together a 30-day experiment
                you can try with your team.
              </p>
              {enabled ? (
                <form
                  className="space-y-5 text-base font-bold"
                  onSubmit={(e) => {
                    e.preventDefault();
                    send(
                      "start",
                      Object.fromEntries(new FormData(e.currentTarget)),
                    );
                  }}
                >
                  <label className="block">
                    Company website
                    <Input
                      name="site"
                      required
                      maxLength={270}
                      placeholder="example.com"
                      className={field}
                    />
                  </label>
                  <label className="block">
                    What happened last time?
                    <Textarea
                      className={field + " min-h-28"}
                      name="context"
                      required
                      minLength={6}
                      maxLength={700}
                      placeholder="Our account leads had to wait for me to approve a change to a proposal…"
                    />
                  </label>
                  <label className="block">
                    Email for your code and brief
                    <Input
                      type="email"
                      autoComplete="email"
                      name="email"
                      required
                      maxLength={254}
                      className={field}
                    />
                  </label>
                  <p className="text-sm font-normal text-zinc-600">
                    Leave out confidential details. After verification, your
                    answers and homepage excerpt go to the AI model via
                    OpenRouter. Session data expires after one hour of
                    inactivity. You’ll get a code and a report. This won’t
                    subscribe you to a newsletter.
                  </p>
                  <Button className={primary}>
                    Send my code <ArrowRight />
                  </Button>
                  <button
                    type="button"
                    className="ml-4 text-sm underline"
                    onClick={() => send("resume")}
                  >
                    Resume
                  </button>
                </form>
              ) : (
                <a
                  className="inline-block font-bold underline"
                  href="https://robweidner.com/if-i-were-your-cto/"
                >
                  Try the quick assessment while discovery is in preview →
                </a>
              )}
            </>
          ) : verify ? (
            <>
              <Mail />
              <h1>Check your inbox.</h1>
              <p>
                Your six-digit code expires in ten minutes. Keep this tab open.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  send("verify", {
                    code: new FormData(e.currentTarget).get("code"),
                  });
                }}
              >
                <Input
                  className={field + " mb-6 tracking-[.4em]"}
                  aria-label="Verification code"
                  required
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  pattern="[0-9]{6}"
                />
                <Button className={primary}>
                  Research my business <ArrowRight />
                </Button>
              </form>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 text-sm text-zinc-600">
                <Globe size={16} />
                <span className="break-all">
                  {view.researched
                    ? "Homepage reviewed"
                    : "Using your description only"}{" "}
                  · {site}
                </span>
              </div>
              {report ? (
                <>
                  <h1>Your first 30 days</h1>
                  <p className="text-sm">
                    {view.sent
                      ? "Brief sent to your verified email."
                      : "Delivery wasn’t confirmed."}{" "}
                    {!view.sent && (
                      <button
                        className="underline"
                        onClick={() => send("mail")}
                      >
                        Retry delivery
                      </button>
                    )}{" "}
                    ·{" "}
                    <button
                      onClick={() => window.print()}
                      className="underline"
                    >
                      Print or save PDF
                    </button>
                  </p>
                  {report.map((x, i) => (
                    <article
                      key={i}
                      className="break-inside-avoid border-t border-zinc-200 pt-5"
                    >
                      <h2 className="mb-2 text-2xl font-extrabold tracking-tight">
                        {titles[i]}
                      </h2>
                      <p>{x}</p>
                    </article>
                  ))}
                  <div className="rounded-xl bg-stone-100 p-6">
                    <h2 className="mb-3 text-2xl font-bold">
                      Want to work through this together?
                    </h2>
                    <p>
                      Bring one example to a weekly working session. Between
                      calls we’ll stay in touch on Slack, WhatsApp or iMessage.
                    </p>
                    <a
                      className="mt-5 inline-block font-bold underline"
                      href="https://robweidner.com/contact/"
                    >
                      Talk to Rob →
                    </a>
                  </div>
                </>
              ) : question ? (
                <>
                  <div className="flex gap-2">
                    {[0, 1, 2].map((i) => (
                      <div
                        key={i}
                        className={
                          "h-1 flex-1 rounded " +
                          (i <= turn ? "bg-[#d9ae4b]" : "bg-zinc-100")
                        }
                      />
                    ))}
                  </div>
                  <p className="border-l-4 border-[#d9ae4b] pl-5">
                    {view.observation}
                  </p>
                  <div className="text-sm font-bold">
                    Question {turn + 1} of 3
                  </div>
                  <h2 className="text-3xl font-extrabold tracking-tight">
                    {question}
                  </h2>
                  <div className="space-y-3">
                    {view.choices?.map((x) => (
                      <button
                        key={x}
                        aria-pressed={answer === x}
                        className={
                          "flex w-full items-center justify-between gap-3 rounded-xl border p-4 text-left text-base font-semibold hover:border-[#d9ae4b] " +
                          (answer === x
                            ? "border-[#d9ae4b] bg-amber-50"
                            : "border-zinc-200")
                        }
                        onClick={() => edit(x)}
                      >
                        {x}
                        {answer === x ? (
                          <Check />
                        ) : (
                          <CornerDownRight size={18} />
                        )}
                      </button>
                    ))}
                  </div>
                  <label className="block text-base font-bold">
                    Edit your answer or correct my assumptions
                    <Textarea
                      className={field}
                      value={answer}
                      maxLength={700}
                      onChange={(e) => edit(e.target.value)}
                    />
                  </label>
                  <Button
                    className={primary}
                    disabled={!answer.trim()}
                    onClick={() => send("reply", { answer, turn })}
                  >
                    {turn === 2 ? "Build my brief" : "Continue"} <ArrowRight />
                  </Button>
                </>
              ) : (
                <Button className={primary} onClick={() => send("retry")}>
                  Continue interview
                </Button>
              )}
            </>
          )}
          {!start && (
            <button
              className="block text-sm underline"
              onClick={() => {
                set({});
                fail("");
                retry(false);
                edit("");
              }}
            >
              Start again
            </button>
          )}
        </section>
      )}
    </>
  );
}
