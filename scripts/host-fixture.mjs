// Local production check for the two hosts. Run it after `npm run build`:
//   npm run test:hosts            (redirect switch off: CLARIFY_REDIRECT_ORIGIN unset)
//   npm run test:hosts:redirect   (redirect switch on: CLARIFY_REDIRECT_ORIGIN=https://pleaseclarify.com)
// It starts `next start` on a free local port, asks for each route with a grillthem.app or a
// pleaseclarify.com Host header, and does that once as plain HTTP and once as a TLS-terminating proxy
// would (x-forwarded-proto: https). It also sends look-alike hosts, which must never redirect.
// That server is a production build with no VERCEL_ENV, so its review routes must answer 404. A second
// server with VERCEL_ENV=preview stands for a Vercel preview deployment and shows the review routes.
// A stand-in on a local port takes the place of the `preview` Edge Function, which gives the first name
// for a link preview. Both servers ask the stand-in, so this check calls no hosted service.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer as createHttpServer, request } from "node:http";
import { createServer } from "node:net";

const GRILL = "grillthem.app";
const CLARIFY = "pleaseclarify.com";
const PROTOS = ["http", "https"];
const REDIRECT_ON = process.argv.includes("--redirect-on");
const PC_HOME = "https://pleaseclarify.com/?utm_source=x";
const LOOK_ALIKES = ["pleaseclarify.com.evil.example", "evil-pleaseclarify.com", "pleaseclarify.com:8443",
  "grillthem.app.evil.example", "evil-grillthem.app", "grillthem.app:8443"];

const freePort = () => new Promise((resolve) => {
  const probe = createServer().listen(0, "127.0.0.1", () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});

// The stand-in for the `preview` Edge Function. Each id below gets its own reply. Any other id gets the
// reply for a clarification that has no name to show. The stand-in keeps each request that it gets.
const NAMED = "11111111-1111-4111-8111-111111111111";
const UNKNOWN = "22222222-2222-4222-8222-222222222222";
const FAILING = "33333333-3333-4333-8333-333333333333";
const NOT_A_NAME = "44444444-4444-4444-8444-444444444444";
const MORE_FIELDS = "55555555-5555-4555-8555-555555555555";
const SLOW = "66666666-6666-4666-8666-666666666666";
const ANONYMOUS_REPLY = [200, JSON.stringify({ first_name: null })];
const STUB_REPLIES = {
  [NAMED]: [200, JSON.stringify({ first_name: "Maya" })],
  [FAILING]: [503, JSON.stringify({ error: "db_error" })],
  [NOT_A_NAME]: [200, JSON.stringify({ first_name: "maya@example.com" })],
  [MORE_FIELDS]: [200, JSON.stringify({ first_name: "Maya", last_name: "Fixture", question: "A fictional question" })],
  // The web app waits 2.5 seconds for the name. This reply comes later than that.
  [SLOW]: [200, JSON.stringify({ first_name: "Maya" }), 4000],
};
const stubCalls = [];
const stub = createHttpServer((req, res) => {
  const url = new URL(req.url, "http://stand-in");
  stubCalls.push({ method: req.method, path: url.pathname, query: url.search, headers: req.headers });
  const [status, body, delay = 0] = STUB_REPLIES[url.searchParams.get("id")] ?? ANONYMOUS_REPLY;
  setTimeout(() => res.writeHead(status, { "content-type": "application/json" }).end(body), delay);
});
await new Promise((resolve) => stub.listen(0, "127.0.0.1", resolve));
const FUNCTIONS_URL = `http://127.0.0.1:${stub.address().port}/functions/v1`;

let serverLog = "";
// Starts `next start` on a free port. `vercelEnv` is the VERCEL_ENV of that server, or nothing.
async function startServer(vercelEnv) {
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), NODE_ENV: "production", GRILL_THEM_FUNCTIONS_URL: FUNCTIONS_URL };
  if (REDIRECT_ON) env.CLARIFY_REDIRECT_ORIGIN = "https://pleaseclarify.com";
  else delete env.CLARIFY_REDIRECT_ORIGIN;
  if (vercelEnv) env.VERCEL_ENV = vercelEnv;
  else delete env.VERCEL_ENV;
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port), "-H", "127.0.0.1"], { env, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.on("data", (d) => (serverLog += d));
  child.stderr.on("data", (d) => (serverLog += d));
  return { port, child };
}

