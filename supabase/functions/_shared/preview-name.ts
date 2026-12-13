// Edge Function copy of lib/clarify/preview-name.ts. Deploys upload only supabase/functions, so this cannot be imported
// from lib/. Keep everything below these two lines the same as that file. tests/answer-link.test.tsx compares them.
// The first name that a public link preview may show. This file has no import and reads no environment.
// supabase/functions/_shared/preview-name.ts is a copy of it for the Edge Functions, and
// tests/answer-link.test.tsx fails when the two differ.
//
// A link preview is public. Every app that the link passes through reads it, and so does anyone who gets
// the link. So the rule takes one word of letters and refuses everything else: a last name, an email
// address, a link, a number and the name of an agent.

// Letters that the typeface of the preview image can draw: Basic Latin, Latin-1 and Latin Extended-A.
const LETTER = "A-Za-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u017F";
// One word of 2 to 20 characters. It starts and ends with a letter. Inside, a hyphen or an apostrophe is fine.
// The migration that adds grills.preview_first_name holds the same rule as a check on the column.
const FIRST_NAME = new RegExp(`^[${LETTER}][${LETTER}'’-]{0,18}[${LETTER}]$`);

// True for text that a preview may show as it is. Each reader of a stored first name asks this again,
// so a value of another shape never reaches a preview.
export function isPreviewFirstName(value: unknown): value is string {
  return typeof value === "string" && FIRST_NAME.test(value);
}

// The person in the free text of an asker. An agent may ask for a person, as in "Rob's AI": the person
// is "Rob". A bare agent label ("MCP agent", "AI") is no name at all.
export function personName(text: string | null | undefined): string {
  const name = (text ?? "").replace(/\s+/g, " ").trim();
  const owner = name.match(/^(.+?)['’]s\s+(?:AI|agent|assistant|bot)$/i);
  if (owner) return owner[1].trim();
  if (/^(?:an?\s+)?(?:AI|MCP agent|agent|assistant|bot|someone)$/i.test(name)) return "";
  return name;
}

// The first name that a preview may show, or null for the anonymous preview.
// `allowed` is the permission of the asker to show their first name in public. Only the value true is a
// permission. Without it the answer is always null. With it, the answer is still null when the asker text
// is not clearly a first name: an email address, a link, a number or a bare agent label.
export function previewFirstName(asker: string | null | undefined, allowed: boolean): string | null {
  if (allowed !== true || typeof asker !== "string") return null;
  // A letter and its accent can arrive as two characters. NFC makes them the one letter that the rule knows.
  const raw = asker.normalize("NFC").trim();
  if (!raw || /[@\d/\\:<>]/.test(raw)) return null;
  const first = personName(raw).split(/\s+/)[0] ?? "";
  return isPreviewFirstName(first) ? first : null;
}
