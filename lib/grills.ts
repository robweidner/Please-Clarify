import { normalizeQuestions, type AnswersMap, type QuestionSpec } from "@/lib/core/types";

// Row shape a signed-in user can read (owner RLS on public.grills): the grills they sent and the grills sent to them.
// The second group of fields is optional so a row can be shown the moment it is created, before the first poll.
export type Grill = {
  id: string; recipient: string | null; question: string; status: string; expires_at: string | null;
  answer: string | null; answered_by: string | null; created_at: string; answered_at: string | null;
  asker?: string | null; context?: string | null; options?: string[] | null;
  questions?: QuestionSpec[] | null; answers?: AnswersMap | null;
  parent_grill_id?: string | null; buddy_id?: string | null;
  asker_user_id?: string | null; recipient_user_id?: string | null; source?: string | null;
  brand_variant?: "grill-them" | "please-clarify";
};

export const GRILL_COLUMNS =
  "id,asker,recipient,question,context,options,status,expires_at,answer,answered_by,created_at,answered_at,questions,answers,parent_grill_id,buddy_id,asker_user_id,recipient_user_id,source";

export type GrillState = "pending" | "answered" | "expired";

export const isExpired = (g: Grill) =>
  g.status === "expired" || (g.status === "pending" && !!g.expires_at && new Date(g.expires_at) < new Date());

export const stateOf = (g: Grill): GrillState => (g.status === "answered" ? "answered" : isExpired(g) ? "expired" : "pending");

// "3:42 PM" today, "Dec 9, 3:42 PM" otherwise. Empty string when the timestamp is missing or unreadable.
export function timeLabel(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString([], { month: "short", day: "numeric" })}, ${time}`;
}

// One question or several, legacy or new: always a QuestionSpec[].
export const questionsOf = (g: Grill): QuestionSpec[] => normalizeQuestions({ question: g.question, options: g.options, questions: g.questions });

export const questionCount = (g: Grill): number => (Array.isArray(g.questions) && g.questions.length > 1 ? g.questions.length : 1);

// The question as it reads in a share message: the first prompt, plus a count when there are more.
export function shareQuestion(g: Grill): string {
  const more = questionCount(g) - 1;
  return more > 0 ? `${g.question} (+${more} more)` : g.question;
}

export const isSent = (g: Grill, userId: string) => g.asker_user_id === userId;
export const isIncoming = (g: Grill, userId: string) => g.recipient_user_id === userId;

// Server rows end in "+00:00" and rows made in the browser end in "Z", so compare instants, not strings.
const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) || 0 : 0);
const byCreated = (a: Grill, b: Grill) => ms(a.created_at) - ms(b.created_at);

// Inbox order: what still needs an answer first (newest on top), then everything already settled.
export function sortInbox(grills: Grill[]): Grill[] {
  const rank = (g: Grill) => (stateOf(g) === "pending" ? 0 : 1);
  return [...grills].sort((a, b) => rank(a) - rank(b) || byCreated(b, a));
}

// A grill and every follow-up under it (parent_grill_id), oldest first.
export type Thread = { id: string; grills: Grill[]; latest: number };

// Groups grills into threads. A follow-up whose parent is not in the list starts its own thread.
// Threads come back with the most recent activity first.
export function threadsOf(grills: Grill[]): Thread[] {
  const byId = new Map(grills.map((g) => [g.id, g]));
  const rootOf = (g: Grill): string => {
    const walked = new Set([g.id]);
    let cur = g;
    while (cur.parent_grill_id) {
      const parent = byId.get(cur.parent_grill_id);
      if (!parent || walked.has(parent.id)) break; // missing parent, or a loop that should never exist
      walked.add(parent.id);
      cur = parent;
    }
    return cur.id;
  };
  const groups = new Map<string, Grill[]>();
  for (const g of grills) {
    const root = rootOf(g);
    const list = groups.get(root);
    if (list) list.push(g); else groups.set(root, [g]);
  }
  return [...groups]
    .map(([id, list]) => {
      list.sort(byCreated);
      const latest = list.reduce((max, g) => Math.max(max, ms(g.created_at), ms(g.answered_at)), 0);
      return { id, grills: list, latest };
    })
    .sort((a, b) => b.latest - a.latest);
}
