// The rules of the answer page that do not depend on a product. No React here, so the tests import it directly.
import type { BrandVariant } from "@/lib/cloud/brand";
import type { QuestionSpec } from "@/lib/core/types";

// What the status API says about one answer link.
export type Info = {
  request_id?: string;
  status: "pending" | "answered" | "expired" | string;
  asker?: string;
  question?: string;
  context?: string | null;
  options?: string[] | null;
  // Multi-question grills. A legacy grill has only question + options.
  questions?: QuestionSpec[] | null;
  expires_at?: string;
  // The brand the Clarification was created under. An older deployment of the status API leaves it out
  // of an answered and of an expired reply.
  brand_variant?: string;
  error?: string;
};

// The tab title and the browser color of an answer link, before and after its brand is known.
export const NEUTRAL_TITLE = "Answer link";
export const NEUTRAL_THEME = "#ffffff";
export const BRAND_TITLE: Record<BrandVariant, string> = {
  "grill-them": "A quick question for you",
  "please-clarify": "A question for you",
};

// The brand that a valid reply names. A missing, empty or unknown value is no brand, and the page stays
// neutral. The host, an earlier link and a signed-in account never stand in for it.
export function knownBrand(value: unknown): BrandVariant | null {
  return value === "grill-them" || value === "please-clarify" ? value : null;
}

// A link with no id or no token proves nothing, so the page does not ask the server about it.
export function hasCredentials(id: string, t: string): boolean {
  return Boolean(id.trim() && t.trim());
}

// One read of an answer link.
// - ready: the reply is for this link and says that the Clarification is waiting, answered or expired.
// - unavailable: the link cannot be opened. A missing token, a wrong token and an id with no record all
//   end here, so the page shows one screen for them and tells nothing about the record.
// - failed: the read itself did not work. The page offers to try again.
export type Read = { kind: "ready"; info: Info } | { kind: "unavailable" } | { kind: "failed" };

const STATES = new Set(["pending", "answered", "expired"]);
// A status that says "later", not "no".
const TRY_LATER = new Set([408, 425, 429]);

export function readReply(httpStatus: number, body: unknown): Read {
  if (httpStatus >= 500 || TRY_LATER.has(httpStatus)) return { kind: "failed" };
  if (httpStatus < 200 || httpStatus >= 300) return { kind: "unavailable" };
  // A good status with a body that is not a JSON object comes from something between the page and the API.
  if (!body || typeof body !== "object" || Array.isArray(body)) return { kind: "failed" };
  const info = body as Info;
  return typeof info.status === "string" && STATES.has(info.status) ? { kind: "ready", info } : { kind: "unavailable" };
}
