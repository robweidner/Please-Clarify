// Ready-to-paste share messages, quick-start presets and answer-link checks.
// Everything here runs locally in the browser: an answer link is never sent to another service.

export type Tone = "friendly" | "professional";

export const TONES: { id: Tone; label: string; emoji: string }[] = [
  { id: "friendly", label: "Friendly", emoji: "😊" },
  { id: "professional", label: "Professional", emoji: "💼" },
];

export const isTone = (v: unknown): v is Tone => v === "friendly" || v === "professional";

const oneLine = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

// The fragment that follows "to help": drops a leading "to help" and trailing punctuation.
export function contextPhrase(context: string | null | undefined): string {
  return oneLine(context).replace(/^to help\s+/i, "").replace(/[\s.:;,!]+$/, "");
}

// What the API stores and the recipient reads under the question.
export const contextSentence = (context: string) => {
  const why = contextPhrase(context);
  return why ? `To help ${why}` : "";
};

export type ShareParts = { recipient?: string | null; context?: string | null; question: string; tone: Tone; clarify?: boolean };

// The message without its link. shareMessage() appends the link after one space.
export function shareLead({ recipient, context, question, tone, clarify }: ShareParts): string {
  const who = oneLine(recipient);
  const why = contextPhrase(context);
  const purpose = why ? ` to help ${why}` : "";
  const q = oneLine(question);
  if (clarify) {
    const greeting = tone === "professional" ? "Hello" : "Hi";
    return `${greeting}${who ? ` ${who}` : ""}, I have a question${purpose}. ${q} You can reply here:`;
  }
  return tone === "professional"
    ? `${who ? `Hi ${who},` : "Hi,"} quick clarification${purpose}: ${q} Answer here (no login needed):`
    : `${who ? `Hey ${who}!` : "Hey!"} Quick question${purpose}: ${q} Tap to answer (takes 5 sec):`;
}

export const shareMessage = (parts: ShareParts, url: string) => `${shareLead(parts)} ${url}`;

// Only our own answer-page shape is ever rendered as a link or opened in a new tab.
export function safeAnswerUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  try {
    const u = new URL(raw);
    const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
    if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) return null;
    if (u.username || u.password) return null;
    if (!/^\/a\/[a-zA-Z0-9-]+$/.test(u.pathname) || !u.searchParams.get("t")) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export type Preset = {
  id: string; label: string; emoji: string; work: boolean;
  recipient: string; context: string; question: string; options: string[]; tone: Tone;
};

export const PRESETS: Preset[] = [
  {
    id: "gift", label: "Christmas Gift", emoji: "🎁", work: false, tone: "friendly",
    recipient: "Sam",
    context: "pick a Christmas gift you'll actually love",
    question: "What kind of gift would make you happiest this year?",
    options: ["Something cozy", "Something useful", "A little splurge", "An experience, not a thing"],
  },
  {
    id: "dinner", label: "Dinner Plans", emoji: "🍝", work: false, tone: "friendly",
    recipient: "Alex",
    context: "book dinner for Saturday",
    question: "What are you in the mood for?",
    options: ["Italian", "Thai", "Tacos", "Surprise me"],
  },
  {
    id: "spec", label: "Feature Spec", emoji: "🛠️", work: true, tone: "professional",
    recipient: "Priya",
    context: "scope the team invites feature",
    question: "Who should be able to invite new teammates?",
    options: ["Admins only", "Any member", "Any member, with admin approval"],
  },
  {
    id: "intake", label: "Client Intake", emoji: "📋", work: true, tone: "professional",
    recipient: "Jordan",
    context: "prepare for our kickoff call",
    question: "What is the main outcome you want from this project?",
    options: ["More qualified leads", "Faster internal operations", "Lower costs", "Not sure yet, let's discuss"],
  },
];
