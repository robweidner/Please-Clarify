"use client";
import { Fragment, useEffect, useRef } from "react";
import { BRANDS, trackBrandEvent, type BrandVariant } from "@/lib/cloud/brand";
import ClarifyLanding from "@/components/ClarifyLanding";
import SignInButton from "@/components/SignInButton";
import TryItButton from "@/components/TryItButton";
import AnsweredCounter from "@/components/AnsweredCounter";
import ShareButton from "@/components/ShareButton";
const REPO = "https://github.com/robweidner/grill-them";

const steps = [
  {
    n: "01",
    title: "Your agent asks",
    body: "Your agent, or you, sends 1 to 5 questions through a single MCP tool call. Your context goes with them.",
  },
  {
    n: "02",
    title: "The right person gets pinged",
    body: "They get clickable cards in the harness they already use, or a private 1-tap link. Planned: their own AI can draft the reply for them to approve.",
  },
  {
    n: "03",
    title: "The answer flows back",
    body: "The approved answer returns to the agent that was waiting. Your Outbox and their Inbox both update.",
  },
];

type UseCase = { tag: string; title: string; before: string; demo: string; caption: string; flow: string[]; live: string[]; next: string[] };

const useCases: UseCase[] = [
  {
    tag: "Personal",
    demo: "personal-demo",
    caption: "Simulated walkthrough. The 1-tap answer link and the answered alert are live.",
    title: "Christmas gifts and dinner plans, without the homework.",
    before: "Stop texting “What do you want?” and handing your friends homework.",
    flow: [
      "Your AI asks one sharp question: “Cozy, useful, or a splurge?”",
      "Their AI (planned), or a 1-tap phone link, suggests thoughtful answers in context",
      "They tap once",
      "Your AI picks up where it left off and books, buys, or plans",
    ],
    live: [
      "1–5 stepped multi-question cards",
      "Connected Grilling Buddies & thread history",
      "AI Pre-Grill drafting",
      "1-tap answer link, no sign-in",
    ],
    next: ["Custom domains for your answer links"],
  },
  {
    tag: "Work",
    demo: "work-demo",
    caption: "Simulated walkthrough. The Slack in-channel app and the Linear auto-handoff are coming next.",
    title: "Vague request in, ready-to-build ticket out.",
    before: "“Can we add invites?” lands in Slack. Your agent stalls. Nobody owns the follow-up.",
    flow: [
      "Grill Them asks the requester the questions the build actually needs",
      "Answers are collected where the team already talks",
      "Ends as a clean, ready-to-build Linear ticket",
      "Consultants and agencies: replace intake forms and the first discovery call with “Answer with my AI” (planned)",
    ],
    live: [
      "Inbox & Outbox (in-app answering + Realtime/email alerts)",
      "Per-user gt_live_... API keys",
      "Any agent asks via one MCP tool call",
      "Webhook wakes their bot (e.g. Grok)",
    ],
    next: ["Slack in-channel app", "Linear auto-handoff", "Custom domains"],
  },
];

// The same loop runs two ways: a one-line summary, then the steps, in the use-case section.
const modes = [
  {
    tag: "Agent ↔ Agent",
    line: "Your AI asks over MCP. A webhook wakes their AI. Planned: they approve its reply in one tap.",
    steps: [
      "Your AI calls the Grill Them MCP tool with its own context",
      "A webhook wakes their AI or bot",
      "Their AI drafts the reply from their context (planned)",
      "They approve in one tap (planned)",
      "Your AI picks up where it left off, and both inboxes update",
    ],
  },
  {
    tag: "Person ↔ Person",
    line: "Build a grill in the web app and text one 5-second link. No login for them, and you get pinged when they answer.",
    steps: [
      "Build a grill of 1 to 5 cards in the web app, or let AI Pre-Grill draft it",
      "Share one friendly 5-second link by text or Slack",
      "They tap an answer on their phone, no login",
      "Your Outbox updates and you get a Realtime or email alert",
    ],
  },
];

const stack = [
  { title: "Postgres + locked RLS", body: "RLS on, no client policies. Askers read only their own grills; everything else goes through the service role." },
  { title: "5 Edge Functions", body: "grill, answer, status, mcp and preview handle questions, replies, delivery and public previews." },
  { title: "Supabase Auth", body: "Google sign-in for askers. Recipients never need an account." },
  { title: "Streamable HTTP MCP", body: "Any agent plugs in and asks with one tool call, using its own gt_live_... key." },
];

