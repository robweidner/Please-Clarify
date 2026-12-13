// Run: npm test
// Tests the parts of the hosted check (scripts/eval.mjs) that need no deployed service. No test here
// sends a request.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { clarifyMetadataFor } from "@/app/clarify/metadata";
import ClarifyLanding from "@/components/ClarifyLanding";
import { SAMPLES, clientWorkSampleId, sampleById } from "@/lib/clarify/samples";
import { resolveBrand } from "@/lib/cloud/brand";
import { cardLabel, sampleCards } from "../scripts/clarify-samples.mjs";
import { clarifySurface, hasPricing } from "../scripts/clarify-surface.mjs";

const q = (id: string) => sampleById(id).question;
const attr = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

// The landing page as the server sends it for one sample: the real component in the body, and in the head
// the tags that Next.js writes from the page's own metadata.
function landingPage(id: string) {
  const meta = clarifyMetadataFor("grillthem.app") as unknown as {
    title: string; description: string; applicationName: string;
    openGraph: { title: string; description: string; siteName: string; images: { url: string }[] };
    twitter: { title: string };
  };
  const tags = [
    `<title>${meta.title}</title>`,
    `<meta name="description" content="${attr(meta.description)}"/>`,
    `<meta name="application-name" content="${attr(meta.applicationName)}"/>`,
    `<meta property="og:title" content="${attr(meta.openGraph.title)}"/>`,
    `<meta property="og:description" content="${attr(meta.openGraph.description)}"/>`,
    `<meta property="og:site_name" content="${attr(meta.openGraph.siteName)}"/>`,
    `<meta property="og:image" content="https://grillthem.app${meta.openGraph.images[0].url}"/>`,
    `<meta name="twitter:title" content="${attr(meta.twitter.title)}"/>`,
  ];
  const body = renderToString(createElement(ClarifyLanding, { sample: id }));
  return `<!DOCTYPE html><html lang="en"><head>${tags.join("")}</head><body>${body}</body></html>`;
}

// The full check of the landing page, as scripts/eval.mjs runs it on a reply of the deployed service. The
// header is the one that proxy.ts sets for this page.
const check = (html: string) =>
  clarifySurface({ error: false, status: 200, text: html, headers: { "x-brand-variant": resolveBrand({ pathname: "/clarify" }) } });
// Puts more HTML at the end of the page's main element.
const withMore = (html: string, more: string) => {
  assert.equal(html.split("</main>").length, 2);
  return html.replace("</main>", `${more}</main>`);
};
// Puts other words in the place of words that are on the page one time.
const swap = (html: string, words: string, other: string) => {
  assert.equal(html.split(words).length, 2, words);
  return html.replace(words, other);
};
const without = (html: string, words: string) => swap(html, words, "");

// A request with no cookie gets a sample at random, so the check must pass for each of the five.
describe("hosted check of the landing page", () => {
  it("passes for every sample that a visitor can get", () => {
    for (const s of SAMPLES) {
      const result = check(landingPage(s.id));
      assert.deepEqual(
        { pass: result.pass, dedicated: result.dedicated, warm: result.warm, missing: result.missing, retired: result.retired,
          samples: result.samples, pricing: result.pricing, leaks: result.leaks, brandHeader: result.brandHeader },
        { pass: true, dedicated: true, warm: true, missing: [], retired: [],
          samples: [s.id, clientWorkSampleId(s.id)], pricing: false, leaks: [], brandHeader: true },
        s.id,
      );
    }
  });

  it("passes for the sample that has the choice Pricing, which the rule for every other page refuses", () => {
    const html = landingPage("workshop");
    assert.ok(sampleById("workshop").options.includes("Pricing"));
    assert.equal(hasPricing(html), true);
    assert.equal(check(html).pricing, false);
  });

  it("fails for a pricing section, with each sample", () => {
    const sections = [
      `<section id="pricing"><h2>Plans</h2></section>`,
      `<section><h2>Pricing</h2></section>`,
      `<p>See our pricing.</p>`,
      `<a href="/pricing">Plans</a>`,
      `<a href="#pricing">Plans</a>`,
      `<section class="pricing-table"><h2>Plans</h2></section>`,
      `<section hidden=""><h2>Pricing</h2></section>`,
      `<img alt="Pricing table" src="/plans.png"/>`,
      `<script>self.plans = { pricing: [9, 29] }</script>`,
    ];
    for (const s of SAMPLES) {
      for (const section of sections) {
        const result = check(withMore(landingPage(s.id), section));
        assert.deepEqual({ pass: result.pass, pricing: result.pricing }, { pass: false, pricing: true }, `${s.id} ${section}`);
      }
    }
  });

  it("fails when a sample card holds the word in other words than its own", () => {
    const html = landingPage("workshop");
    const fails = (page: string) => {
      const result = check(page);
      assert.deepEqual({ pass: result.pass, pricing: result.pricing }, { pass: false, pricing: true });
    };
    // In the words that a visitor reads. React puts a comment on each side of a value in the page source.
    fails(swap(html, "Pricing<!-- -->.</span>", "Pricing<!-- -->.</span> Our pricing starts low."));
    // In the label of the card.
    const label = cardLabel(sampleById("workshop"));
    fails(swap(html, `aria-label="${attr(label)}"`, `aria-label="${attr(label)} See our pricing."`));
  });

  it("fails when a question is missing", () => {
    const result = check(without(landingPage("counters"), `>${q("permit")}<`));
    assert.deepEqual({ pass: result.pass, warm: result.warm, samples: result.samples }, { pass: false, warm: false, samples: ["counters"] });
    assert.deepEqual(result.missing, [q("permit")]);
  });

  it("fails when a line of the released copy is missing", () => {
    const result = check(without(landingPage("logo"), "Easy to ask, easier to answer"));
    assert.deepEqual({ pass: result.pass, warm: result.warm, missing: result.missing }, { pass: false, warm: false, missing: ["Easy to ask, easier to answer"] });
  });

  it("fails for retired copy", () => {
    const result = check(withMore(landingPage("extension"), "<p>Your client answers in five seconds.</p>"));
    assert.deepEqual({ pass: result.pass, warm: result.warm }, { pass: false, warm: false });
    assert.deepEqual(result.retired, [String(/five seconds/i), String(/\bseconds\b/i)]);
  });

  it("fails when Grill Them is on the page outside the footer link", () => {
    const leak = check(withMore(landingPage("permit"), "<p>Built on Grill Them.</p>"));
    assert.equal(leak.pass, false);
    assert.equal(leak.leaks.length, 1);
    assert.match(leak.leaks[0], /Built on Grill Them\./);
    const noLink = check(without(landingPage("permit"), "← Open-source developer core: Grill Them"));
    assert.equal(noLink.pass, false);
    assert.deepEqual(noLink.leaks, ["footer links to Grill Them: 0"]);
  });

  it("fails without the Please Clarify brand header", () => {
    const result = clarifySurface({ error: false, status: 200, text: landingPage("counters"), headers: { "x-brand-variant": "grill-them" } });
    assert.deepEqual({ pass: result.pass, brandHeader: result.brandHeader }, { pass: false, brandHeader: false });
  });
});