console.log(`redirect switch ${REDIRECT_ON ? "on" : "off"}`);
// The server for every check but the open review routes: a production build on a host that is not Vercel.
const server = await startServer();
// The server that stands for a Vercel preview deployment.
const preview = await startServer("preview");

function get(host, proto, path, extraHeaders, to = server) {
  const headers = { host, "x-forwarded-host": host, ...extraHeaders };
  if (proto === "https") Object.assign(headers, { "x-forwarded-proto": "https", "x-forwarded-port": "443" });
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port: to.port, path, headers }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on("error", reject);
    req.end();
  });
}

async function waitForServer(to) {
  for (let i = 0; i < 100; i++) {
    if (to.child.exitCode !== null) throw new Error(`next start exited early:\n${serverLog}`);
    try {
      await get(GRILL, "http", "/clarify/stats", undefined, to);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  throw new Error(`next start did not answer:\n${serverLog}`);
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const sha = (buf) => createHash("sha256").update(buf).digest("hex").slice(0, 16);
const metaOf = (html, attr, name) => html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`))?.[1] ?? null;
const canonicalOf = (html) => html.match(/<link rel="canonical" href="([^"]*)"/)?.[1] ?? null;

let passed = 0;
const failures = [];
function check(label, ok, detail) {
  if (ok) passed++;
  else failures.push(`${label}: ${detail}`);
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${ok ? "" : ` (${detail})`}`);
}

// The response must be a 1200 x 630 PNG. The IHDR chunk holds width and height at bytes 16 to 23.
function checkPng(label, res) {
  const isPng = res.status === 200 && res.headers["content-type"] === "image/png" && res.body.subarray(0, 8).equals(PNG_SIGNATURE);
  const width = isPng ? res.body.readUInt32BE(16) : 0;
  const height = isPng ? res.body.readUInt32BE(20) : 0;
  check(`${label} is a 1200x630 PNG`, isPng && width === 1200 && height === 630,
    `status ${res.status}, type ${res.headers["content-type"]}, ${width}x${height}`);
}

try {
  await waitForServer(server);
  await waitForServer(preview);
  const cards = {};

  for (const proto of PROTOS) {
    const tag = (host, path) => `[${proto}] ${host}${path}`;

    // Please Clarify: both root image addresses serve the same bytes as /clarify/social-card.
    const card = await get(CLARIFY, proto, "/clarify/social-card");
    checkPng(tag(CLARIFY, "/clarify/social-card"), card);
    cards[`clarify-${proto}`] = sha(card.body);
    for (const path of ["/opengraph-image", "/twitter-image"]) {
      const res = await get(CLARIFY, proto, path);
      checkPng(tag(CLARIFY, path), res);
      check(`${tag(CLARIFY, path)} is the Please Clarify card`, res.body.equals(card.body), `sha ${sha(res.body)} vs card ${sha(card.body)}`);
    }

    // Grill Them: both root image addresses serve the Grill Them card, never the Please Clarify one.
    const og = await get(GRILL, proto, "/opengraph-image");
    const tw = await get(GRILL, proto, "/twitter-image");
    checkPng(tag(GRILL, "/opengraph-image"), og);
    checkPng(tag(GRILL, "/twitter-image"), tw);
    check(`${tag(GRILL, "/twitter-image")} matches /opengraph-image`, og.body.equals(tw.body), `${sha(og.body)} vs ${sha(tw.body)}`);
    check(`${tag(GRILL, "/opengraph-image")} is not the Please Clarify card`, og.status === 200 && !og.body.equals(card.body), "same bytes as the Please Clarify card");
    check(`${tag(GRILL, "/opengraph-image")} has no brand header`, og.headers["x-brand-variant"] === undefined, `x-brand-variant ${og.headers["x-brand-variant"]}`);
    cards[`grill-${proto}`] = sha(og.body);

    // Grill Them pages keep their brand, canonical URL and image URLs.
    const home = await get(GRILL, proto, "/");
    const homeHtml = home.body.toString();
    check(`${tag(GRILL, "/")} is the Grill Them home`, home.status === 200 && home.headers["x-brand-variant"] === "grill-them"
      && /^https:\/\/grillthem\.app\/opengraph-image(\?|$)/.test(metaOf(homeHtml, "property", "og:image") ?? "")
      && /^https:\/\/grillthem\.app\/twitter-image(\?|$)/.test(metaOf(homeHtml, "name", "twitter:image") ?? ""),
      `status ${home.status}, brand ${home.headers["x-brand-variant"]}, og:image ${metaOf(homeHtml, "property", "og:image")}, twitter:image ${metaOf(homeHtml, "name", "twitter:image")}`);
    const legacy = await get(GRILL, proto, "/clarify?utm_source=x");
    const legacyHtml = legacy.body.toString();
    if (REDIRECT_ON) check(`${tag(GRILL, "/clarify")} redirects to ${PC_HOME} with the redirect switch on`,
      legacy.status === 308 && legacy.headers.location === PC_HOME, `status ${legacy.status}, location ${legacy.headers.location}`);
    else check(`${tag(GRILL, "/clarify")} stays on grillthem.app with the redirect switch off`, legacy.status === 200
      && legacy.headers["x-brand-variant"] === "please-clarify" && canonicalOf(legacyHtml) === "https://grillthem.app/clarify",
      `status ${legacy.status}, location ${legacy.headers.location}, canonical ${canonicalOf(legacyHtml)}`);
    const app = await get(GRILL, proto, "/app");
    const appHtml = app.body.toString();
    check(`${tag(GRILL, "/app")} keeps the Grill Them image`, app.status === 200
      && /^https:\/\/grillthem\.app\/opengraph-image(\?|$)/.test(metaOf(appHtml, "property", "og:image") ?? ""),
      `status ${app.status}, og:image ${metaOf(appHtml, "property", "og:image")}`);
    check(`${tag(GRILL, "/app")} is noindex`, app.status === 200
      && /noindex/.test(metaOf(appHtml, "name", "robots") ?? "")
      && /noindex/.test(app.headers["x-robots-tag"] ?? ""),
      `robots ${metaOf(appHtml, "name", "robots")}, x-robots-tag ${app.headers["x-robots-tag"]}`);

    // Please Clarify pages: the home page carries its own address, and /clarify moves to it at the fixed origin.
    const pcHome = await get(CLARIFY, proto, "/");
    const pcHtml = pcHome.body.toString();
    check(`${tag(CLARIFY, "/")} is the Please Clarify home`, pcHome.status === 200 && canonicalOf(pcHtml) === "https://pleaseclarify.com"
      && metaOf(pcHtml, "property", "og:image") === "https://pleaseclarify.com/clarify/social-card",
      `status ${pcHome.status}, canonical ${canonicalOf(pcHtml)}, og:image ${metaOf(pcHtml, "property", "og:image")}`);
    check(`${tag(CLARIFY, "/")} has a definition and matching JSON-LD`,
      pcHtml.includes("Please Clarify lets you ask your client one clear question with a few choices")
      && pcHtml.includes('application/ld+json') && pcHtml.includes('"Organization"') && pcHtml.includes('"WebSite"')
      && pcHtml.includes('"SoftwareApplication"') && pcHtml.includes('"FAQPage"') && !/"sameAs"/.test(pcHtml),
      "missing definition or JSON-LD");
    check(`${tag(GRILL, "/")} has JSON-LD without sameAs`,
      homeHtml.includes('application/ld+json') && homeHtml.includes('"Organization"') && homeHtml.includes('"WebSite"')
      && homeHtml.includes('"SoftwareApplication"') && !/"sameAs"/.test(homeHtml) && !homeHtml.includes('"FAQPage"'),
      "missing JSON-LD or unexpected FAQ/sameAs");
    const pcApp = await get(CLARIFY, proto, "/app");
    const pcAppHtml = pcApp.body.toString();
    check(`${tag(CLARIFY, "/app")} is noindex`, pcApp.status === 200
      && /noindex/.test(metaOf(pcAppHtml, "name", "robots") ?? "")
      && /noindex/.test(pcApp.headers["x-robots-tag"] ?? ""),
      `robots ${metaOf(pcAppHtml, "name", "robots")}, x-robots-tag ${pcApp.headers["x-robots-tag"]}`);

    for (const [host, origin, product] of [
      [GRILL, "https://grillthem.app", "Grill Them"],
      [CLARIFY, "https://pleaseclarify.com", "Please Clarify"],
    ]) {
      const robots = await get(host, proto, "/robots.txt");
      const sitemap = await get(host, proto, "/sitemap.xml");
      const llms = await get(host, proto, "/llms.txt");
      const robotsBody = robots.body.toString();
      const sitemapBody = sitemap.body.toString();
      const llmsBody = llms.body.toString();
      check(`${tag(host, "/robots.txt")} allows all and names this sitemap`,
        robots.status === 200 && /^text\/plain\b/.test(robots.headers["content-type"] ?? "")
        && /Allow: \//.test(robotsBody) && robotsBody.includes(`Sitemap: ${origin}/sitemap.xml`),
        `status ${robots.status}, type ${robots.headers["content-type"]}, body ${robotsBody}`);
      const listsClarify = host === GRILL && !REDIRECT_ON;
      const sitemapLocs = [...sitemapBody.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, loc]) => loc);
      const expectedLocs = listsClarify ? [origin, `${origin}/clarify`] : [origin];
      const sitemapOrigins = sitemapLocs.map((loc) => {
        try { return new URL(loc).origin; } catch { return ""; }
      });
      check(`${tag(host, "/sitemap.xml")} lists this origin only`,
        sitemap.status === 200 && /xml/.test(sitemap.headers["content-type"] ?? "")
        && sitemapLocs.length === expectedLocs.length
        && expectedLocs.every((loc, i) => sitemapLocs[i] === loc)
        && sitemapOrigins.every((item) => item === origin),
        `status ${sitemap.status}, type ${sitemap.headers["content-type"]}, body ${sitemapBody}`);
      check(`${tag(host, "/llms.txt")} describes ${product}`,
        llms.status === 200 && /^text\/plain\b/.test(llms.headers["content-type"] ?? "")
        && llmsBody.startsWith(`# ${product}`) && !llmsBody.includes("—"),
        `status ${llms.status}, type ${llms.headers["content-type"]}`);
    }
    const pcAlias = await get(CLARIFY, proto, "/clarify?utm_source=x");
    check(`${tag(CLARIFY, "/clarify")} redirects to ${PC_HOME}`, pcAlias.status === 308 && pcAlias.headers.location === PC_HOME,
      `status ${pcAlias.status}, location ${pcAlias.headers.location}`);

    // Look-alike and ported hosts never redirect, so they can never become a redirect destination.
    for (const host of LOOK_ALIKES) {
      const res = await get(host, proto, "/clarify?utm_source=x");
      check(`${tag(host, "/clarify")} does not redirect`, res.status < 300 || res.status >= 400 ? !res.headers.location : false,
        `status ${res.status}, location ${res.headers.location}`);
    }
  }

  const iconFiles = [
    ["/favicon.ico", "favicon.ico", /^image\/(x-icon|vnd\.microsoft\.icon)$/],
    ["/apple-touch-icon.png", "180.png", /^image\/png$/],
  ];
  for (const host of [GRILL, CLARIFY, CLARIFY, GRILL]) {
    const brand = host === CLARIFY ? "please-clarify" : "grill-them";
    for (const [alias, file, mime] of iconFiles) {
      const asset = `/brand-icons/${brand}-${file}`;
      const expected = readFileSync(new URL(`../public${asset}`, import.meta.url));
      const res = await get(host, "https", alias);
      check(`${host}${alias} returns the approved ${brand} bytes without caching`,
        res.status === 200 && mime.test(res.headers["content-type"]) &&
        res.body.equals(expected) && /\bno-store\b/.test(res.headers["cache-control"]),
        `status ${res.status}, type ${res.headers["content-type"]}, cache ${res.headers["cache-control"]}, sha ${sha(res.body)}`);
    }
    for (const [path, pageBrand] of [
      ["/", brand], ["/?brand=clarify", "please-clarify"], ["/app", brand], ["/clarify/sample", "please-clarify"],
      ["/a/fictional-fixture?t=fixture-token", brand],
    ]) {
      // The proxy must derive the brand itself even when a caller supplies the internal header.
      const forgedBrand = pageBrand === "please-clarify" ? "grill-them" : "please-clarify";
      const res = await get(host, "https", path, { "x-brand-variant": forgedBrand });
      const html = res.body.toString();
      const icons = [...html.matchAll(/<link rel="(?:icon|apple-touch-icon)"[^>]*href="([^"]+)"[^>]*>/g)]
        .map(([, href]) => href);
      const isAnswer = path.startsWith("/a/");
      const expected = ["favicon.ico", "favicon.svg", "180.png"].map((file) => `/brand-icons/${pageBrand}-${file}`);
      const correctIcons = isAnswer
        ? icons.length === 1 && icons[0].startsWith("data:image/svg+xml,")
        : icons.length === expected.length && expected.every((href) => icons.includes(href));
      const startOfBody = html.indexOf("<body");
      check(`${host}${isAnswer ? "/a/fictional-fixture" : path} declares only the expected icons in the initial head`,
        res.status === 200 && correctIcons && icons.every((href) => html.indexOf(href) < startOfBody),
        `status ${res.status}, icons ${icons.join(", ")}`);
    }
  }

  // Answer links. The server reads no record for the page, so both hosts start neutral: the neutral title,
  // a white browser color and no mark of either product. Only the link preview follows the host. These
  // ids are not UUIDs, so the server asks nobody for a name.
  const titleOf = (html) => html.match(/<title>([^<]*)<\/title>/)?.[1] ?? null;
  const ANSWER = "/a/fictional-fixture";
  const previews = {};
  for (const host of [GRILL, CLARIFY]) {
    const origin = `https://${host}`;
    const pages = {};
    for (const [name, path] of [["with a token", `${ANSWER}?t=fixture-token`], ["with no token", ANSWER]]) {
      const res = await get(host, "https", path);
      const html = res.body.toString();
      pages[name] = html;
      const firstScreen = name === "with a token" ? "Opening the link…" : "This link is unavailable.";
      check(`${host}${ANSWER} ${name} starts neutral`,
        res.status === 200 && titleOf(html) === "Answer link" && metaOf(html, "name", "theme-color") === "#ffffff"
        && html.includes('data-answer-look="neutral"') && html.includes(firstScreen) && !html.includes("data-brand=")
        && metaOf(html, "name", "robots") === "noindex, nofollow",
        `status ${res.status}, title ${titleOf(html)}, theme ${metaOf(html, "name", "theme-color")}, robots ${metaOf(html, "name", "robots")}`);
    }
    const fields = (html) => JSON.stringify(["og:title", "og:description", "og:image", "og:image:alt", "og:image:width", "og:image:height"].map((n) => metaOf(html, "property", n))
      .concat(["twitter:title", "twitter:description", "twitter:image", "twitter:image:alt", "twitter:card", "description"].map((n) => metaOf(html, "name", n))));
    check(`${host}${ANSWER} has the same preview with and without a token`, fields(pages["with a token"]) === fields(pages["with no token"]),
      `${fields(pages["with a token"])} vs ${fields(pages["with no token"])}`);

    const html = pages["with a token"];
    const clarify = host === CLARIFY;
    const title = clarify ? "A question for you." : "A quick question for you";
    const description = clarify ? "One question, a few choices. No app and no account." : "Takes 5 seconds — no sign-in required.";
    const ogImage = metaOf(html, "property", "og:image") ?? "";
    const twImage = metaOf(html, "name", "twitter:image") ?? "";
    check(`${host}${ANSWER} has the ${clarify ? "Please Clarify" : "Grill Them"} preview text`,
      metaOf(html, "property", "og:title") === title && metaOf(html, "name", "twitter:title") === title
      && metaOf(html, "property", "og:description") === description && metaOf(html, "name", "twitter:description") === description
      && metaOf(html, "property", "og:image:alt") === title && metaOf(html, "name", "twitter:image:alt") === title
      && metaOf(html, "property", "og:image:width") === "1200" && metaOf(html, "property", "og:image:height") === "630"
      && metaOf(html, "name", "twitter:card") === "summary_large_image",
      fields(html));
    check(`${host}${ANSWER} names its own preview images`,
      ogImage.startsWith(`${origin}${ANSWER}/opengraph-image`) && twImage.startsWith(`${origin}${ANSWER}/twitter-image`), `og:image ${ogImage}, twitter:image ${twImage}`);
    if (!ogImage.startsWith(origin) || !twImage.startsWith(origin)) continue;
    const og = await get(host, "https", ogImage.slice(origin.length).replace(/&amp;/g, "&"));
    const tw = await get(host, "https", twImage.slice(origin.length).replace(/&amp;/g, "&"));
    checkPng(`${host}${ANSWER}/opengraph-image`, og);
    checkPng(`${host}${ANSWER}/twitter-image`, tw);
    check(`${host}${ANSWER}/twitter-image matches /opengraph-image`, og.body.equals(tw.body), `${sha(og.body)} vs ${sha(tw.body)}`);
    // Another id that is not a UUID, a token in the address and plain http give the same bytes.
    for (const [why, proto, path] of [["another link", "https", "/a/another-fixture/opengraph-image"], ["a token in the address", "https", `${ANSWER}/opengraph-image?t=fixture-token`], ["plain http", "http", `${ANSWER}/opengraph-image`]]) {
      const other = await get(host, proto, path);
      check(`${host} preview image is the same for ${why}`, other.status === 200 && other.body.equals(og.body), `status ${other.status}, sha ${sha(other.body)} vs ${sha(og.body)}`);
    }
    previews[host] = og.body;
  }
  check("the Please Clarify link preview is not the Grill Them one", Boolean(previews[GRILL] && previews[CLARIFY]) && !previews[GRILL].equals(previews[CLARIFY]), "same bytes or a missing image");
  check("an answer link with an id that is not a UUID asks nobody for a name", stubCalls.length === 0, `${stubCalls.length} requests`);

  // The first name on a Please Clarify link preview. The page and the picture ask the stand-in with the id
  // only. The token of the link goes nowhere, and each reply that is not a usable first name gives the
  // anonymous preview.
  const NAMED_TITLE = "Maya has a question for you.";
  const ANONYMOUS_TITLE = "A question for you.";
  const titlesOf = (html) => [metaOf(html, "property", "og:title"), metaOf(html, "name", "twitter:title"), metaOf(html, "property", "og:image:alt"), metaOf(html, "name", "twitter:image:alt")];
  const previewOf = (html) => JSON.stringify(titlesOf(html).concat(metaOf(html, "property", "og:description"), metaOf(html, "name", "twitter:description"), metaOf(html, "name", "description")));
  const imageOf = async (host, html, name) => {
    const address = metaOf(html, name === "og:image" ? "property" : "name", name) ?? "";
    const origin = `https://${host}`;
    return address.startsWith(origin) ? get(host, "https", address.slice(origin.length).replace(/&amp;/g, "&")) : { status: 0, headers: {}, body: Buffer.alloc(0) };
  };
  {
    const tokenPage = await get(CLARIFY, "https", `/a/${NAMED}?t=fixture-token`);
    const barePage = await get(CLARIFY, "https", `/a/${NAMED}`);
    check("both named preview pages return 200", tokenPage.status === 200 && barePage.status === 200);
    const withToken = tokenPage.body.toString();
    const noToken = barePage.body.toString();
    check(`${CLARIFY} names the asker in the preview of a link that has a name`,
      titlesOf(withToken).every((t) => t === NAMED_TITLE) && metaOf(withToken, "property", "og:description") === "One question, a few choices. No app and no account.",
      previewOf(withToken));
    // The name is in the preview title and nowhere else on the page.
    check(`${CLARIFY} keeps the neutral page title for a link that has a name`, titleOf(withToken) === "Answer link" && withToken.includes('data-answer-look="neutral"')
      && !withToken.replaceAll(NAMED_TITLE, "").includes("Maya"), `title ${titleOf(withToken)}`);
    check(`${CLARIFY} gives a link that has a name the same preview with and without a token`, previewOf(withToken) === previewOf(noToken), `${previewOf(withToken)} vs ${previewOf(noToken)}`);
    const og = await imageOf(CLARIFY, withToken, "og:image");
    const tw = await imageOf(CLARIFY, withToken, "twitter:image");
    checkPng(`${CLARIFY}/a/<named>/opengraph-image`, og);
    check(`${CLARIFY}/a/<named>/twitter-image matches /opengraph-image`, og.status === 200 && tw.status === 200 && og.body.equals(tw.body), `${sha(og.body)} vs ${sha(tw.body)}`);
    check(`${CLARIFY} preview image of a link that has a name is not the anonymous one`, og.status === 200 && Boolean(previews[CLARIFY]) && !og.body.equals(previews[CLARIFY]), `sha ${sha(og.body)}`);
    const review = await get(CLARIFY, "https", "/a/review/link-preview?name=Maya", undefined, preview);
    check(`${CLARIFY} preview image of a link that has a name is the reviewed named picture`, review.status === 200 && og.body.equals(review.body), `${sha(og.body)} vs ${sha(review.body)}`);
    const tokened = await get(CLARIFY, "https", `/a/${NAMED}/opengraph-image?t=fixture-token`);
    check(`${CLARIFY} preview image of a link that has a name is the same with a token in the address`, tokened.status === 200 && tokened.body.equals(og.body), `status ${tokened.status}, sha ${sha(tokened.body)}`);

    for (const [why, id] of [["no name", UNKNOWN], ["a failed read", FAILING], ["a value that is not a first name", NOT_A_NAME], ["a late reply", SLOW]]) {
      const page = await get(CLARIFY, "https", `/a/${id}?t=fixture-token`);
      const html = page.body.toString();
      check(`${CLARIFY} gives the anonymous preview text for ${why}`, page.status === 200 && titlesOf(html).every((t) => t === ANONYMOUS_TITLE) && !html.includes("Maya") && !html.includes("example.com"), previewOf(html));
      const image = await get(CLARIFY, "https", `/a/${id}/opengraph-image`);
      check(`${CLARIFY} gives the anonymous preview image for ${why}`, image.status === 200 && Boolean(previews[CLARIFY]) && image.body.equals(previews[CLARIFY]), `status ${image.status}, sha ${sha(image.body)}`);
    }
    const more = (await get(CLARIFY, "https", `/a/${MORE_FIELDS}`)).body.toString();
    check(`${CLARIFY} shows only the first name when the reply holds more fields`, titlesOf(more).every((t) => t === NAMED_TITLE) && !more.includes("Fixture") && !more.includes("fictional question"), previewOf(more));

    // What the stand-in got: a GET of /functions/v1/preview with the id and nothing more.
    const known = [NAMED, UNKNOWN, FAILING, NOT_A_NAME, MORE_FIELDS, SLOW];
    const plain = stubCalls.length > 0 && stubCalls.every((call) => call.method === "GET" && call.path === "/functions/v1/preview"
      && known.some((id) => call.query === `?id=${id}`));
    check("each request for a name is a GET with the id only", plain, JSON.stringify(stubCalls.map((call) => `${call.method} ${call.path}${call.query}`).slice(0, 5)));
    const sent = JSON.stringify(stubCalls);
    check("no request for a name holds the token of the link or a credential", !sent.includes("fixture-token")
      && stubCalls.every((call) => !("authorization" in call.headers) && !("apikey" in call.headers) && !("cookie" in call.headers)),
      "a token or a credential header went to the stand-in");
    check("no request for a name holds the host or the address of the visitor",
      stubCalls.every((call) => !Object.keys(call.headers).some((name) => name.startsWith("x-forwarded") || name === "referer")), "a forwarded header went to the stand-in");

    // Grill Them asks nobody: its link preview stays the same for the id that has a name.
    const before = stubCalls.length;
    const grill = (await get(GRILL, "https", `/a/${NAMED}?t=fixture-token`)).body.toString();
    const grillImage = await get(GRILL, "https", `/a/${NAMED}/opengraph-image`);
    check(`${GRILL} keeps the Grill Them preview for a link that has a name`, titlesOf(grill).every((t) => t === "A quick question for you") && !grill.includes("Maya")
      && grillImage.status === 200 && Boolean(previews[GRILL]) && grillImage.body.equals(previews[GRILL]), previewOf(grill));
    check(`${GRILL} asks nobody for a name`, stubCalls.length === before, `${stubCalls.length - before} requests`);
  }

  // Review routes on a production build that is not a Vercel preview deployment: every one answers 404,
  // with or without a query, for a real state name and for an unknown one.
  const REVIEW_STATES = ["loading", "unavailable", "read-failure", "question", "questions", "sent", "answered", "expired"];
  for (const host of [GRILL, CLARIFY]) {
    const closed = [
      ...REVIEW_STATES.map((state) => `/a/review/${state}`),
      "/a/review/question?brand=please-clarify", "/a/review/question?brand=grill-them", "/a/review/nothing",
      "/a/review/link-preview", "/a/review/link-preview?name=Maya", "/a/review/link-preview?name=maya%40example.com",
    ];
    for (const path of closed) {
      const res = await get(host, "https", path);
      const body = res.body.toString();
      check(`${host}${path} is not found on a production build`, res.status === 404 && res.headers["content-type"] !== "image/png"
        && !body.includes("data-answer-look") && !body.includes("data-brand=") && !body.includes("Which day works"),
        `status ${res.status}, type ${res.headers["content-type"]}`);
    }
    // The answer link itself stays open there.
    const answer = await get(host, "https", ANSWER);
    check(`${host}${ANSWER} is open on a production build`, answer.status === 200, `status ${answer.status}`);
  }

  // Review screens on the preview server: each one is neutral on both hosts until a brand is asked for,
  // and the review image is the picture that a Please Clarify link shows.
  const fromPreview = (host, proto, path) => get(host, proto, path, undefined, preview);
  for (const host of [GRILL, CLARIFY]) {
    for (const state of REVIEW_STATES) {
      const res = await fromPreview(host, "https", `/a/review/${state}`);
      const html = res.body.toString();
      const icons = [...html.matchAll(/<link rel="(?:icon|apple-touch-icon)"[^>]*href="([^"]+)"[^>]*>/g)].map(([, href]) => href);
      check(`${host}/a/review/${state} is neutral`, res.status === 200 && titleOf(html) === "Answer link" && html.includes('data-answer-look="neutral"')
        && !html.includes("data-brand=") && icons.length === 1 && icons[0].startsWith("data:image/svg+xml,"),
        `status ${res.status}, title ${titleOf(html)}, icons ${icons.join(", ")}`);
    }
    const branded = (await fromPreview(host, "https", "/a/review/question?brand=please-clarify")).body.toString();
    check(`${host}/a/review/question?brand=please-clarify shows the Please Clarify page`, branded.includes('data-brand="please-clarify"') && !branded.includes('data-answer-look="neutral"'), "not the Please Clarify page");
    const unknown = (await fromPreview(host, "https", "/a/review/question?brand=something-else")).body.toString();
    check(`${host}/a/review/question?brand=something-else stays neutral`, unknown.includes('data-answer-look="neutral"') && !unknown.includes("data-brand="), "not neutral");
    const missing = await fromPreview(host, "https", "/a/review/nothing");
    check(`${host}/a/review/nothing is not found`, missing.status === 404, `status ${missing.status}`);
    const image = await fromPreview(host, "https", "/a/review/link-preview");
    checkPng(`${host}/a/review/link-preview`, image);
    check(`${host}/a/review/link-preview is the Please Clarify link preview`, Boolean(previews[CLARIFY]) && image.body.equals(previews[CLARIFY]), `sha ${sha(image.body)}`);
    const named = await fromPreview(host, "https", "/a/review/link-preview?name=Maya");
    checkPng(`${host}/a/review/link-preview?name=Maya`, named);
    check(`${host}/a/review/link-preview?name=Maya is the named form`, named.status === 200 && !named.body.equals(image.body), "same bytes as the anonymous form");
    const refused = await fromPreview(host, "https", "/a/review/link-preview?name=maya%40example.com");
    check(`${host}/a/review/link-preview refuses a name that is not a first name`, refused.status === 200 && refused.body.equals(image.body), `sha ${sha(refused.body)}`);
  }

  // The image bytes do not depend on the forwarded protocol.
  check("Please Clarify card is the same over http and https", cards["clarify-http"] === cards["clarify-https"], JSON.stringify(cards));
  check("Grill Them card is the same over http and https", cards["grill-http"] === cards["grill-https"], JSON.stringify(cards));
  console.log(`cards: ${JSON.stringify(cards)}`);
} catch (error) {
  failures.push(String(error?.stack ?? error));
  console.error(error);
} finally {
  server.child.kill();
  preview.child.kill();
  stub.close();
  stub.closeAllConnections();
}

const errors = serverLog.split("\n").filter((l) => /error|EPROTO|⨯/i.test(l));
check("server log has no errors", errors.length === 0, errors.slice(0, 5).join(" | "));
console.log(`\n${passed} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
