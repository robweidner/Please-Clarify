// Local production check for the two hosts. Run it after `npm run build`:
//   npm run test:hosts            (redirect switch off: CLARIFY_REDIRECT_ORIGIN unset)
//   npm run test:hosts:redirect   (redirect switch on: CLARIFY_REDIRECT_ORIGIN=https://pleaseclarify.com)
// It starts `next start` on a free local port, asks for each route with a grillthem.app or a
// pleaseclarify.com Host header, and does that once as plain HTTP and once as a TLS-terminating proxy
// would (x-forwarded-proto: https). It also sends look-alike hosts, which must never redirect.
// It calls no hosted service.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { request } from "node:http";
import { createServer } from "node:net";

const GRILL = "grillthem.app";
const CLARIFY = "pleaseclarify.com";
const PROTOS = ["http", "https"];
const REDIRECT_ON = process.argv.includes("--redirect-on");
const PC_HOME = "https://pleaseclarify.com/?utm_source=x";
const LOOK_ALIKES = ["pleaseclarify.com.evil.example", "evil-pleaseclarify.com", "pleaseclarify.com:8443",
  "grillthem.app.evil.example", "evil-grillthem.app", "grillthem.app:8443"];

const port = await new Promise((resolve) => {
  const probe = createServer().listen(0, "127.0.0.1", () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});

const env = { ...process.env, PORT: String(port), NODE_ENV: "production" };
if (REDIRECT_ON) env.CLARIFY_REDIRECT_ORIGIN = "https://pleaseclarify.com";
else delete env.CLARIFY_REDIRECT_ORIGIN;
console.log(`redirect switch ${REDIRECT_ON ? "on" : "off"}`);
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port), "-H", "127.0.0.1"], { env, stdio: ["ignore", "pipe", "pipe"] });
let serverLog = "";
server.stdout.on("data", (d) => (serverLog += d));
server.stderr.on("data", (d) => (serverLog += d));

function get(host, proto, path, extraHeaders) {
  const headers = { host, "x-forwarded-host": host, ...extraHeaders };
  if (proto === "https") Object.assign(headers, { "x-forwarded-proto": "https", "x-forwarded-port": "443" });
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path, headers }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on("error", reject);
    req.end();
  });
}

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error(`next start exited early:\n${serverLog}`);
    try {
      await get(GRILL, "http", "/clarify/stats");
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
  await waitForServer();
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

    // Please Clarify pages: the home page carries its own address, and /clarify moves to it at the fixed origin.
    const pcHome = await get(CLARIFY, proto, "/");
    const pcHtml = pcHome.body.toString();
    check(`${tag(CLARIFY, "/")} is the Please Clarify home`, pcHome.status === 200 && canonicalOf(pcHtml) === "https://pleaseclarify.com"
      && metaOf(pcHtml, "property", "og:image") === "https://pleaseclarify.com/clarify/social-card",
      `status ${pcHome.status}, canonical ${canonicalOf(pcHtml)}, og:image ${metaOf(pcHtml, "property", "og:image")}`);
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

  // The image bytes do not depend on the forwarded protocol.
  check("Please Clarify card is the same over http and https", cards["clarify-http"] === cards["clarify-https"], JSON.stringify(cards));
  check("Grill Them card is the same over http and https", cards["grill-http"] === cards["grill-https"], JSON.stringify(cards));
  console.log(`cards: ${JSON.stringify(cards)}`);
} catch (error) {
  failures.push(String(error?.stack ?? error));
  console.error(error);
} finally {
  server.kill();
}

const errors = serverLog.split("\n").filter((l) => /error|EPROTO|⨯/i.test(l));
check("server log has no errors", errors.length === 0, errors.slice(0, 5).join(" | "));
console.log(`\n${passed} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
