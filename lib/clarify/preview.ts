// The link preview of a Please Clarify answer link: the words that a chat app or a mail app shows before
// anyone opens the link. No React here, so the tests import it directly.
//
// A preview is public. Every app that the link passes through reads it, and so does anyone who gets the
// link. So a preview holds at most one first name and a fixed sentence. It never holds the question, the
// note of the asker, an answer, an email address or the name of a client.
import { senderName } from "./answer";

export const PREVIEW_SIZE = { width: 1200, height: 630 };
export const PREVIEW_BRAND = "Please Clarify";
export const PREVIEW_DOMAIN = "pleaseclarify.com";
export const PREVIEW_DESCRIPTION = "One question, a few choices. No app and no account.";
const ANONYMOUS = "A question for you.";

// Letters that the typeface of the preview image can draw: Basic Latin, Latin-1 and Latin Extended-A.
const LETTER = "A-Za-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u017F";
// One word of 2 to 20 characters. It starts and ends with a letter. Inside, a hyphen or an apostrophe is fine.
const FIRST_NAME = new RegExp(`^[${LETTER}][${LETTER}'’-]{0,18}[${LETTER}]$`);

// The first name that a preview may show, or null for the anonymous preview.
// `allowed` is the permission of the asker to show their first name in public. The code stores no such
// permission today, so nothing calls this function yet and every preview is anonymous.
// Without the permission the answer is always null. With it, the answer is still null when the stored
// asker text is not clearly a first name: an email address, a link, a number or a bare agent label.
export function previewFirstName(asker: string | null | undefined, allowed: boolean): string | null {
  if (allowed !== true) return null;
  const raw = (asker ?? "").trim();
  if (!raw || /[@\d/\\:<>]/.test(raw)) return null;
  const first = senderName(raw).split(/\s+/)[0] ?? "";
  return FIRST_NAME.test(first) ? first : null;
}

// The sentence of the preview, as its title and as the text of its image.
export function previewTitle(firstName?: string | null): string {
  return firstName ? `${firstName} has a question for you.` : ANONYMOUS;
}

// The same sentence as the image sets it: one entry for each line.
export function previewLines(firstName?: string | null): string[] {
  return firstName ? [`${firstName} has a`, "question for you."] : [ANONYMOUS];
}

// The preview fields of the answer page on a pleaseclarify.* host. They come from the id in the address
// and from nothing else, so they are the same with a valid token, a wrong one and none.
export function previewMetadata(id: string) {
  const title = previewTitle();
  const image = (file: string) => [{ url: `/a/${encodeURIComponent(id)}/${file}`, ...PREVIEW_SIZE, alt: title, type: "image/png" }];
  return {
    description: PREVIEW_DESCRIPTION,
    openGraph: { title, description: PREVIEW_DESCRIPTION, type: "website" as const, images: image("opengraph-image") },
    twitter: { card: "summary_large_image" as const, title, description: PREVIEW_DESCRIPTION, images: image("twitter-image") },
  };
}
