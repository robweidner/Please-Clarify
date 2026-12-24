"use client";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { BRANDS, isClarifyHost } from "@/lib/cloud/brand";
import { GRILL_ORIGIN } from "@/lib/cloud/domains";
import { CLARIFY_DEFINITION, CLARIFY_FAQ } from "@/lib/cloud/seo";
import { CLIENT_WORK_FALLBACK, SAMPLE_PARAM, clientWorkSampleId, isSampleId, rememberSample, sampleById } from "@/lib/clarify/samples";
import SignInButton from "@/components/SignInButton";
import Mark from "./clarify/Mark";
import { Button } from "@/components/ui/button";
import AnsweredCounter from "@/components/AnsweredCounter";

// Please Clarify is the hosted product for people who do not live in a terminal. This file must not
// name the open-source core anywhere except the one small footer link at the bottom.
const brand = BRANDS["please-clarify"];

type Sample = { tab: string; from: string; question: string; options: string[]; pick: number };

// A sample from lib/clarify/samples.json, drawn as a card. Its "Settled:" line is the sample's landingSettled.
function fromData(id: string, tab: string): Sample {
  const s = sampleById(id);
  return { tab, from: `${s.from}, ${s.role}`, question: s.question, options: s.options, pick: Math.max(0, s.options.indexOf(s.landingSettled)) };
}

// Client work tabs after the first. The first tab, Architects, comes from the sample data.
const otherProfessionals: Sample[] = [
  { tab: "Consultants", from: "Dana, your consultant", question: "Who signs off on the final report before it goes to your board?", options: ["I do", "Our COO", "Both of us"], pick: 2 },
  { tab: "Accountants", from: "Luis, your accountant", question: "Was the laptop you bought in March for the business?", options: ["Yes, business", "No, personal", "Some of each"], pick: 0 },
  { tab: "Designers", from: "Noor, your designer", question: "Which logo direction should we take forward?", options: ["The wordmark", "The monogram", "Neither yet"], pick: 0 },
];

const family: Sample = { tab: "Dinner plans", from: "Sam", question: "Mom's birthday dinner. Which night works?", options: ["Friday at 6:30", "Saturday at 7:00", "Sunday lunch"], pick: 1 };

// The cards one visitor sees. The hero card is the visitor's own sample, the same one "See what your client
// sees" opens. The Architects tab shows the permit sample, or the counters sample when the visitor's own
// sample is the permit one. A tab that would repeat the hero's question is left out (the Designers tab for
// the logo sample), so the page never shows one question twice.
export function landingSamples(sampleId: string) {
  const hero = fromData(sampleId, "");
  const professionals = [fromData(clientWorkSampleId(sampleId), "Architects"), ...otherProfessionals]
    .filter((card) => card.question !== hero.question);
  return { hero, professionals, family };
}

// The sample page. It replaces the demo Clarification the Grill Them try-it button creates: the sample
// stays in the browser and stores nothing on the server.
const SAMPLE_PATH = "/clarify/sample";
const sampleLink = "inline-flex rounded-full bg-sage px-6 py-3 text-base font-semibold text-card shadow-[0_10px_30px_-14px_rgba(43,91,76,0.7)] transition hover:bg-[#234a3e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sage";

// Page-only hero copy. The title, description and headline live in lib/cloud/brand.ts.
const subhead = "You ask in your own words, and Please Clarify shapes it into one clear question with a few choices. Your client opens a link and taps an answer. You both get a note when it's settled.";
const tryLabel = "See what your client sees";
const heroCaption = "What your client sees: one question, a few choices, one tap.";

const channels = [
  { name: "Web link", note: "No app, no account. Opens on any phone.", live: true },
  { name: "iMessage", note: "Answer right in Messages.", live: false },
  { name: "WhatsApp", note: "Answer inside the chat.", live: false },
  { name: "Email", note: "Reply from the inbox.", live: false },
  { name: "Phone contacts", note: "Choose your client from your contacts.", live: false },
];

