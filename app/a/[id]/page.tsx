import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { NEUTRAL_THEME } from "@/lib/answer-link";
import { previewMetadata } from "@/lib/clarify/preview";
import { isClarifyHost } from "@/lib/cloud/brand";
import { readPreviewFirstName } from "@/lib/cloud/preview-name";
import AnswerPage from "./AnswerPage";

// The server does not read the record of an answer link, so it does not know the brand. The tab title
// (in the layout) and the browser color stay neutral until the page has a valid reply. The one thing the
// server asks for is the first name for the link preview, and only on a pleaseclarify.* host.
//
// The link preview is a separate decision, made from the host and from the id in the path. On a
// pleaseclarify.* host the preview is the Please Clarify one. It says "A question for you." unless the
// asker allowed their first name for this Clarification. Then it says "<First name> has a question for you."
// It never names the question, a last name, a Client or an answer. This function does not read the query,
// so the preview is the same with a valid token, a wrong one and none, and a read never uses the token.
// On every other host the layout's preview stays as it is.
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  if (!isClarifyHost((await headers()).get("host"))) return {};
  const { id } = await params;
  // The asker's permission is the stored first name itself: null gives the anonymous preview (lib/cloud/preview-name.ts).
  return previewMetadata(id, await readPreviewFirstName(id));
}

export const viewport: Viewport = { themeColor: NEUTRAL_THEME };

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  // Same as useSearchParams().get("t"): the first value when the link repeats it.
  const t = (Array.isArray(query.t) ? query.t[0] : query.t) ?? "";
  // A new link (id or token) starts from a clean, neutral page: no question, title or mark of the last one.
  return <AnswerPage key={JSON.stringify([id, t])} id={id} t={t} />;
}
