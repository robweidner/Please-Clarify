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
import { previewTitle } from "@/lib/clarify/preview";
import {
  ANONYMOUS_PREVIEW, ANSWER_FIELDS, NO_CREDENTIAL_DETAIL, QUESTION_FIELDS, ROW_FIELDS, answerFieldsIn, clarifyLinks, clarifyStatus,
  namedPreview, previewName, previewShows, refusedStatus,
} from "../scripts/answer-link-checks.mjs";
// The link rule of the grill function itself. The file has no import and reads no environment.
import { GRILL_SITE, answerPageUrl, siteBase } from "../supabase/functions/_shared/links";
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

// A reply as scripts/eval.mjs holds it.
const reply = (status: number, json: unknown) => ({ error: false, status, json, text: JSON.stringify(json) });

describe("hosted check of a refused status reply", () => {
  const noCredential = { error: "unauthorized", detail: NO_CREDENTIAL_DETAIL };
  const wrongToken = { error: "unauthorized" };

  it("knows the words of the status function for a call with no credential", () => {
    const source = readFileSync(new URL("../supabase/functions/status/index.ts", import.meta.url), "utf8");
    assert.equal(source.split(`detail: ${JSON.stringify(NO_CREDENTIAL_DETAIL)},`).length, 2);
    // The reply to a wrong credential, in the same file.
    assert.equal(source.split(`return json({ error: "unauthorized" }, 401);`).length, 2);
  });

  it("passes for each refusal as the status function sends it", () => {
    assert.deepEqual(refusedStatus(reply(401, noCredential), "no-credential"), { pass: true, keys: ["detail", "error"], rowFields: [], detail: "401; fields: detail, error" });
    assert.deepEqual(refusedStatus(reply(401, wrongToken), "wrong-token"), { pass: true, keys: ["error"], rowFields: [], detail: "401; fields: error" });
  });

  it("fails when one refusal has the body of the other", () => {
    assert.equal(refusedStatus(reply(401, wrongToken), "no-credential").pass, false);
    assert.equal(refusedStatus(reply(401, noCredential), "wrong-token").pass, false);
  });

  it("fails for other words, another error or another status", () => {
    assert.equal(refusedStatus(reply(401, { ...noCredential, detail: "Sign in first." }), "no-credential").pass, false);
    assert.equal(refusedStatus(reply(401, { ...noCredential, error: "forbidden" }), "no-credential").pass, false);
    assert.equal(refusedStatus(reply(401, { error: "not_found" }), "wrong-token").pass, false);
    for (const status of [200, 400, 403, 404, 500]) {
      assert.equal(refusedStatus(reply(status, noCredential), "no-credential").pass, false, String(status));
      assert.equal(refusedStatus(reply(status, wrongToken), "wrong-token").pass, false, String(status));
    }
    assert.equal(refusedStatus({ ...reply(401, wrongToken), error: true }, "wrong-token").pass, false);
    for (const body of [null, undefined, "unauthorized", [], ["error"], {}]) assert.equal(refusedStatus(reply(401, body), "wrong-token").pass, false, JSON.stringify(body));
  });

  it("fails for every field of a clarification, with or without a value, and names it", () => {
    for (const field of ROW_FIELDS) {
      for (const value of ["x", null, "", 0, false]) {
        const bare = refusedStatus(reply(401, { ...noCredential, [field]: value }), "no-credential");
        assert.deepEqual({ pass: bare.pass, rowFields: bare.rowFields }, { pass: false, rowFields: [field] }, field);
        const wrong = refusedStatus(reply(401, { ...wrongToken, [field]: value }), "wrong-token");
        assert.deepEqual({ pass: wrong.pass, rowFields: wrong.rowFields }, { pass: false, rowFields: [field] }, field);
        assert.match(wrong.detail, new RegExp(`row fields: ${field}$`));
      }
    }
    // A field that is not a field of the clarification fails too: the body must be exact.
    assert.equal(refusedStatus(reply(401, { ...wrongToken, hint: "x" }), "wrong-token").pass, false);
  });

  it("lists every field that the status function reads or adds", () => {
    const source = readFileSync(new URL("../supabase/functions/status/index.ts", import.meta.url), "utf8");
    // The read of one clarification is the one that names the most columns.
    const select = [...source.matchAll(/select=([a-z_,]+)/g)].map((m) => m[1].split(",")).sort((x, y) => y.length - x.length)[0] ?? [];
    assert.ok(select.length > 10, select.join(","));
    // The reply never holds a hash or an account id. It holds the id as request_id.
    const never = ["id", "asker_user_id", "read_token_hash", "token_hash", "recipient_user_id"];
    for (const column of select.filter((c) => !never.includes(c))) assert.ok(ROW_FIELDS.includes(column), column);
    for (const added of ["request_id", "untrusted_note"]) assert.ok(ROW_FIELDS.includes(added), added);
  });
});

