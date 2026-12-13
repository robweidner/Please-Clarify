// Run: npm test
// Tests the parts of the hosted check (scripts/eval.mjs) that need no deployed service. No test here
// sends a request.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ClarifyLanding from "@/components/ClarifyLanding";
import { SAMPLES, clientWorkSampleId, sampleById } from "@/lib/clarify/samples";
import { sampleCards } from "../scripts/clarify-samples.mjs";

// The hosted check runs sampleCards on the deployed page. A request with no cookie gets a sample at
// random, so the check must pass for each of them.
describe("hosted check of the landing page cards", () => {
  const pageText = (id: string) =>
    renderToStaticMarkup(createElement(ClarifyLanding, { sample: id })).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const q = (id: string) => sampleById(id).question;

  it("passes for every sample that a visitor can get", () => {
    for (const s of SAMPLES) {
      assert.deepEqual(sampleCards(pageText(s.id)), { ok: true, shown: [s.id, clientWorkSampleId(s.id)] }, s.id);
    }
  });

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
  it("sends no request and exits with status 2 without EVAL_LIVE=1 or --live", () => {
    // The script gets no variable of this shell. The two addresses name a closed port on this machine,
    // so a script that lost its opt-in test still reaches no service.
    const { status, stdout, stderr } = spawnSync(process.execPath, [fileURLToPath(new URL("../scripts/eval.mjs", import.meta.url))], {
      env: { NODE_ENV: "test", BASE_URL: "http://127.0.0.1:9", SUPABASE_URL: "http://127.0.0.1:9" },
      encoding: "utf8",
      timeout: 30_000,
    });
    assert.equal(status, 2);
    assert.match(stderr, /NOT RUN: 0 checks ran\. This is not a pass\./);
    assert.match(stderr, /Set EVAL_LIVE=1 or pass --live to run it\. No request was sent\./);
    assert.equal(stdout, "");
  });
});