const label = "text-xs font-semibold uppercase tracking-[0.16em]";

function Check({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m3.5 8.5 3 3 6-7" />
    </svg>
  );
}

// A paper version of the answer page. The choices are real buttons, so a visitor can feel the one tap.
// A static card (the hero) draws the same choices without buttons. A compact card is smaller.
function QuestionCard({ sample, interactive = true, compact = false }: { sample: Sample; interactive?: boolean; compact?: boolean }) {
  const [pick, setPick] = useState(sample.pick);
  const choice = "flex items-center justify-between gap-3 rounded-2xl border px-4 text-left text-base";
  return (
    <div className={`rounded-[1.75rem] border border-hairline bg-card shadow-[0_30px_60px_-45px_rgba(31,27,22,0.45)] ${compact ? "p-5 sm:p-6" : "p-6 sm:p-8"}`}>
      <p className="text-sm text-walnut">From {sample.from}</p>
      <p className={`mt-3 font-display leading-snug text-ink ${compact ? "text-xl sm:text-2xl" : "text-2xl sm:text-[1.7rem]"}`}>{sample.question}</p>
      <div className={`grid gap-2.5 ${compact ? "mt-5" : "mt-6"}`}>
        {sample.options.map((option, i) => {
          const on = i === pick;
          const mark = (
            <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${on ? "border-card/70" : "border-hairline"}`}>
              {on && <Check className="h-3 w-3" />}
            </span>
          );
          const tone = on ? "border-sage bg-sage text-card" : "border-hairline bg-paper text-ink";
          if (!interactive) return <div key={option} className={`${choice} py-3 ${tone}`}>{option}{mark}</div>;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={on}
              onClick={() => setPick(i)}
              className={`${choice} ${compact ? "py-2.5" : "py-3"} transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sage ${tone} ${on ? "" : "hover:border-sage/50"}`}
            >
              {option}
              {mark}
            </button>
          );
        })}
        <div className={`rounded-2xl border border-dashed border-hairline px-4 text-base text-walnut ${compact ? "py-2.5" : "py-3"}`}>Other…</div>
      </div>
      <p className={`flex items-start gap-2.5 border-t border-hairline text-sm text-walnut ${compact ? "mt-5 pt-4" : "mt-6 pt-5"}`} aria-live={interactive ? "polite" : undefined}>
        <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-sage/10 text-sage"><Check className="h-3 w-3" /></span>
        <span><span className="font-semibold text-ink">Settled: {sample.options[pick]}.</span> You both get a note.</span>
      </p>
    </div>
  );
}

// A tab set (WAI-ARIA tabs pattern): one tab stop, Left and Right arrows move and select, Home and End jump.
function Showcase({ id, tag, title, copy, samples }: { id: string; tag: string; title: string; copy: string; samples: Sample[] }) {
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const last = samples.length - 1;
    const next = { ArrowRight: active === last ? 0 : active + 1, ArrowLeft: active === 0 ? last : active - 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
  }
  return (
    <article className="grid items-center gap-10 py-14 lg:grid-cols-2 lg:gap-16">
      <div>
        <p className={`${label} text-ochre-deep`}>{tag}</p>
        <h3 className="mt-4 font-display text-3xl leading-tight tracking-[-0.01em] text-ink sm:text-4xl">{title}</h3>
        <p className="mt-4 max-w-md text-lg leading-relaxed text-walnut">{copy}</p>
        <div className="mt-7 flex flex-wrap gap-2" role="tablist" aria-label={`${tag} examples`}>
          {samples.map((s, i) => (
            <button
              key={s.tab}
              ref={(el) => { tabs.current[i] = el; }}
              id={`${id}-tab-${i}`}
              type="button"
              role="tab"
              aria-selected={i === active}
              aria-controls={`${id}-panel`}
              tabIndex={i === active ? 0 : -1}
              onClick={() => setActive(i)}
              onKeyDown={onKeyDown}
              className={`rounded-full border px-4 py-2 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sage ${i === active ? "border-ink bg-ink text-paper" : "border-hairline bg-card text-walnut hover:border-sage/50 hover:text-ink"}`}
            >
              {s.tab}
            </button>
          ))}
        </div>
      </div>
      {/* The key resets the tapped choice when the example changes. */}
      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${active}`}>
        <QuestionCard key={samples[active].tab} sample={samples[active]} />
      </div>
    </article>
  );
}

function Trail({ steps, tone }: { steps: string[]; tone: "before" | "after" }) {
  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-2 text-sm">
      {steps.map((step, i) => (
        <li key={step} className="flex items-center gap-2">
          {i > 0 && <span aria-hidden className="text-walnut/60">→</span>}
          <span className={`rounded-full border px-3 py-1 ${tone === "after" ? "border-sage/30 bg-sage/10 font-medium text-sage" : "border-hairline bg-paper text-walnut"}`}>{step}</span>
        </li>
      ))}
    </ol>
  );
}

export default function ClarifyLanding({ sample = CLIENT_WORK_FALLBACK, clarifyHost = false }: { sample?: string; clarifyHost?: boolean }) {
  const [shareStatus, setShareStatus] = useState("");
  const shown = isSampleId(sample) ? sample : CLIENT_WORK_FALLBACK;
  const { hero: heroSample, professionals } = landingSamples(shown);
  // The link carries the card's sample, so the sample page shows the same question even when the visitor
  // follows it before the cookie below is saved.
  const sampleHref = `${SAMPLE_PATH}?${SAMPLE_PARAM}=${encodeURIComponent(shown)}`;
  // A new visitor keeps this sample on later visits. The server drew it, so nothing changes on screen.
  useEffect(() => rememberSample(sample), [sample]);
  // The headline is one H1 in two sentences. The second sentence starts its own line. Only the
  // accent words at the end of the first sentence are green italic.
  const [lead, ...rest] = brand.hero.split(/(?<=\.)\s/);
  const accent = brand.heroAccent && lead.endsWith(brand.heroAccent) ? brand.heroAccent : "";
  const plainLead = accent ? lead.slice(0, -accent.length).trimEnd() : lead;

  async function share() {
    const url = new URL(isClarifyHost(window.location.host) ? "/" : "/clarify", window.location.origin).href;
    try {
      if (navigator.share) await navigator.share({ title: brand.name, text: brand.hero, url });
      else { await navigator.clipboard.writeText(url); setShareStatus("Link copied"); }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setShareStatus(url);
    }
  }

  return (
    <main className="relative min-h-screen bg-paper text-ink selection:bg-sage/20">
      <div aria-hidden className="sunlit pointer-events-none absolute inset-x-0 top-0 h-[720px]" />
      <div className="relative mx-auto max-w-6xl px-5 sm:px-10">
        <header className="flex flex-wrap items-center justify-between gap-3 py-5">
          <a href="#top" className="flex items-center gap-2.5 font-display text-2xl tracking-[-0.01em] text-ink">
            <Mark />
            {brand.name}
          </a>
          <div className="flex items-center gap-5">
            <button type="button" onClick={share} className="text-sm font-medium text-walnut underline-offset-4 transition hover:text-ink hover:underline">
              {shareStatus || "Share"}
            </button>
            <span data-signin><SignInButton variant="nav" theme="light" label="Sign in" /></span>
          </div>
        </header>

        <section id="top" className="grid items-center gap-12 pb-20 pt-8 lg:grid-cols-[1.1fr_0.9fr] lg:pb-24 lg:pt-12">
          <div>
            <p className="inline-flex items-center gap-2.5 rounded-[1.1rem] border border-hairline bg-card px-3.5 py-1.5 text-sm text-walnut sm:rounded-full">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sage" />
              {brand.badge}
            </p>
            {/* Chromium drops the space where the line wraps before the green accent, so the H1 takes its
                accessible name from the plain headline text. */}
            <h1 aria-label={brand.hero} className="mt-6 font-display text-[2.6rem] font-medium leading-[1.04] tracking-[-0.02em] text-ink sm:text-5xl lg:text-[3.4rem]">
              {plainLead}{accent && <>{" "}<em className="whitespace-nowrap text-sage">{accent}</em></>}
              {rest.length > 0 && <>{" "}<br />{rest.join(" ")}</>}
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink">{CLARIFY_DEFINITION}</p>
            <p className="mt-4 max-w-xl text-lg leading-relaxed text-walnut">{subhead}</p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <a href={sampleHref} className={sampleLink}>{tryLabel}</a>
              <Button asChild variant="link" className="h-11 px-0 text-base"><a href="/clarify/start">Get started</a></Button>
              <AnsweredCounter theme="light" label="questions answered" />
            </div>
            <p className="mt-4 text-sm text-walnut">No sign-in to try. You answer one sample question, the way your client would.</p>
          </div>
          {/* A static copy of the visitor's sample card: the same question "See what your client sees" opens.
              public/demos/clarify-try-it.mp4 stays in the repo for a later recording. */}
          <figure className="lg:pl-4">
            <div role="img" aria-label={`Sample question from ${heroSample.from}: ${heroSample.question} Choices: ${heroSample.options.join(", ")}, Other. Settled: ${heroSample.options[heroSample.pick]}.`}>
              <QuestionCard sample={heroSample} interactive={false} />
            </div>
            <figcaption className="px-2 pt-3 text-sm text-walnut">{heroCaption}</figcaption>
          </figure>
        </section>

        <section className="border-t border-hairline py-16 lg:py-20" aria-labelledby="before-after">
          <p className={`${label} text-ochre-deep`}>Before and after</p>
          <h2 id="before-after" className="mt-4 max-w-2xl text-balance font-display text-4xl leading-tight tracking-[-0.015em] text-ink sm:text-5xl">The thread never starts.</h2>
          <div className="mt-10 grid gap-5 md:grid-cols-2">
            <div className="flex flex-col rounded-[1.75rem] border border-hairline bg-oat p-7 sm:p-9">
              <p className={`${label} text-walnut`}>{brand.before.label}</p>
              <p className="mt-5 flex-1 font-display text-2xl leading-snug text-ink/80 sm:text-[1.7rem]">{brand.before.body}</p>
              <div className="mt-8"><Trail tone="before" steps={["A text", "A longer email", "A call", "Ask again"]} /></div>
            </div>
            <div className="flex flex-col rounded-[1.75rem] border border-sage/30 bg-card p-7 shadow-[0_30px_60px_-45px_rgba(43,91,76,0.5)] sm:p-9">
              <p className={`${label} text-sage`}>{brand.after.label}</p>
              <p className="mt-5 flex-1 font-display text-2xl leading-snug text-ink sm:text-[1.7rem]">{brand.after.body}</p>
              <div className="mt-8"><Trail tone="after" steps={["One link", "One tap", "A note for you both"]} /></div>
            </div>
          </div>
        </section>

        <section className="border-t border-hairline py-16 lg:py-20" aria-labelledby="how-it-works">
          <h2 id="how-it-works" className="max-w-2xl text-balance font-display text-4xl leading-tight tracking-[-0.015em] text-ink sm:text-5xl">Easy to ask, easier to answer</h2>
          <ol className="mt-10 grid gap-10 md:grid-cols-3 md:gap-8">
            {brand.pillars.map((pillar, i) => (
              <li key={pillar.title} className="border-t border-hairline pt-6">
                <span className="font-display text-4xl italic text-ochre" aria-hidden>{i + 1}</span>
                <h3 className="mt-3 font-display text-2xl tracking-[-0.01em] text-ink">{pillar.title}</h3>
                <p className="mt-3 leading-relaxed text-walnut">{pillar.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="border-t border-hairline pt-16 lg:pt-20" aria-labelledby="built-for">
          <p className={`${label} text-ochre-deep`}>Who it&apos;s for</p>
          <h2 id="built-for" className="mt-4 max-w-2xl text-balance font-display text-4xl leading-tight tracking-[-0.015em] text-ink sm:text-5xl">For work that waits on a client&apos;s answer.</h2>
          <div className="divide-y divide-hairline">
            <Showcase
              id="client-work"
              tag="Client work"
              title="One warm link instead of the intake form."
              copy="Architects, consultants, accountants and designers send it for the one decision that's holding up the job."
              samples={professionals}
            />
            {/* Family use is secondary: one card, no tabs, and a smaller block than client work. */}
            <article className="grid items-center gap-8 py-12 md:grid-cols-[1fr_minmax(0,24rem)] md:gap-12">
              <div>
                <p className={`${label} text-ochre-deep`}>Also at home</p>
                <h3 className="mt-3 font-display text-2xl leading-tight tracking-[-0.01em] text-ink sm:text-3xl">Zero homework for the people you love.</h3>
                <p className="mt-3 max-w-md leading-relaxed text-walnut">Dinner plans, holiday gifts, travel details. They tap a choice and get on with their day.</p>
              </div>
              <QuestionCard sample={family} compact />
            </article>
          </div>
        </section>

        <section className="border-t border-hairline py-16 lg:py-20" aria-labelledby="channels">
          <p className={`${label} text-ochre-deep`}>Where it reaches your client</p>
          <h2 id="channels" className="mt-4 max-w-2xl text-balance font-display text-4xl leading-tight tracking-[-0.015em] text-ink sm:text-5xl">A web link today. Their favorite inbox next.</h2>
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {channels.map((c) => (
              <li key={c.name} className={`rounded-3xl border p-5 ${c.live ? "border-sage/30 bg-card" : "border-hairline bg-oat/60"}`}>
                <p className={`inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] ${c.live ? "text-sage" : "text-walnut"}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${c.live ? "bg-sage" : "bg-walnut/40"}`} />
                  {c.live ? "Live now" : "Coming next"}
                </p>
                <p className="mt-3 font-display text-xl text-ink">{c.name}</p>
                <p className="mt-1.5 text-sm leading-relaxed text-walnut">{c.note}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="border-t border-hairline py-16 lg:py-20" aria-labelledby="questions">
          <h2 id="questions" className="max-w-2xl text-balance font-display text-4xl leading-tight tracking-[-0.015em] text-ink sm:text-5xl">Questions</h2>
          <dl className="mt-10 grid gap-8 md:grid-cols-2">
            {CLARIFY_FAQ.map((item) => (
              <div key={item.q}>
                <dt>
                  <h3 className="font-display text-2xl tracking-[-0.01em] text-ink">{item.q}</h3>
                </dt>
                <dd className="mt-3 leading-relaxed text-walnut">{item.a}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="pb-20">
          <div className="rounded-[2rem] border border-hairline bg-oat px-6 py-16 text-center sm:px-12">
            <h2 className="mx-auto max-w-2xl text-balance font-display text-4xl leading-tight tracking-[-0.015em] text-ink sm:text-5xl">
              Ask the way you&apos;d want to be asked.
            </h2>
            <p className="mx-auto mt-4 max-w-md text-lg text-walnut">See it from your client&apos;s side first. One sample question, no sign-in.</p>
            <div className="mt-8 flex flex-wrap items-start justify-center gap-3">
              <a href={sampleHref} className={sampleLink}>{tryLabel}</a>
              <span data-signin><SignInButton variant="hero" theme="light" label="Sign in to ask your own" /></span>
            </div>
          </div>
        </section>

        <footer className="flex flex-col items-start justify-between gap-3 border-t border-hairline py-7 text-sm text-walnut sm:flex-row sm:items-center">
          <p>{brand.name} · A polite way to ask</p>
          {/* On pleaseclarify.* the open-source core lives on another domain, and / is this page. */}
          <a href={clarifyHost ? `${GRILL_ORIGIN}/` : "/"} className="text-xs underline-offset-4 hover:underline">← Open-source developer core: Grill Them</a>
        </footer>
      </div>
    </main>
  );
}
