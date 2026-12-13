import type { Grill } from "@/lib/grills";

export type WorkspaceBrand = "grill-them" | "please-clarify";

export function workspaceRow(row: Grill, userId: string, brand: WorkspaceBrand) {
  return row.brand_variant === brand && (row.asker_user_id === userId || row.recipient_user_id === userId);
}

export const REPLY_HISTORY_MIN_INTERVAL = 500;
export const REPLY_HISTORY_FALLBACK = 15_000;

export function readReplyHistory(visible: boolean, changed: boolean, lastRead: number, now: number) {
  const age = now - lastRead;
  return visible && (age >= REPLY_HISTORY_FALLBACK || (changed && age >= REPLY_HISTORY_MIN_INTERVAL));
}