// The six MIT harness adapters in lib/core/adapters. Each one keeps the options clickable and keeps "Other".
const adapters = [
  { name: "MCP Elicitation", ui: "Form elicitation with enum schemas" },
  { name: "Claude Code", ui: "AskUserQuestion cards" },
  { name: "Codex", ui: "request_user_input cards" },
  { name: "Grok Bot", ui: "Button card payload and prompt" },
  { name: "Slack Block Kit", ui: "Message buttons or a modal" },
  { name: "Web", ui: "Stepped cards on the answer page" },
];

// Brand copy marks inline code with backticks.
function Rich({ text }: { text: string }) {
  return <>{text.split("`").map((part, i) => i % 2 ? <code key={i} className="rounded bg-white/10 px-1.5 py-0.5 text-[0.9em] text-white/90">{part}</code> : <Fragment key={i}>{part}</Fragment>)}</>;
}

function Logo() {
  return (
    <a href="#" className="flex items-center gap-2 font-semibold tracking-tight">
      <span className="grid h-8 w-8 place-items-center rounded-lg bg-fire text-sm shadow-[0_0_24px_rgba(255,106,26,0.6)]">
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="white" aria-hidden="true">
          <path d="M12 2c.6 3.2-.7 5-2.2 6.6C8.2 10.3 7 12 7 14.5A5 5 0 0 0 12 22a5 5 0 0 0 5-7.5c-.6 1-1.5 1.6-2.4 1.6 1-2.6.2-5.4-2.6-7.1.8-2.3.6-4.6 0-7Z" />
        </svg>
      </span>
      Grill Them
    </a>
  );
}

// Clips come from scripts/record-demos.mjs. Muted and inline so phones autoplay them; the poster covers the load.
function Demo({ name, label, poster = name }: { name: string; label: string; poster?: string }) {
  return (
    <video
      autoPlay
      loop
      muted
      playsInline
      controls
      preload="metadata"
      poster={`/demos/${poster}.jpg`}
      aria-label={label}
      className="aspect-video w-full rounded-xl border border-white/10 bg-black"
    >
      <source src={`/demos/${name}.mp4`} type="video/mp4" />
    </video>
  );
}

