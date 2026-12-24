import { BRANDS, isClarifyHost, type BrandVariant } from "./brand";
import { CLARIFY_ORIGIN, GRILL_ORIGIN, clarifyRedirectEnabled } from "./domains";

// Search and answer-engine files follow the same two origins as canonical URLs. The request host
// only picks Please Clarify or Grill Them. Preview, localhost and look-alike hosts get Grill Them.
export function seoBrand(host?: string | null): BrandVariant {
  return isClarifyHost(host) ? "please-clarify" : "grill-them";
}

export function seoOrigin(host?: string | null) {
  return seoBrand(host) === "please-clarify" ? CLARIFY_ORIGIN : GRILL_ORIGIN;
}

export function robotsTxt(host?: string | null) {
  return `User-agent: *\nAllow: /\n\nSitemap: ${seoOrigin(host)}/sitemap.xml\n`;
}

// Indexable pages only. Answer links, the signed-in app, the sample, the start interview and the
// funnel readout stay out. /clarify is listed on Grill Them only while that address still serves the page.
export function sitemapPaths(host?: string | null, redirectOn = clarifyRedirectEnabled()) {
  if (seoBrand(host) === "please-clarify") return ["/"];
  return redirectOn ? ["/"] : ["/", "/clarify"];
}

export function sitemapXml(host?: string | null, redirectOn = clarifyRedirectEnabled()) {
  const origin = seoOrigin(host);
  const urls = sitemapPaths(host, redirectOn)
    .map((path) => `  <url>\n    <loc>${origin}${path === "/" ? "" : path}</loc>\n  </url>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

const CLARIFY_LLMS = `# Please Clarify

> Ask your client one clear question with a few choices. They open a link and tap an answer. No app, no account. You both get a note when it's settled.

Please Clarify is for work that waits on a client's answer. Architects, consultants, accountants and designers send it for the one decision that's holding up the job. It also works at home for dinner plans, holiday gifts and travel details.

## How it works

1. You ask clearly. Say what's missing the way you'd say it out loud. Please Clarify turns it into a question your client can answer without a call.
2. Your client answers when it suits them. The link opens on any phone, with no app and no account. They tap a choice, or pick Other and type their own.
3. You both know it's settled. A note goes to each of you, in the inbox you already check.

## Related product

Please Clarify is the hosted product at [https://pleaseclarify.com](https://pleaseclarify.com). The open-source developer core is [Grill Them](https://grillthem.app).

## Pages

- [Home](https://pleaseclarify.com/)
`;

const GRILL_LLMS = `# Grill Them

> Stop being the copy-paste bottleneck between two AIs. Your AI asks with your context. Planned: their AI drafts with theirs, and each of you approves in one tap. The answer returns to the agent that was waiting, and both inboxes update.

Grill Them is for developers. It is the open-source core: the MIT protocol, the MCP server, six harness adapters, webhooks, and a planned multiplayer version of /grill-me.

## How it works

1. Your agent asks. Your agent, or you, sends 1 to 5 questions through a single MCP tool call. Your context goes with them.
2. The right person gets pinged. They get clickable cards in the harness they already use, or a private 1-tap link. Planned: their own AI can draft the reply for them to approve.
3. The answer flows back. The approved answer returns to the agent that was waiting. Your Outbox and their Inbox both update.

## Related product

Grill Them is the open-source developer core at [https://grillthem.app](https://grillthem.app). The hosted product for professionals and families is [Please Clarify](https://pleaseclarify.com).

## Pages

- [Home](https://grillthem.app/)
- [Source](https://github.com/robweidner/grill-them)
`;

export function llmsTxt(host?: string | null) {
  return seoBrand(host) === "please-clarify" ? CLARIFY_LLMS : GRILL_LLMS;
}

// One-sentence definition on the Please Clarify homepage. The words come from the page description.
export const CLARIFY_DEFINITION =
  "Please Clarify lets you ask your client one clear question with a few choices, and they open a link and tap an answer with no app and no account.";

export const CLARIFY_FAQ = [
  {
    q: "What is Please Clarify?",
    a: "Please Clarify lets you ask your client one clear question with a few choices. They open a link and tap an answer. No app, no account. You both get a note when it's settled.",
  },
  {
    q: "Does my client need an app or an account?",
    a: "The link opens on any phone, with no app and no account. They tap a choice, or pick Other and type their own.",
  },
  {
    q: "How does Please Clarify work?",
    a: "You ask clearly. Your client answers when it suits them. You both know it's settled. Usually that's one question. It can be up to five.",
  },
  {
    q: "Who is Please Clarify for?",
    a: "For work that waits on a client's answer. Architects, consultants, accountants and designers send it for the one decision that's holding up the job.",
  },
] as const;

export function homePageUrl(brand: BrandVariant, host?: string | null) {
  if (brand === "please-clarify") return isClarifyHost(host) ? CLARIFY_ORIGIN : `${GRILL_ORIGIN}/clarify`;
  return GRILL_ORIGIN;
}

export function homeJsonLd(brand: BrandVariant, host?: string | null) {
  const pageUrl = homePageUrl(brand, host);
  const origin = brand === "please-clarify" && isClarifyHost(host) ? CLARIFY_ORIGIN : GRILL_ORIGIN;
  const product = BRANDS[brand];
  const logo = `${origin}/brand-icons/${brand}-512.png`;
  const organizationId = `${pageUrl}#organization`;
  const graph: Record<string, unknown>[] = [
    {
      "@type": "Organization",
      "@id": organizationId,
      name: product.name,
      url: pageUrl,
      logo,
    },
    {
      "@type": "WebSite",
      "@id": `${pageUrl}#website`,
      name: product.name,
      url: pageUrl,
      description: product.description,
      publisher: { "@id": organizationId },
    },
    {
      "@type": "SoftwareApplication",
      name: product.name,
      url: pageUrl,
      description: product.description,
      applicationCategory: brand === "please-clarify" ? "BusinessApplication" : "DeveloperApplication",
      operatingSystem: "Web",
      image: logo,
      publisher: { "@id": organizationId },
    },
  ];
  if (brand === "please-clarify") {
    graph.push({
      "@type": "FAQPage",
      mainEntity: CLARIFY_FAQ.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: item.a },
      })),
    });
  }
  return { "@context": "https://schema.org", "@graph": graph };
}

export function jsonLdScript(data: unknown) {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
