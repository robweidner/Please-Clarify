// The review screens of the answer page: one fixed, made-up state of an answer link for each name.
// They exist so that a person can look at every screen without a real Clarification. No React here.
import type { Info } from "@/lib/answer-link";

export const REVIEW_STATES = ["loading", "unavailable", "read-failure", "question", "questions", "sent", "answered", "expired"] as const;
export type ReviewState = (typeof REVIEW_STATES)[number];

export function reviewState(value: string): ReviewState | null {
  return (REVIEW_STATES as readonly string[]).includes(value) ? (value as ReviewState) : null;
}

// The review screens are closed unless the server shows that it is not a production one. They are open
// in two cases only: a Vercel preview deployment (VERCEL_ENV is "preview"), and a development server
// (NODE_ENV has a value that is not "production"). A production build answers 404 on every other host,
// and so does a server that names no environment. Next.js writes NODE_ENV into a build, so a production
// build cannot get the development case from its environment.
export type ReviewEnv = { VERCEL_ENV?: string; NODE_ENV?: string };

export function reviewOpen(env: ReviewEnv = { VERCEL_ENV: process.env.VERCEL_ENV, NODE_ENV: process.env.NODE_ENV }): boolean {
  if (env.VERCEL_ENV === "production") return false;
  if (env.VERCEL_ENV === "preview") return true;
  return Boolean(env.NODE_ENV) && env.NODE_ENV !== "production";
}

const DAY = { id: "day", header: "Day", prompt: "Which day works for our first call?", allowOther: true, options: [{ label: "Tuesday" }, { label: "Thursday" }, { label: "Friday" }] };
const LENGTH = { id: "length", header: "Length", prompt: "How long should the call be?", allowOther: false, options: [{ label: "15 minutes" }, { label: "30 minutes" }] };

// The made-up reply behind a review screen, or null for a screen with no reply (loading, unavailable,
// read failure). `brand` is what the reply names: nothing for the neutral screens.
export function reviewInfo(state: ReviewState, brand?: string): Info | null {
  if (state === "loading" || state === "unavailable" || state === "read-failure") return null;
  const status = state === "answered" || state === "expired" ? state : "pending";
  const base: Info = { request_id: "review", status, ...(brand ? { brand_variant: brand } : {}) };
  if (status !== "pending") return base;
  return { ...base, asker: "Sample sender", questions: state === "questions" ? [DAY, LENGTH] : [DAY] };
}
