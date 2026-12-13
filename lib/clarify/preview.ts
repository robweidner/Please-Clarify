// The link preview of a Please Clarify answer link: the words that a chat app or a mail app shows before
// anyone opens the link. No React here, so the tests import it directly.
//
// A preview is public. Every app that the link passes through reads it, and so does anyone who gets the
// link. So a preview holds at most one first name and a fixed sentence. It never holds the question, the
// note of the asker, an answer, an email address, a last name or the name of a client.
//
// The first name is there only when the asker allowed it for that Clarification. The grill function then
// stores it in grills.preview_first_name, and lib/cloud/preview-name.ts reads it for the page and the image.
import { isPreviewFirstName, previewFirstName } from "./preview-name";

export { isPreviewFirstName, previewFirstName };

export const PREVIEW_SIZE = { width: 1200, height: 630 };
export const PREVIEW_BRAND = "Please Clarify";
export const PREVIEW_DOMAIN = "pleaseclarify.com";
export const PREVIEW_DESCRIPTION = "One question, a few choices. No app and no account.";
const ANONYMOUS = "A question for you.";

// The sentence of the preview, as its title and as the text of its image.
export function previewTitle(firstName?: string | null): string {
  return firstName ? `${firstName} has a question for you.` : ANONYMOUS;
}

// The same sentence as the image sets it: one entry for each line.
export function previewLines(firstName?: string | null): string[] {
  return firstName ? [`${firstName} has a`, "question for you."] : [ANONYMOUS];
}

// The preview fields of the answer page on a pleaseclarify.* host. They come from the id in the address
// and from the first name that the asker allowed, and from nothing else. So they are the same with a
// valid token, a wrong one and none. A first name of another shape gives the anonymous preview.
export function previewMetadata(id: string, firstName?: string | null) {
  const title = previewTitle(isPreviewFirstName(firstName) ? firstName : null);
  const image = (file: string) => [{ url: `/a/${encodeURIComponent(id)}/${file}`, ...PREVIEW_SIZE, alt: title, type: "image/png" }];
  return {
    description: PREVIEW_DESCRIPTION,
    openGraph: { title, description: PREVIEW_DESCRIPTION, type: "website" as const, images: image("opengraph-image") },
    twitter: { card: "summary_large_image" as const, title, description: PREVIEW_DESCRIPTION, images: image("twitter-image") },
  };
}