describe("hosted check of the landing page cards", () => {
  it("fails when a question is on the page twice, or the Client work card is the wrong sample", () => {
    assert.deepEqual(sampleCards(`${q("logo")} ${q("permit")} ${q("logo")}`), { ok: false, shown: ["logo", "permit", "logo"] });
    assert.equal(sampleCards(`${q("permit")} ${q("permit")}`).ok, false);
    assert.equal(sampleCards(`${q("logo")} ${q("counters")}`).ok, false);
    assert.equal(sampleCards(`${q("permit")} ${q("extension")}`).ok, false);
  });

  it("fails when a card is missing", () => {
    assert.deepEqual(sampleCards(q("permit")), { ok: false, shown: ["permit"] });
    assert.deepEqual(sampleCards("No sample question here."), { ok: false, shown: [] });
  });
});

describe("hosted check opt-in", () => {
  const observer = new URL("./network-observer.mjs", import.meta.url).href;
  // The observer refuses each attempt before it leaves the process. This address is a second safeguard:
  // it is on this machine, and port 2 takes no connection. fetch refuses some ports itself, port 9 for
  // one, before it opens a connection. Port 2 is not one of them, so the observer sees a fetch to it.
  const closed = "http://127.0.0.1:2";

  // Runs node with the observer loaded, and with no variable of this shell: an EVAL_LIVE=1 there does not
  // reach the child. Returns each network attempt of the child.
  function observed(args: string[]) {
    const dir = mkdtempSync(join(tmpdir(), "network-"));
    const log = join(dir, "attempts");
    try {
      const { status, stdout, stderr } = spawnSync(process.execPath, ["--import", observer, ...args], {
        env: { NODE_ENV: "test", NETWORK_LOG: log, BASE_URL: closed, SUPABASE_URL: closed, CLARIFY_URL: closed },
        encoding: "utf8",
        timeout: 30_000,
      });
      return { status, stdout, stderr, attempts: existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [] };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // Without this test, an empty list in the next test can mean that the observer sees nothing.
  // scripts/eval.mjs sends each request with fetch.
  it("has an observer that sees a request by fetch, by node:http and by node:https", () => {
    const script = `
      const replies = [];
      const none = () => {};
      await fetch(process.env.BASE_URL).then(() => replies.push("fetch"), none);
      for (const name of ["http", "https"]) {
        const { get } = await import("node:" + name);
        await new Promise((done) => {
          try {
            get(process.env.BASE_URL.replace("http:", name + ":"), () => done(replies.push(name))).on("error", done);
          } catch {
            done();
          }
        });
      }
      await fetch("https://name.invalid/").then(() => replies.push("fetch"), none);
      console.log(JSON.stringify(replies));
    `;
    const { status, stdout, attempts } = observed(["--input-type=module", "--eval", script]);
    assert.equal(status, 0);
    assert.deepEqual(attempts, ["connect 127.0.0.1:2", "connect 127.0.0.1:2", "connect 127.0.0.1:2", "connect name.invalid:443"]);
    assert.deepEqual(JSON.parse(stdout), []);
  });

  it("sends no request and exits with status 2 without EVAL_LIVE=1 or --live", () => {
    const { status, stdout, stderr, attempts } = observed([fileURLToPath(new URL("../scripts/eval.mjs", import.meta.url))]);
    assert.deepEqual(attempts, []);
    assert.equal(status, 2);
    assert.match(stderr, /NOT RUN: 0 checks ran\. This is not a pass\./);
    assert.match(stderr, /Set EVAL_LIVE=1 or pass --live to run it\. No request was sent\./);
    assert.equal(stdout, "");
  });
});
