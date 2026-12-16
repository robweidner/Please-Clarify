"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { lookupCompany } from "@/app/clarify/start/profile";
import { interview, publicCompany, question, type Profile, type Question } from "@/lib/clarify/start";
import Mark from "./Mark";
import Review from "./StartReview";
import { Reply, readReceipt } from "./StartReply";
import { primary, field, heading, panel } from "./start-styles";

type Choice = { index: number; custom: string };
const empty = { index: -1, custom: "" };
const own = (choice: Choice) => choice.index === -2;

function Choices({
  options,
  value,
  change,
  write,
  placeholder,
  children,
}: {
  options: string[];
  value: Choice;
  change: (next: Choice) => void;
  write: string;
  placeholder: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-4">
      {children}
      <RadioGroup
        aria-labelledby="step-title"
        value={String(value.index)}
        onValueChange={(index) => change({ ...value, index: Number(index) })}
        className="gap-2.5"
      >
        {[...options, write].map((label, i) => {
          const index = i === options.length ? -2 : i;
          return (
            <Label
              key={index}
              htmlFor={"pick-" + index}
              className="min-h-14 cursor-pointer gap-3 rounded-2xl border border-hairline px-4 py-3 text-base font-normal leading-snug transition-colors hover:border-sage/60 has-[[aria-checked=true]]:border-sage has-[[aria-checked=true]]:bg-[#ecf2e9] has-[[aria-checked=true]]:text-sage"
            >
              <RadioGroupItem id={"pick-" + index} value={String(index)} className="size-5" />
              {label}
            </Label>
          );
        })}
      </RadioGroup>
      {own(value) && (
        <Textarea
          aria-label={write}
          autoFocus
          className={field}
          value={value.custom}
          maxLength={300}
          placeholder={placeholder}
          onChange={(event) => change({ index: -2, custom: event.target.value })}
        />
      )}
    </div>
  );
}

function ready(choice: Choice) {
  return choice.index >= 0 || (own(choice) && !!choice.custom.trim());
}

