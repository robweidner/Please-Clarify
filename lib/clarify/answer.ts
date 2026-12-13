// Words and rules for the Please Clarify answer page. No React here, so the tests can import it directly.
// Which look an answer link shows is in lib/answer-link.ts (knownBrand).
import { displayName } from "@/lib/supabase";

// The record holds one free-text `asker` field and no role. An agent may ask for a person, as in "Rob's AI";
// the client sees the person ("Rob"). A bare agent label ("MCP agent", "AI") is no name at all.
export function senderName(raw: string | null | undefined): string {
  const name = displayName(raw, "").replace(/\s+/g, " ").trim();
  const owner = name.match(/^(.+?)['’]s\s+(?:AI|agent|assistant|bot)$/i);
  if (owner) return owner[1].trim();
  if (/^(?:an?\s+)?(?:AI|MCP agent|agent|assistant|bot|someone)$/i.test(name)) return "";
  return name;
}

// "your architect" and "architect" both read as "your architect".
function roleWords(role: string | null | undefined): string {
  return (role ?? "").trim().replace(/^your\s+/i, "");
}

// "From Maya, your architect", "From Maya" or "A question for you". Several questions say how many.
export function senderLine(name: string | null | undefined, role?: string | null, count = 1): string {
  const who = (name ?? "").trim();
  const what = roleWords(role);
  const from = who ? (what ? `${who}, your ${what}` : who) : "";
  if (count > 1) return from ? `${count} questions from ${from}` : `${count} questions for you`;
  return from ? `From ${from}` : "A question for you";
}

export function hasYourAnswer(name: string | null | undefined): string {
  const who = (name ?? "").trim();
  return who ? `${who} has your answer.` : "They have your answer.";
}

export function thankYou(name: string | null | undefined): string {
  const who = (name ?? "").trim();
  return who ? `Thank you, ${who}. You can close this page.` : "Thank you. You can close this page.";
}
