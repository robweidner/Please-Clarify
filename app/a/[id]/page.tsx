import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { NEUTRAL_THEME } from "@/lib/answer-link";
import { previewMetadata } from "@/lib/clarify/preview";
import { isClarifyHost } from "@/lib/cloud/brand";
import AnswerPage from "./AnswerPage";

// The server does not read the record of an answer link, so it does not know the brand. The tab title
// (in the layout) and the browser color stay neutral until the page has a valid reply.
//
// The link preview is a separate decision, made from the host alone. On a pleaseclarify.* host the preview
// is the Please Clarify one. It is the same for every link there, with or without a valid token, and it
// never names the question, the Asker or a Client. On every other host the layout's preview stays as it is.
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  if (!isClarifyHost((await headers()).get("host"))) return {};
  // No permission to show a first name exists, so the preview is the anonymous one (lib/clarify/preview.ts).
  return previewMetadata((await params).id);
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
