import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { NEUTRAL_THEME, NEUTRAL_TITLE } from "@/lib/answer-link";
import { reviewOpen, reviewState } from "../states";
import ReviewScreen from "./ReviewScreen";

// Review screens for the answer page: /a/review/<state>, with made-up content. Each one draws the real
// page for one state of an answer link, so a person can check a screen that is hard to reach by hand.
// With no ?brand= the screen is the neutral one. ?brand=please-clarify or ?brand=grill-them shows what a
// valid reply with that brand gets. reviewOpen in ../states says where these screens are open. Every
// other server answers 404 here, before it reads the address.
export const metadata: Metadata = { title: { absolute: NEUTRAL_TITLE }, robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: NEUTRAL_THEME };
export const dynamic = "force-dynamic";

export default async function ReviewPage({ params, searchParams }: {
  params: Promise<{ state: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!reviewOpen()) notFound();
  const [{ state: raw }, query] = await Promise.all([params, searchParams]);
  const state = reviewState(raw);
  if (!state) notFound();
  const brand = Array.isArray(query.brand) ? query.brand[0] : query.brand;
  return <ReviewScreen key={JSON.stringify([state, brand])} state={state} brand={brand} />;
}
