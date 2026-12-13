import type { Metadata } from "next";
import { headers } from "next/headers";
import { NEUTRAL_TITLE } from "@/lib/answer-link";
import { isClarifyHost } from "@/lib/cloud/brand";
import { CLARIFY_ORIGIN } from "@/lib/cloud/domains";

const title = "A quick question for you";
const description = "Takes 5 seconds — no sign-in required.";

// The tab title is neutral: the page sets the title of a product only after a valid reply names its brand.
// The preview text is brand-neutral on purpose too: this link goes to a friend, and its preview must never
// leak the question.
const metadata: Metadata = {
  title: { absolute: NEUTRAL_TITLE },
  description,
  applicationName: null,
  robots: { index: false, follow: false },
  alternates: { canonical: null },
  openGraph: { title, description, type: "website", siteName: undefined, url: undefined },
  twitter: { card: "summary_large_image", title, description },
};

// On a pleaseclarify.* host the preview image URL names that domain. The page sets the preview text there.
export async function generateMetadata(): Promise<Metadata> {
  return isClarifyHost((await headers()).get("host")) ? { ...metadata, metadataBase: new URL(CLARIFY_ORIGIN) } : metadata;
}

export default function AnswerLayout({ children }: { children: React.ReactNode }) {
  return children;
}
