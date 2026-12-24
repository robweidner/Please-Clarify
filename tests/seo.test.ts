// Run: npm test
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { CLARIFY_ORIGIN } from "@/lib/cloud/domains";
import {
  CLARIFY_DEFINITION, CLARIFY_FAQ, homeJsonLd, llmsTxt, robotsTxt, sitemapPaths, sitemapXml,
} from "@/lib/cloud/seo";

const SAVED = process.env.CLARIFY_REDIRECT_ORIGIN;
beforeEach(() => { delete process.env.CLARIFY_REDIRECT_ORIGIN; });
afterEach(() => {
  if (SAVED === undefined) delete process.env.CLARIFY_REDIRECT_ORIGIN;
  else process.env.CLARIFY_REDIRECT_ORIGIN = SAVED;
});

const FORBIDDEN = /—|cheap|affordable|fraction of the cost|not just/i;

describe("robots, sitemap and llms follow the host", () => {
  it("names Please Clarify files on a pleaseclarify host", () => {
    for (const host of ["pleaseclarify.com", "www.pleaseclarify.com", "PleaseClarify.com"]) {
      const robots = robotsTxt(host);
      assert.match(robots, /User-agent: \*/);
      assert.match(robots, /Allow: \//);
      assert.match(robots, /Sitemap: https:\/\/pleaseclarify\.com\/sitemap\.xml/);
      assert.doesNotMatch(robots, /grillthem\.app/);
      assert.deepEqual(sitemapPaths(host), ["/"]);
      assert.match(sitemapXml(host), /<loc>https:\/\/pleaseclarify\.com<\/loc>/);
      assert.doesNotMatch(sitemapXml(host), /grillthem\.app|\/a\/|\/app/);
      const llms = llmsTxt(host);
      assert.match(llms, /^# Please Clarify/m);
      assert.match(llms, /Ask your client one clear question with a few choices/);
      assert.match(llms, /\[Grill Them\]\(https:\/\/grillthem\.app\)/);
      assert.doesNotMatch(llms, FORBIDDEN);
    }
  });

  it("names Grill Them files on grillthem.app and on hosts that are not Please Clarify", () => {
    for (const host of ["grillthem.app", "www.grillthem.app", "localhost:3000", "evil-pleaseclarify.com", null]) {
      const robots = robotsTxt(host);
      assert.match(robots, /Sitemap: https:\/\/grillthem\.app\/sitemap\.xml/);
      assert.doesNotMatch(robots, /pleaseclarify\.com/);
      const llms = llmsTxt(host);
      assert.match(llms, /^# Grill Them/m);
      assert.match(llms, /Stop being the copy-paste bottleneck between two AIs/);
      assert.match(llms, /\[Please Clarify\]\(https:\/\/pleaseclarify\.com\)/);
      assert.doesNotMatch(llms, FORBIDDEN);
    }
  });

  it("lists /clarify on Grill Them only while that address still serves the page", () => {
    assert.deepEqual(sitemapPaths("grillthem.app"), ["/", "/clarify"]);
    assert.match(sitemapXml("grillthem.app"), /<loc>https:\/\/grillthem\.app\/clarify<\/loc>/);
    process.env.CLARIFY_REDIRECT_ORIGIN = CLARIFY_ORIGIN;
    assert.deepEqual(sitemapPaths("grillthem.app"), ["/"]);
    assert.doesNotMatch(sitemapXml("grillthem.app"), /\/clarify/);
    assert.deepEqual(sitemapPaths("pleaseclarify.com"), ["/"]);
  });
});

describe("homepage structured data", () => {
  it("gives each product Organization, WebSite and SoftwareApplication, with no sameAs", () => {
    for (const [brand, host, url] of [
      ["please-clarify", "pleaseclarify.com", "https://pleaseclarify.com"],
      ["please-clarify", "grillthem.app", "https://grillthem.app/clarify"],
      ["grill-them", "grillthem.app", "https://grillthem.app"],
    ] as const) {
      const data = homeJsonLd(brand, host);
      const types = data["@graph"].map((node) => node["@type"]);
      assert.ok(types.includes("Organization"), brand);
      assert.ok(types.includes("WebSite"), brand);
      assert.ok(types.includes("SoftwareApplication"), brand);
      const json = JSON.stringify(data);
      assert.match(json, new RegExp(url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
      assert.doesNotMatch(json, /sameAs|relatedLink|isRelatedTo|subjectOf/);
      assert.doesNotMatch(json, /—/);
      if (brand === "please-clarify") {
        assert.ok(types.includes("FAQPage"));
        assert.doesNotMatch(json, /"Grill Them"/);
        for (const item of CLARIFY_FAQ) {
          assert.match(json, new RegExp(item.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
          assert.match(json, new RegExp(item.a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
        }
      } else {
        assert.equal(types.includes("FAQPage"), false);
      }
    }
  });

  it("keeps the Please Clarify definition to one sentence of existing wording", () => {
    assert.equal(CLARIFY_DEFINITION.endsWith("."), true);
    assert.equal(CLARIFY_DEFINITION.slice(0, -1).includes("."), false);
    assert.match(CLARIFY_DEFINITION, /one clear question with a few choices/);
    assert.match(CLARIFY_DEFINITION, /no app and no account/);
    assert.doesNotMatch(CLARIFY_DEFINITION, FORBIDDEN);
    for (const item of CLARIFY_FAQ) {
      assert.doesNotMatch(item.q, FORBIDDEN);
      assert.doesNotMatch(item.a, FORBIDDEN);
      assert.doesNotMatch(`${item.q} ${item.a}`, /grill/i);
    }
  });
});