function ChatCard() {
  return (
    <div className="glow-card relative rounded-2xl border border-white/10 bg-[#141110]/90 p-4 backdrop-blur sm:p-5">
      <div className="mb-4 flex items-center justify-between border-b border-white/5 pb-3">
        <div className="flex items-center gap-2 text-xs text-white/60">
          <span className="pulse-dot h-2 w-2 rounded-full bg-ember" />
          grill #042 · multiplayer grill (planned) · 1–5 clickable cards
        </div>
        <span className="rounded-full border border-ember/30 bg-ember/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-heat">
          Example
        </span>
      </div>

      <div className="rise rise-4 space-y-4">
        <div className="flex gap-3">
          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/10 text-[11px] font-semibold text-white/80">AI</div>
          <div className="max-w-[85%]">
            <p className="mb-1 text-[11px] text-white/40">Your agent · stalled on "build the invite flow"</p>
            <div className="rounded-2xl rounded-tl-sm bg-white/[0.06] px-4 py-3 text-sm leading-relaxed text-white/90">
              Quick one for the product owner: should invited users get access right away, or wait for admin approval?
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
              <span className="rounded-full border border-white/15 px-2.5 py-1 text-white/60">Right away</span>
              <span className="rounded-full border border-ember/60 bg-ember/15 px-2.5 py-1 font-medium text-heat">✓ Wait for admin approval</span>
              <span className="rounded-full border border-dashed border-white/20 px-2.5 py-1 text-white/50">Other…</span>
            </div>
          </div>
        </div>

        <div className="rise rise-5 ml-auto flex max-w-[88%] flex-row-reverse gap-3">
          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-fire text-[11px] font-semibold text-white">PO</div>
          <div>
            <p className="mb-1 text-right text-[11px] text-white/40">Product owner · approved their AI&apos;s draft in one tap (planned)</p>
            <div className="rounded-2xl rounded-tr-sm bg-fire px-4 py-3 text-sm leading-relaxed text-white shadow-[0_10px_40px_-12px_rgba(255,77,31,0.8)]">
              Wait for admin approval. Admins get an email when someone new joins.
            </div>
          </div>
        </div>

        <div className="rise rise-6 flex gap-3">
          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/10 text-[11px] font-semibold text-white/80">AI</div>
          <div className="max-w-[85%]">
            <p className="mb-1 text-[11px] text-white/40">Your agent · back to work</p>
            <div className="flex items-center gap-2 rounded-2xl rounded-tl-sm bg-white/[0.06] px-4 py-3 text-sm text-white/80">
              <span className="text-heat">✓</span> Got it. Building the approval step
              <span className="ml-1 flex gap-1">
                <span className="dot h-1.5 w-1.5 rounded-full bg-heat" />
                <span className="dot h-1.5 w-1.5 rounded-full bg-heat" />
                <span className="dot h-1.5 w-1.5 rounded-full bg-heat" />
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// `sample` is the Please Clarify visitor's sample question and `clarifyHost` says the request came to a
// pleaseclarify.* host. The Grill Them page uses neither.
export default function BrandLanding({ variant, sample, clarifyHost }: { variant: BrandVariant; sample?: string; clarifyHost?: boolean }) {
  const lastView = useRef<BrandVariant | null>(null);
  useEffect(() => {
    if (lastView.current !== variant) trackBrandEvent(variant, "page_view");
    lastView.current = variant;
  }, [variant]);
  return <div data-brand={variant} onClickCapture={event => {
    if (event.target instanceof Element && event.target.closest("[data-signin] button")) trackBrandEvent(variant, "signup");
  }}>{variant === "please-clarify" ? <ClarifyLanding sample={sample} clarifyHost={clarifyHost} /> : <GrillLanding />}</div>;
}

function GrillLanding() {
  const brand = BRANDS["grill-them"];
  return (
    <main className="relative">
      {/* background */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-[900px] overflow-hidden">
        <div className="grid-bg absolute inset-0" />
        <div className="flicker absolute left-1/2 top-[-260px] h-[640px] w-[900px] rounded-full bg-[radial-gradient(closest-side,rgba(255,106,26,0.45),rgba(225,29,46,0.18),transparent)] blur-2xl" />
      </div>

      {/* nav */}
      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Logo />
        <nav className="hidden items-center gap-7 text-sm text-white/60 md:flex">
          <a href="#bottleneck" className="transition hover:text-white">Why</a>
          <a href="#uses" className="transition hover:text-white">Use cases</a>
          <a href="#how" className="transition hover:text-white">How it works</a>
          <a href="#stack" className="transition hover:text-white">Open core</a>
        </nav>
        <div className="flex items-center gap-3">
          <ShareButton className="hidden sm:block" />
          <span data-signin><SignInButton variant="nav" /></span>
        </div>
      </header>

      {/* hero */}
      <section className="relative z-10 mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-8 sm:px-8 lg:grid-cols-[1.1fr_1fr] lg:pt-10">
        <div>
          {/* Each part stays whole, so the badge wraps at a separator and never mid-phrase. */}
          <p className="rise flex items-start gap-2.5 text-[11px] font-medium uppercase leading-relaxed tracking-[0.16em] text-heat">
            <span className="pulse-dot mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-ember" />
            <span className="text-balance">
              {brand.badge.split(" · ").map((part, i, parts) => (
                <Fragment key={part}><span className="whitespace-nowrap">{part}{i < parts.length - 1 && " ·"}</span>{" "}</Fragment>
              ))}
            </span>
          </p>
          <h1 className="rise rise-1 mt-5 text-[2.6rem] font-bold leading-[1.04] tracking-tight sm:text-5xl lg:text-[3.2rem]">
            Stop being the <span className="text-fire xl:whitespace-nowrap">copy-paste bottleneck</span> between two AIs.
          </h1>
          <p className="rise rise-2 mt-5 max-w-xl text-lg leading-relaxed text-white/65">{brand.description}</p>
          {/* Keep this row high: Try it must stay above the fold on a 1280x720 screen. */}
          <div className="rise rise-3 mt-7 flex flex-wrap items-center gap-3">
            <TryItButton variant="grill-them" />
            <AnsweredCounter />
            <ShareButton />
          </div>
          <p className="rise rise-3 mt-4 text-sm text-white/45">
            No sign-in to try. You&apos;ll answer a real grill from Rob&apos;s AI on your phone or laptop.
          </p>
          <p className="rise rise-3 mt-5 text-sm text-white/50">
            Built-in <code className="text-white/70">/grill-me</code> grills you. <span className="text-white/85">Grill Them grills them.</span>
          </p>
        </div>
        <div className="rise rise-3">
          <ChatCard />
        </div>
      </section>

      {/* the copy-paste bottleneck: before, after and the three pillars */}
      <section id="bottleneck" className="relative z-10 mx-auto max-w-6xl px-5 py-20 sm:px-8">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-heat">Before and after</p>
        <h2 className="mt-3 max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl">The Copy-Paste Bottleneck</h2>
        <div className="mt-8 grid gap-5 md:grid-cols-2">
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-7">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-white/45">Before · {brand.before.label}</p>
            <p className="mt-4 text-xl leading-relaxed text-white/70">{brand.before.body}</p>
            <ol className="mt-6 flex flex-wrap items-center gap-2 text-xs text-white/50">
              {["Claude asks", "You paste", "You wait", "You paste back"].map((step, i) => (
                <li key={step} className="flex items-center gap-2">
                  {i > 0 && <span aria-hidden className="text-white/25">→</span>}
                  <span className="rounded-full border border-white/10 px-2.5 py-1">{step}</span>
                </li>
              ))}
            </ol>
          </div>
          <div className="glow-card rounded-2xl border border-ember/30 bg-[#141110] p-7">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-heat">After · {brand.after.label}</p>
            <p className="mt-4 text-xl leading-relaxed text-white/90">{brand.after.body}</p>
            <ol className="mt-6 flex flex-wrap items-center gap-2 text-xs text-heat">
              {["Agent asks", "Their agent drafts (planned)", "One tap", "Agent continues"].map((step, i) => (
                <li key={step} className="flex items-center gap-2">
                  {i > 0 && <span aria-hidden className="text-ember/50">→</span>}
                  <span className="rounded-full border border-ember/30 bg-ember/10 px-2.5 py-1">{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
        <div className="mt-5 grid gap-5 md:grid-cols-3">
          {brand.pillars.map((pillar, i) => (
            <div key={pillar.title} className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
              <span className="text-fire text-3xl font-bold">0{i + 1}</span>
              <h3 className="mt-4 text-xl font-semibold leading-snug">{pillar.title}</h3>
              {pillar.kicker && <p className="mt-1 text-sm font-medium text-heat">{pillar.kicker}</p>}
              <p className="mt-3 leading-relaxed text-white/60"><Rich text={pillar.body} /></p>
            </div>
          ))}
        </div>
      </section>

      {/* use cases */}
      <section id="uses" className="relative z-10 mx-auto max-w-6xl px-5 py-20 sm:px-8">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-heat">Use cases</p>
        <h2 className="mt-3 max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl">One loop. Home and work.</h2>
        <p className="mt-3 max-w-2xl text-lg text-white/60">It works agent to agent. It works just as well person to person.</p>
        <div className="mt-8 grid gap-5 md:grid-cols-2">
          {modes.map((m) => (
            <div key={m.tag} className="rounded-2xl border border-ember/25 bg-white/[0.03] p-6">
              <p className="text-sm font-semibold uppercase tracking-wider text-heat">{m.tag}</p>
              <p className="mt-2 text-sm leading-snug text-white/55">{m.line}</p>
              <ol className="mt-4 space-y-2">
                {m.steps.map((s, n) => (
                  <li key={s} className="flex items-start gap-3 text-white/85">
                    <span className="text-fire mt-0.5 w-5 shrink-0 text-sm font-bold">{n + 1}</span>
                    {s}
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
        <div className="mt-5 grid gap-5">
          {useCases.map((u, i) => (
            <article key={u.tag} className="relative flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#141110] p-7">
              <div
                aria-hidden
                className="absolute -right-16 -top-16 h-48 w-48 rounded-full blur-3xl"
                style={{ background: i === 0 ? "rgba(255,179,71,0.22)" : "rgba(225,29,46,0.28)" }}
              />
              <div className="relative flex flex-1 flex-col">
                <span className="w-fit rounded-full border border-white/15 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wider text-white/60">{u.tag}</span>
                <h3 className="mt-4 text-2xl font-bold leading-snug">{u.title}</h3>
                <p className="mt-2 text-white/55">{u.before}</p>
                <figure className="mt-5">
                  <Demo name={u.demo} label={`${u.tag} use case demo`} />
                  <figcaption className="mt-2 text-xs text-white/45">{u.caption}</figcaption>
                </figure>
                <ol className="mt-5 space-y-2.5">
                  {u.flow.map((p, n) => (
                    <li key={p} className="flex items-start gap-3 text-white/85">
                      <span className="text-fire mt-0.5 w-5 shrink-0 text-sm font-bold">{n + 1}</span>
                      {p}
                    </li>
                  ))}
                </ol>
                <div className="mt-6 grid gap-4 border-t border-white/10 pt-5 sm:grid-cols-2">
                  <div>
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Live now
                    </p>
                    <ul className="mt-2 space-y-1.5 text-sm text-white/70">
                      {u.live.map((x) => <li key={x}>{x}</li>)}
                    </ul>
                  </div>
                  <div>
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/45">
                      <span className="h-1.5 w-1.5 rounded-full bg-white/30" /> Coming next
                    </p>
                    <ul className="mt-2 space-y-1.5 text-sm text-white/50">
                      {u.next.map((x) => <li key={x}>{x}</li>)}
                    </ul>
                  </div>
                </div>
              </div>
            </article>
          ))}
          <article className="grid items-center gap-6 rounded-2xl border border-emerald-400/25 bg-[#141110] p-7 lg:grid-cols-[1.5fr_1fr]">
            <Demo name="live-try-it" label="Recording of the live Try It flow" />
            <div>
              <span className="w-fit rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wider text-emerald-200">Real recording</span>
              <h3 className="mt-4 text-2xl font-bold leading-snug">The live Try It, start to finish.</h3>
              <p className="mt-2 text-white/55">
                This one is not simulated. It is this site, recorded while a visitor taps Try it now, answers a real grill, and gets the confirmation.
              </p>
              <div className="mt-5"><TryItButton /></div>
            </div>
          </article>
        </div>
      </section>

      {/* how it works */}
      <section id="how" className="relative z-10 mx-auto max-w-6xl px-5 py-20 sm:px-8">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-heat">How it works</p>
        <h2 className="mt-3 max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl">Three steps. Zero babysitting.</h2>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {steps.map((s) => (
            <div
              key={s.n}
              className="group rounded-2xl border border-white/10 bg-white/[0.03] p-6 transition hover:-translate-y-1 hover:border-ember/40 hover:bg-white/[0.05]"
            >
              <span className="text-fire text-3xl font-bold">{s.n}</span>
              <h3 className="mt-4 text-xl font-semibold">{s.title}</h3>
              <p className="mt-2 leading-relaxed text-white/60">{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* open core: the six harness adapters, then the stack under them */}
      <section id="stack" className="relative z-10 mx-auto max-w-6xl px-5 py-20 sm:px-8">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-heat">Open core · MIT protocol</p>
        <h2 className="mt-3 max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl">One grill, six harnesses.</h2>
        <p className="mt-3 max-w-2xl text-lg text-white/60">
          Each adapter turns the same question list into the native cards of one harness, and every card keeps its options clickable and an &quot;Other&quot; choice.
        </p>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {adapters.map((a) => (
            <li key={a.name} className="rounded-xl border border-ember/25 bg-white/[0.03] px-5 py-4">
              <p className="font-semibold">{a.name}</p>
              <p className="mt-1 text-sm text-white/55">{a.ui}</p>
            </li>
          ))}
        </ul>
        <p className="mt-12 text-xs font-medium uppercase tracking-[0.18em] text-heat">Built on Supabase and MCP</p>
        <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {stack.map((s) => (
            <div key={s.title} className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
              <h3 className="text-lg font-semibold">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-white/60">{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* final cta */}
      <section className="relative z-10 mx-auto max-w-6xl px-5 py-20 sm:px-8">
        <div className="relative overflow-hidden rounded-3xl border border-ember/25 bg-[#141110] px-6 py-16 text-center">
          <div aria-hidden className="absolute inset-x-0 bottom-[-60%] h-[120%] bg-[radial-gradient(closest-side,rgba(255,77,31,0.35),transparent)]" />
          <div className="relative flex flex-col items-center">
            <h2 className="text-4xl font-bold tracking-tight sm:text-5xl">
              Your agent is waiting.
              <br />
              <span className="text-fire">Go grill them.</span>
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-white/60">Feel the loop yourself. It takes five seconds.</p>
            <div className="mt-8 flex flex-wrap items-start justify-center gap-3">
              <TryItButton variant="grill-them" />
              <ShareButton className="px-6 py-3 text-base" />
            </div>
          </div>
        </div>
      </section>

      <footer className="relative z-10 border-t border-white/5">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-5 py-8 text-sm text-white/45 sm:flex-row sm:px-8">
          <p>Open-core asynchronous agentic clarification (MIT)</p>
          <div className="flex shrink-0 items-center gap-5">
            <a href="/clarify" className="transition hover:text-white">Please Clarify (hosted)</a>
            <a href="/app" className="transition hover:text-white">App</a>
            <a href={REPO} target="_blank" rel="noreferrer" className="transition hover:text-white">GitHub</a>
          </div>
        </div>
      </footer>
    </main>
  );
}
