// How the hosted check (scripts/eval.mjs) reads a page: the text that a visitor sees, the tags in the
// head, and the full check of the Please Clarify landing page. This file sends no request, so
// tests/hosted-check.test.ts can run the same check on a page that it renders itself.
import { sampleCards, withoutSampleCards } from "./clarify-samples.mjs";

function redact(value) {
  return String(value ?? "")
    .replace(/([?&][tr]=)[^&\s"'<>]+/g, "$1[redacted]")
    .replace(/("(answer_token|read_token)"\s*:\s*")[^"]+"/g, '$1[redacted]"')
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]");
}

export function snippet(value, n = 240) {
  const text = redact(value).replace(/\s+/g, " ").trim();
  return text.length > n ? `${text.slice(0, n)}…` : text;
}

export function crashy(text) {
  return /Application error|Internal Server Error|TypeError:|ReferenceError:|SyntaxError:|ECONN|stack trace|at\s+\S+\s+\(/i.test(
    text || "",
  );
}

export function header(res, name) {
  return String(res.headers?.[name.toLowerCase()] ?? "");
}

export function decodeEntities(value) {
  return String(value ?? "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&#x0*27;|&apos;/gi, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)));
}

// Elements that run inside a line of text. Their tags join the text with no gap,
// so "Through <b>Photon</b>" reads "Through Photon", as a visitor sees it.
const INLINE_TAGS = new Set(
  "a abbr b bdi bdo cite code data del dfn em i ins kbd label mark q s samp small span strong sub sup time u var".split(" "),
);
const VOID_TAGS = new Set("area base br col embed hr img input link meta param source track wbr".split(" "));
// Content that no visitor sees as page text.
const UNSEEN_TAGS = new Set(["head", "template", "noscript", "title"]);

function attrValue(attrs, name) {
  const match = attrs.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return match ? decodeEntities(match[1] ?? match[2] ?? match[3] ?? "") : null;
}

function hiddenByAttrs(attrs) {
  // The boolean `hidden` attribute. Quoted values are blanked so a label that says "hidden" does not count.
  if (/(?:^|\s)hidden(?=[\s=/]|$)/i.test(attrs.replace(/"[^"]*"|'[^']*'/g, '""'))) return true;
  const classes = (attrValue(attrs, "class") || "").split(/\s+/);
  if (classes.includes("sr-only") || classes.includes("hidden") || classes.includes("invisible")) return true;
  const style = (attrValue(attrs, "style") || "").replace(/\s+/g, "");
  return /display:none|visibility:hidden/i.test(style);
}

// Splits a page into two parts. `seen` is the text that a visitor sees: no comments, scripts, styles,
// attributes or hidden elements. Inline tags are removed without a gap; block tags become a space.
// `unseen` is the rest of the page source: each tag with its attributes, each comment, script and style,
// and the text of hidden elements. Each character of the page is in one of the two parts.
// Whitespace is normalised in both.
function pageParts(html) {
  let unseen = "";
  const keep = (part) => {
    unseen += ` ${part}`;
  };
  const source = String(html || "")
    .replace(/<!--[\s\S]*?-->/g, (part) => (keep(part), ""))
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, (part) => (keep(part), " "));
  const stack = [];
  let out = "";
  const tokens = source.match(/<\/?[a-zA-Z][\w:-]*(?:[^>"']|"[^"]*"|'[^']*')*>|[^<]+|</g) || [];
  for (const token of tokens) {
    const tag = token.match(/^<(\/?)([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>$/);
    const hidden = stack.length > 0 && stack[stack.length - 1].hidden;
    if (!tag) {
      if (hidden) keep(token);
      else out += token;
      continue;
    }
    keep(token);
    const [, closing, rawName, attrs] = tag;
    const name = rawName.toLowerCase();
    if (!hidden && !INLINE_TAGS.has(name)) out += " ";
    if (closing) {
      const at = stack.map((entry) => entry.name).lastIndexOf(name);
      if (at >= 0) stack.length = at;
      continue;
    }
    if (VOID_TAGS.has(name) || /\/\s*$/.test(attrs)) continue;
    stack.push({ name, hidden: hidden || UNSEEN_TAGS.has(name) || hiddenByAttrs(attrs) });
  }
  const tidy = (part) => decodeEntities(part).replace(/\s+/g, " ").trim();
  return { seen: tidy(out), unseen: tidy(unseen) };
}

// Text a visitor can see.
export function visibleText(html) {
  return pageParts(html).seen;
}

function firstTag(html, tag) {
  const match = String(html || "").match(new RegExp(`<${tag}\\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\\s\\S]*?)</${tag}\\s*>`, "i"));
  return match ? { attrs: match[1], inner: match[2], outer: match[0] } : null;
}

export function textOf(html, tag) {
  const match = String(html || "").match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
  if (!match) return "";
  return decodeEntities(match[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

export function metaContents(html, key) {
  const out = [];
  for (const tag of String(html || "").match(/<meta\b[^>]*>/gi) || []) {
    const name = tag.match(/\b(?:name|property)=["']([^"']+)["']/i)?.[1] || "";
    if (name.toLowerCase() !== key.toLowerCase()) continue;
    out.push(decodeEntities(tag.match(/\bcontent=["']([^"']*)["']/i)?.[1] || ""));
  }
  return out;
}

export function hasPricing(html) {
  return /\bpricing\b/i.test(html || "") || /id=["']pricing["']/i.test(html || "");
}

// The pricing rule for the Please Clarify landing page. The page has no pricing section, so the word
// "pricing" may be nowhere in the page source. That is the rule for the other pages (hasPricing). But a
// sample card is approved copy, and one sample has the choice "Pricing". So this rule first takes each
// sample card out of the page, in the two exact forms that the page gives it: the words that a visitor
// reads, and the label of the card at the top of the page. Then it applies the rule for the other pages
// to all that remains. A card with other words in it is not taken out.
function clarifyPricing({ seen, unseen }) {
  return [seen, unseen].some((part) => hasPricing(withoutSampleCards(part)));
}

const CLARIFY_HERO = "The easiest question your client answers all week. No app, no account.";
export const CLARIFY_TITLE = "Please Clarify | The easiest question your client answers all week";
const CLARIFY_DESCRIPTION = "Ask your client one clear question with a few choices.";
// One line from each section of the released copy. Each must be on the page.
const CLARIFY_COPY = [
  "A polite way to ask · Your client answers on their own time",
  "shapes it into one clear question with a few choices.",
  "No sign-in to try. You answer one sample question, the way your client would.",
  "Your client has to work out what you need from all three, and answers the wrong part.",
  "Easy to ask, easier to answer",
  "For work that waits on a client's answer.",
  "One warm link instead of the intake form.",
  "Are you happy for us to submit the permit drawings as they are?",
  "Zero homework for the people you love.",
  "Where it reaches your client",
  "Ask the way you'd want to be asked.",
  "Please Clarify · A polite way to ask",
];
// Words that the released copy removed or never uses. None may come back to the page text.
const CLARIFY_RETIRED = [/5 sec/i, /five seconds/i, /\basync\b/i, /through photon/i, /\bdoctors?\b/i,
  /\bseconds\b/i, /\bquick\b/i, /\binstant\b/i, /\bfast\b/i,
  /\bprovider\b/i, /\banswerer\b/i, /\bsession\b/i, /client record/i, /—/];

// The one place "grill" may appear on Please Clarify: the footer link to Grill Them.
const CLARIFY_GRILL_LINK = "← Open-source developer core: Grill Them";

export function clarifySurface(res) {
  const html = res.text || "";
  const title = textOf(html, "title");
  const h1Tag = firstTag(html, "h1");
  const h1 = h1Tag ? visibleText(h1Tag.outer) : "";
  const h1Label = h1Tag ? (attrValue(h1Tag.attrs, "aria-label") || "").replace(/\s+/g, " ").trim() : "";
  const heroName = h1 === CLARIFY_HERO && h1Label === CLARIFY_HERO;
  const ogTitle = metaContents(html, "og:title");
  const ogSite = metaContents(html, "og:site_name");
  const ogDesc = metaContents(html, "og:description");
  const ogImage = metaContents(html, "og:image");
  const twitterTitle = metaContents(html, "twitter:title");
  const appName = metaContents(html, "application-name");
  const metaText = [title, ...ogTitle, ...ogSite, ...ogDesc, ...twitterTitle, ...appName];
  const page = pageParts(html);
  const text = page.seen;
  const lower = text.toLowerCase();
  // Take out the footer link to Grill Them. After that, "grill" may not appear anywhere.
  const footer = firstTag(html, "footer");
  const grillLinks = footer
    ? (footer.inner.match(/<a\b[^>]*>[\s\S]*?<\/a\s*>/gi) || []).filter((a) => visibleText(a) === CLARIFY_GRILL_LINK)
    : [];
  const withoutLink = grillLinks.length === 1 ? text.replace(CLARIFY_GRILL_LINK, " ") : text;
  const leaks = [...metaText, withoutLink, h1Label]
    .filter((part) => /grill/i.test(part))
    .map((part) => snippet(part.slice(Math.max(0, part.search(/grill/i) - 60)), 140));
  if (grillLinks.length !== 1) leaks.push(`footer links to Grill Them: ${grillLinks.length}`);
  const missing = CLARIFY_COPY.filter((line) => !lower.includes(line.toLowerCase()));
  const retired = CLARIFY_RETIRED.filter((word) => [text, h1Label, ...metaText].some((part) => word.test(part))).map(String);
  // Each visitor gets one sample at random, so no single question is on every page. The page must show
  // the visitor's own sample and then the Client work card, and no sample question twice.
  const samples = sampleCards(text);
  const warm = missing.length === 0 && retired.length === 0 && samples.ok;
  const dedicated =
    title === CLARIFY_TITLE &&
    heroName &&
    ogTitle.includes(CLARIFY_TITLE) &&
    ogSite.includes("Please Clarify") &&
    ogDesc.some((item) => item.includes(CLARIFY_DESCRIPTION)) &&
    ogImage.some((item) => item.includes("/clarify/social-card")) &&
    twitterTitle.includes(CLARIFY_TITLE) &&
    appName.includes("Please Clarify");
  const brandHeader = header(res, "x-brand-variant") === "please-clarify";
  const pricing = clarifyPricing(page);
  const pass =
    !res.error && res.status === 200 && dedicated && warm && !pricing && leaks.length === 0 && !crashy(html) && brandHeader;
  return { pass, title, h1, h1Label, heroName, warm, missing, retired, samples: samples.shown, pricing, dedicated, brandHeader, leaks };
}