describe("hosted check of the first name on a link preview", () => {
  const created = (extra: Record<string, unknown>) => reply(201, { request_id: "id-1", ...extra });

  it("knows the two sentences of the preview as the web app writes them", () => {
    assert.equal(ANONYMOUS_PREVIEW, previewTitle());
    assert.equal(ANONYMOUS_PREVIEW, previewTitle(null));
    for (const name of ["Eval", "Maya", "Zoë"]) assert.equal(namedPreview(name), previewTitle(name), name);
  });

  it("reads the field of the create reply as the grill function writes it", () => {
    const source = readFileSync(new URL("../supabase/functions/grill/index.ts", import.meta.url), "utf8");
    assert.match(source, /\bpreview_first_name,\n/);
    assert.equal(source.split('return json({ error: "invalid_public_first_name"').length, 2);
  });

  it("passes for a create reply that holds exactly the expected name, or null for the anonymous preview", () => {
    assert.deepEqual(previewName(created({ preview_first_name: null }), null), { pass: true, present: true, detail: "201; preview_first_name=null" });
    assert.deepEqual(previewName(created({ preview_first_name: "Eval" }), "Eval"), { pass: true, present: true, detail: '201; preview_first_name="Eval"' });
  });

  it("fails when the service stored a name for a caller that must get none, or another name, or no field", () => {
    assert.equal(previewName(created({ preview_first_name: "Eval" }), null).pass, false);
    assert.equal(previewName(created({ preview_first_name: null }), "Eval").pass, false);
    assert.equal(previewName(created({ preview_first_name: "Eval [EVAL]" }), "Eval").pass, false);
    assert.equal(previewName(created({ preview_first_name: "eval" }), "Eval").pass, false);
    // A service without the change sends no such field. That is not the same as a null.
    assert.deepEqual(previewName(created({}), null), { pass: false, present: false, detail: "status 201; preview_first_name is absent; expected null" });
    for (const value of [undefined, "", 0, false, [], {}]) assert.equal(previewName(created({ preview_first_name: value }), null).pass, false, JSON.stringify(value));
    for (const status of [200, 400, 429, 500]) assert.equal(previewName({ ...created({ preview_first_name: null }), status }, null).pass, false, String(status));
    assert.equal(previewName({ ...created({ preview_first_name: null }), error: true }, null).pass, false);
    for (const res of [null, undefined, reply(201, null), reply(201, [])]) assert.equal(previewName(res, null).pass, false);
  });

  it("passes for a page whose two preview titles are exactly the expected sentence", () => {
    assert.deepEqual(previewShows(["A question for you.", "A question for you."], null), { pass: true, want: "A question for you." });
    assert.deepEqual(previewShows(["Eval has a question for you.", "Eval has a question for you."], "Eval"), { pass: true, want: "Eval has a question for you." });
  });

  it("fails for a page that shows a name without the permission, another name, or one title only", () => {
    assert.equal(previewShows(["Eval has a question for you.", "Eval has a question for you."], null).pass, false);
    assert.equal(previewShows(["A question for you.", "A question for you."], "Eval").pass, false);
    assert.equal(previewShows(["Eval has a question for you.", "A question for you."], "Eval").pass, false);
    assert.equal(previewShows(["Maya has a question for you.", "Maya has a question for you."], "Eval").pass, false);
    assert.equal(previewShows(["Eval [EVAL] has a question for you.", "Eval [EVAL] has a question for you."], "Eval").pass, false);
    assert.equal(previewShows(["A question for you."], null).pass, false);
    assert.equal(previewShows([], null).pass, false);
    assert.equal(previewShows(undefined, null).pass, false);
    // The Grill Them preview is not a Please Clarify preview.
    assert.equal(previewShows(["A quick question for you", "A quick question for you"], null).pass, false);
  });
});

