import { isReplyId } from "@/lib/clarify/reply-return";
import { stateOf, type Grill } from "@/lib/grills";

export const REPLY_VIEWS = ["answered", "waiting", "closed"] as const;
export type ReplyView = typeof REPLY_VIEWS[number];

export function replyRows(sent: Grill[], view: ReplyView): Grill[] {
  const state = { answered: "answered", waiting: "pending", closed: "expired" }[view];
  const date = (row: Grill) => Date.parse((view === "answered" ? row.answered_at : row.created_at) ?? "");
  return sent.filter((row) => stateOf(row) === state).sort((a, b) => {
    const left = date(a);
    const right = date(b);
    // Old records without a readable reply time remain selectable below dated replies.
    if (Number.isFinite(left) !== Number.isFinite(right)) return Number.isFinite(left) ? -1 : 1;
    return right - left || b.id.localeCompare(a.id);
  });
}

export function replyLocation(hash: string): { view: ReplyView; selection: string } | null {
  const [view, selection = "", extra] = hash.slice(1).split("/");
  if (extra !== undefined || !REPLY_VIEWS.some((candidate) => candidate === view)) return null;
  return { view: view as ReplyView, selection: isReplyId(selection) ? selection.toLowerCase() : selection };
}