export default function Start({ company }: { company: string }) {
  const [role, setRole] = useState("");
  const [work, setWork] = useState(company);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [focus, setFocus] = useState(empty);
  const [first, setFirst] = useState(empty);
  const [extra, setExtra] = useState(empty);
  const [note, setNote] = useState("");
  const [edits, setEdits] = useState<Question[] | null>(null);
  const [asker, setAsker] = useState(publicCompany(company));
  const [receipt, setReceipt] = useState<ReturnType<typeof readReceipt>>(null);
  function resetInterview() {
    setFocus(empty);
    setFirst(empty);
    setExtra(empty);
    setEdits(null);
    setNote("");
  }

  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function restore() {
      const hash = window.location.hash;
      setReceipt(hash ? readReceipt(hash) : (window.history.state?.clarification ?? null));
    }
    restore();
    window.addEventListener("hashchange", restore);
    return () => window.removeEventListener("hashchange", restore);
  }, []);
  useEffect(() => {
    if (step || receipt) {
      window.scrollTo({ top: 0, behavior: "instant" });
      content.current?.focus({ preventScroll: true });
    }
  }, [step, receipt]);

  const script = interview(role, profile);
  const path = script.paths[focus.index];
  const topic = path?.label ?? focus.custom.trim();
  const suggestions = path?.questions ?? [];
  const chosen = suggestions[first.index];
  const next = chosen?.next ?? [
    question("What else should I know before we get started?"),
    question("When do you need an answer?"),
  ];
  const draft: Question[] = [chosen ?? question(first.custom.trim())];
  if (own(extra)) draft.push(question(extra.custom.trim()));
  else if (next[extra.index]) draft.push(next[extra.index]);

  async function advance() {
    if (busy) return;
    if (step === 0) {
      const companyName = publicCompany(work);
      setWork(companyName);
      setBusy(true);
      try {
        setProfile(companyName ? await lookupCompany(companyName) : null);
      } catch {
        setProfile(null);
      } finally {
        setBusy(false);
      }
    }
    setStep(step + 1);
  }

  const canContinue = [!!role.trim(), ready(focus), ready(first), ready(extra)][step];
  const title = (text: ReactNode) => (
    <h1 id="step-title" className={heading}>
      {text}
    </h1>
  );
  const initial = (
    <>
      {title(
        <>
          Let’s start <em className="text-sage">with you.</em>
        </>,
      )}
      <p className="mt-3 text-base leading-6 text-walnut">
        Tell us what you do. We’ll turn a question you ask all the time into a link you can send.
      </p>
      <Label htmlFor="role" className="mb-2.5 mt-7 text-base">
        What do you do?
      </Label>
      <Textarea
        id="role"
        className={field + " min-h-24"}
        required
        maxLength={240}
        value={role}
        disabled={busy}
        placeholder="I help new clients get their first dashboard up and running."
        onChange={(e) => {
          setRole(e.target.value);
          resetInterview();
        }}
      />
      <Label htmlFor="company" className="mb-2.5 mt-6 flex-wrap text-base">
        Where do you work? <span className="text-sm font-normal text-walnut">Optional</span>
      </Label>
      <Input
        id="company"
        autoComplete="organization"
        className={field}
        maxLength={100}
        value={work}
        disabled={busy}
        placeholder="Company name or website"
        onChange={(e) => {
          setWork(e.target.value);
          setAsker(publicCompany(e.target.value));
          resetInterview();
        }}
      />
      <p className="mt-2 text-[13px] text-walnut">Skip this if it’s personal.</p>
    </>
  );

  return (
    <main
      data-brand="please-clarify"
      className="sunlit min-h-dvh bg-paper px-4 pb-14 text-ink [overflow-wrap:anywhere]"
    >
      <div className="mx-auto max-w-[550px]">
        <header className="flex justify-center py-6 sm:py-11">
          <Button
            asChild
            variant="ghost"
            className="gap-2 font-display text-2xl font-normal hover:bg-transparent [&_svg]:size-8!"
          >
            <a href="/clarify">
              <Mark />
              Please Clarify
            </a>
          </Button>
        </header>
        <div tabIndex={-1} ref={content} className="outline-none" aria-labelledby="step-title">
          {receipt ? (
            <Reply key={receipt.token} receipt={receipt} />
          ) : step === 4 ? (
            <Review
              questions={edits ?? draft}
              setQuestions={setEdits}
              from={asker}
              setFrom={setAsker}
              back={() => setStep(3)}
              summary={[
                `${role.trim()}${work.trim() ? " · " + work.trim() : ""}`,
                "What keeps coming up\n" + topic,
                note.trim() && "What slows us down\n" + note.trim(),
              ]
                .filter(Boolean)
                .join("\n\n")}
              onCreated={(result) => {
                // Recover on refresh without putting either token in the address bar.
                try {
                  window.history.replaceState({ ...window.history.state, clarification: result }, "");
                } catch {
                  // Still show the links if the browser blocks history writes.
                }
                setReceipt(result);
              }}
            />
          ) : (
            <Card className={panel}>
              <CardContent>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (canContinue) void advance();
                  }}
                >
                  {step > 0 && (
                    <div className="mb-6 flex items-center gap-4">
                      <span className="shrink-0 text-[13px] font-medium text-walnut">Question {step} of 3</span>
                      <Progress aria-label="Questions" value={(100 * step) / 3} />
                    </div>
                  )}
                  {step === 0 && initial}
                  {step === 1 && (
                    <Choices
                      key="focus"
                      options={script.paths.map((item) => item.label)}
                      value={focus}
                      change={(choice) => {
                        setEdits(null);
                        setFocus(choice);
                        setFirst(choice.index === -2 ? { ...empty, index: -2 } : empty);
                        setExtra(empty);
                      }}
                      write="Something else"
                      placeholder="What keeps coming up?"
                    >
                      {profile && (
                        <p className="leading-5 text-walnut">
                          {profile.supabase ? "We found Supabase on " : "Based on "}
                          <a
                            className="text-sage underline underline-offset-2"
                            href={"https://" + profile.site}
                            rel="noreferrer"
                            target="_blank"
                          >
                            {profile.site}
                          </a>
                          .
                        </p>
                      )}
                      {title(script.prompt)}
                    </Choices>
                  )}
                  {step === 2 &&
                    (path ? (
                      <Choices
                        key="first"
                        options={suggestions.map((item) => item.prompt)}
                        value={first}
                        change={(choice) => {
                          setEdits(null);
                          setFirst(choice);
                          setExtra(empty);
                        }}
                        write="I’d ask something else"
                        placeholder="Write your question"
                      >
                        {title("What do you need to ask before you can start?")}
                        <p className="text-base text-walnut">Pick the closest question. You can edit it later.</p>
                      </Choices>
                    ) : (
                      <>
                        {title("How would you ask about that?")}
                        <p className="my-4 text-base text-walnut">{topic}</p>
                        <Label htmlFor="custom" className="mb-2">
                          Your question
                        </Label>
                        <Textarea
                          id="custom"
                          value={first.custom}
                          className={field}
                          maxLength={300}
                          onChange={(e) => {
                            setEdits(null);
                            setFirst({ index: -2, custom: e.target.value });
                            setExtra(empty);
                          }}
                        />
                      </>
                    ))}
                  {step === 3 && (
                    <Choices
                      key="extra"
                      options={[...next.map((q) => q.prompt), "The first question is enough"]}
                      value={extra}
                      change={(choice) => {
                        setEdits(null);
                        setExtra(choice);
                      }}
                      write="I’d ask something else"
                      placeholder="Write your follow-up"
                    >
                      {title("What follow-up would save you another round?")}
                      <p className="text-base text-walnut">You’re already asking “{draft[0].prompt}”</p>
                    </Choices>
                  )}
                  {step === 3 && (
                    <div className="mt-6">
                      <Label htmlFor="note" className="mb-2 leading-5">
                        Where does this usually get stuck? (optional)
                      </Label>
                      <Textarea
                        id="note"
                        className={field}
                        maxLength={400}
                        placeholder="Leave out names and private details."
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                      />
                    </div>
                  )}
                  <div className="mt-7 flex items-center gap-3">
                    {step > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        className="min-h-12 rounded-full px-4"
                        onClick={() => setStep(step - 1)}
                      >
                        <ArrowLeft />
                        Back
                      </Button>
                    )}
                    <Button type="submit" className={primary + " flex-1"} disabled={busy || !canContinue}>
                      {busy ? (
                        <>
                          <LoaderCircle className="animate-spin" />
                          Checking your company…
                        </>
                      ) : (
                        <>
                          {["Get started", "Next", "Next", "See my draft"][step]}
                          <ArrowRight />
                        </>
                      )}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}
        </div>
        {!receipt && step === 0 && (
          <p className="mt-5 text-center text-sm text-walnut">Three short questions. No account needed.</p>
        )}
      </div>
    </main>
  );
}