describe("hosted check of the links of a Please Clarify clarification", () => {
  const id = "0b0e3a52-6f5e-4f2e-9f5b-2f1f6f0b7c11";
  // A reply with the page on one address and both API addresses on another.
  const created = (page: string, api: string) => ({
    request_id: id, answer_page_url: `${page}/a/${id}?t=token`, answer_url: `${api}/api/answer`, status_url: `${api}/api/status?id=${id}&r=read`,
  });
  // The three links as the grill function builds them for one value of BASE_URL: the two API addresses
  // from siteBase, and the answer link from answerPageUrl. Both come from the function's own file.
  const built = (baseUrl: string | undefined, brand = "please-clarify") => {
    const base = siteBase(baseUrl);
    return { request_id: id, answer_url: `${base}/api/answer`, status_url: `${base}/api/status?id=${id}&r=read`, answer_page_url: answerPageUrl(brand, id, "token", baseUrl) };
  };
  // The address that the check calls for that service. scripts/eval.mjs removes one slash at the end.
  const evalBase = (baseUrl: string | undefined) => (baseUrl || GRILL_SITE).replace(/\/$/, "");

  it("builds its replies as the grill function does", () => {
    const source = readFileSync(new URL("../supabase/functions/grill/index.ts", import.meta.url), "utf8");
    for (const line of [
      'import { answerPageUrl, siteBase } from "../_shared/links.ts";',
      "const base = siteBase(baseUrl);",
      "const answer_url = `${base}/api/answer`;",
      "const status_url = `${base}/api/status?id=${row.id}&r=${read_token}`;",
      "const answer_page_url = answerPageUrl(brand_variant, row.id, token, baseUrl);",
    ]) assert.equal(source.split(line).length, 2, line);
  });

  it("passes for the links that the grill function builds, for each BASE_URL of the service", () => {
    const cases: [string | undefined, string, string][] = [
      // BASE_URL, host of the answer page, host of the API addresses
      [undefined, "pleaseclarify.com", "grillthem.app"],
      ["", "pleaseclarify.com", "grillthem.app"],
      ["https://grillthem.app", "pleaseclarify.com", "grillthem.app"],
      ["https://grillthem.app/", "pleaseclarify.com", "grillthem.app"],
      ["https://www.grillthem.app", "pleaseclarify.com", "www.grillthem.app"],
      ["https://www.grillthem.app/", "pleaseclarify.com", "www.grillthem.app"],
      ["http://localhost:3000", "localhost:3000", "localhost:3000"],
      ["https://ask.example.com", "ask.example.com", "ask.example.com"],
      ["https://ask.example.com/", "ask.example.com", "ask.example.com"],
    ];
    for (const [baseUrl, page, api] of cases) {
      assert.deepEqual(clarifyLinks(evalBase(baseUrl), built(baseUrl)), {
        pass: true, pageOk: true, apiOk: true, pageHost: page, expectedPageHost: page, apiHosts: [api, api], expectedApiHost: api,
      }, JSON.stringify(baseUrl));
    }
  });

  it("keeps www on the API addresses when the service has it", () => {
    const www = "https://www.grillthem.app";
    const bare = "https://grillthem.app";
    const links = built(www);
    assert.equal(links.answer_url, "https://www.grillthem.app/api/answer");
    assert.equal(links.status_url, `https://www.grillthem.app/api/status?id=${id}&r=read`);
    assert.equal(links.answer_page_url, `https://pleaseclarify.com/a/${id}?t=token`);
    assert.equal(clarifyLinks(www, links).pass, true);
    // The check and the service must name the same address. With or without www is a different origin.
    for (const [base, service] of [[www, bare], [bare, www]]) {
      const mixed = clarifyLinks(base, built(service));
      assert.deepEqual({ pass: mixed.pass, pageOk: mixed.pageOk, apiOk: mixed.apiOk, expected: mixed.expectedApiHost }, { pass: false, pageOk: true, apiOk: false, expected: new URL(base).host }, base);
    }
  });

  it("fails for the links of a Grill Them clarification, which stay on the web app", () => {
    for (const baseUrl of ["https://grillthem.app", "https://www.grillthem.app"]) {
      const links = clarifyLinks(evalBase(baseUrl), built(baseUrl, "grill-them"));
      assert.deepEqual({ pass: links.pass, pageOk: links.pageOk, apiOk: links.apiOk }, { pass: false, pageOk: false, apiOk: true }, baseUrl);
    }
  });

  it("fails for an API address on any host but the expected one", () => {
    const page = "https://pleaseclarify.com";
    const wrong = ["https://pleaseclarify.com", "https://example.com", "https://grillthem.app.example.com", "http://grillthem.app", "https://grillthem.app:8443"];
    for (const [hosted, other] of [["https://grillthem.app", "https://www.grillthem.app"], ["https://www.grillthem.app", "https://grillthem.app"]]) {
      for (const api of [...wrong, other]) {
        const both = clarifyLinks(hosted, created(page, api));
        assert.deepEqual({ pass: both.pass, pageOk: both.pageOk, apiOk: both.apiOk }, { pass: false, pageOk: true, apiOk: false }, `${hosted} ${api}`);
        // One wrong address is enough.
        assert.equal(clarifyLinks(hosted, { ...created(page, hosted), answer_url: `${api}/api/answer` }).pass, false, `${hosted} ${api}`);
        assert.equal(clarifyLinks(hosted, { ...created(page, hosted), status_url: `${api}/api/status?id=${id}&r=read` }).pass, false, `${hosted} ${api}`);
      }
    }
    assert.equal(clarifyLinks("https://ask.example.com", created("https://ask.example.com", "https://grillthem.app")).pass, false);
  });

  it("fails for a missing API address", () => {
    const good = created("https://pleaseclarify.com", "https://grillthem.app");
    for (const field of ["answer_url", "status_url"]) {
      for (const value of [undefined, null, "", 7, "/api/answer"]) {
        const links = clarifyLinks("https://grillthem.app", { ...good, [field]: value });
        assert.deepEqual({ pass: links.pass, apiOk: links.apiOk }, { pass: false, apiOk: false }, `${field} ${JSON.stringify(value)}`);
      }
    }
  });

  it("fails for a page on the wrong host", () => {
    const hosted = "https://grillthem.app";
    for (const page of [hosted, "https://www.pleaseclarify.com", "https://pleaseclarify.com.example.com", "http://pleaseclarify.com"]) {
      const links = clarifyLinks(hosted, created(page, hosted));
      assert.deepEqual({ pass: links.pass, pageOk: links.pageOk, apiOk: links.apiOk }, { pass: false, pageOk: false, apiOk: true }, page);
    }
    // A deployment with its own address has no second domain.
    assert.equal(clarifyLinks("https://ask.example.com", created("https://pleaseclarify.com", "https://ask.example.com")).pass, false);
    for (const body of [null, undefined, "x", [], {}]) assert.equal(clarifyLinks(hosted, body).pass, false, JSON.stringify(body));
  });
});

describe("hosted check of the status reply for the answer token", () => {
  // The two replies of supabase/functions/status/index.ts to the holder of the answer token.
  const answered = { request_id: "id-1", status: "answered", asker: "Maya", answered_at: "2026-12-12T00:00:00Z", brand_variant: "please-clarify" };
  const waiting = {
    request_id: "id-1", status: "pending", questions: null, parent_grill_id: null, buddy_id: null, brand_variant: "please-clarify",
    asker: "Maya", question: "Which day works?", context: "For the Hartwell kitchen.", options: ["Tuesday", "Thursday"], expires_at: "2026-12-13T00:00:00Z",
  };

  it("knows the answered reply of the status function for the answer token", () => {
    const source = readFileSync(new URL("../supabase/functions/status/index.ts", import.meta.url), "utf8");
    const block = source.match(/if \(isRecipient\) \{\s+if \(status === "answered"\) \{\s+return json\(\{([^}]*)\}\);/)?.[1] ?? "";
    const fields = [...block.matchAll(/^\s+([a-z_]+)[:,]/gm)].map((m) => m[1]);
    assert.deepEqual(fields, Object.keys(answered));
    for (const field of [...ANSWER_FIELDS, ...QUESTION_FIELDS]) assert.ok(!fields.includes(field), field);
  });

  it("passes for the waiting reply and for the answered reply as the status function sends them", () => {
    assert.deepEqual(clarifyStatus(reply(200, waiting), "pending"), { pass: true, leaked: [] });
    assert.deepEqual(clarifyStatus(reply(200, answered), "answered"), { pass: true, leaked: [] });
  });

  it("fails when the answered reply holds the answer text, the structured answers or the name", () => {
    assert.deepEqual(ANSWER_FIELDS, ["answer", "answers", "answered_by"]);
    for (const field of ANSWER_FIELDS) {
      for (const value of ["Thursday", { day: { selected: ["Thursday"] } }, null, "", {}]) {
        assert.deepEqual(clarifyStatus(reply(200, { ...answered, [field]: value }), "answered"), { pass: false, leaked: [field] }, `${field} ${JSON.stringify(value)}`);
      }
    }
    assert.deepEqual(answerFieldsIn({ answers: {}, answer: "x", answered_by: "Dana", asker: "Maya" }), ["answer", "answers", "answered_by"]);
    for (const body of [null, undefined, "answers", 7]) assert.deepEqual(answerFieldsIn(body), [], JSON.stringify(body));
  });

  it("fails when the answered reply holds the question, the context or the options", () => {
    assert.deepEqual(QUESTION_FIELDS, ["question", "questions", "context", "options"]);
    for (const field of QUESTION_FIELDS) {
      for (const value of ["Which day works?", ["Tuesday", "Thursday"], [{ id: "day", prompt: "Which day works?" }], null, "", []]) {
        assert.deepEqual(clarifyStatus(reply(200, { ...answered, [field]: value }), "answered"), { pass: false, leaked: [field] }, `${field} ${JSON.stringify(value)}`);
      }
    }
    // An answered reply that still has every field of the waiting reply names each one.
    const stale = clarifyStatus(reply(200, { ...waiting, status: "answered", answer: "Thursday" }), "answered");
    assert.deepEqual(stale, { pass: false, leaked: ["answer", "question", "questions", "context", "options"] });
    // The waiting reply needs these fields, so the same check does not refuse them there.
    assert.deepEqual(clarifyStatus(reply(200, waiting), "pending"), { pass: true, leaked: [] });
  });

  it("fails without the brand, with another state, another status or a failed call", () => {
    assert.equal(clarifyStatus(reply(200, { ...answered, brand_variant: undefined }), "answered").pass, false);
    assert.equal(clarifyStatus(reply(200, { ...answered, brand_variant: "grill-them" }), "answered").pass, false);
    assert.equal(clarifyStatus(reply(200, waiting), "answered").pass, false);
    assert.equal(clarifyStatus(reply(200, answered), "pending").pass, false);
    assert.equal(clarifyStatus(reply(401, answered), "answered").pass, false);
    assert.equal(clarifyStatus({ ...reply(200, answered), error: true }, "answered").pass, false);
    assert.equal(clarifyStatus(reply(200, null), "answered").pass, false);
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
