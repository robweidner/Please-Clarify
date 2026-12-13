// Where an answer link points, for each brand and each web app address.
import {
  addSession,
  assert,
  assertEquals,
  create,
  outbound,
  reset,
  settle,
  shared,
  SITE_URL,
  tables,
} from "./harness.ts";

const ASKER = "33333333-3333-4333-8333-333333333333";
const ask = { asker: "Maya", question: "Which day works for our first call?", options: ["Monday", "Tuesday"] };

// Runs a test with the web app address unset, as on the hosted service, then puts the test address back.
async function withHostedAddress(run: () => Promise<void>) {
  const before = Deno.env.get("BASE_URL");
  Deno.env.delete("BASE_URL");
  try {
    await run();
  } finally {
    if (before === undefined) Deno.env.delete("BASE_URL");
    else Deno.env.set("BASE_URL", before);
  }
}

Deno.test("the site of an answer link follows the brand only on the hosted web app", async () => {
  const { answerPageBase, answerPageUrl } = await shared("links");
  const hosted = [undefined, "", "https://grillthem.app", "https://grillthem.app/", "https://www.grillthem.app"];
  for (const base of hosted) {
    assertEquals(answerPageBase("please-clarify", base), "https://pleaseclarify.com", `Please Clarify, BASE_URL ${base}`);
  }
  assertEquals(answerPageBase("grill-them", undefined), "https://grillthem.app", "Grill Them with no BASE_URL");
  assertEquals(answerPageBase("grill-them", "https://www.grillthem.app/"), "https://www.grillthem.app", "Grill Them keeps BASE_URL");
  // A deployment with its own address has one site. Both brands stay on it.
  for (const base of ["https://ask.example.org", "https://ask.example.org/", "http://localhost:3000"]) {
    const own = base.replace(/\/+$/, "");
    assertEquals(answerPageBase("please-clarify", base), own, `Please Clarify on ${base}`);
    assertEquals(answerPageBase("grill-them", base), own, `Grill Them on ${base}`);
  }
  // An address that only looks like the hosted one is an own address.
  for (
    const base of [
      "http://grillthem.app",
      "https://grillthem.app:8443",
      "https://grillthem.app.evil.example",
      "https://evil-grillthem.app",
      "https://grillthem.app/preview",
      "not a url",
    ]
  ) {
    assertEquals(answerPageBase("please-clarify", base), base, `look-alike ${base}`);
  }
  // A brand that is missing or not known gets the web app address.
  for (const brand of [undefined, null, "", "Please-Clarify", "please-clarify ", "other", 7, {}]) {
    assertEquals(answerPageBase(brand, undefined), "https://grillthem.app", `brand ${JSON.stringify(brand)}`);
  }
  assertEquals(
    answerPageUrl("please-clarify", "abc", "tok", undefined),
    "https://pleaseclarify.com/a/abc?t=tok",
    "the link keeps its path and its token",
  );
});

Deno.test("on the hosted web app a Please Clarify answer link points at pleaseclarify.com", async () => {
  reset();
  await withHostedAddress(async () => {
    const clarify = await create({ ...ask, brand_variant: "please-clarify" });
    assertEquals(clarify.status, 201, "status");
    const row = tables.grills[0];
    assertEquals(row.brand_variant, "please-clarify", "stored brand");
    assertEquals(
      clarify.json.answer_page_url,
      `https://pleaseclarify.com/a/${row.id}?t=${clarify.json.answer_token}`,
      "answer_page_url",
    );
    // The API addresses do not move. Agents and installed skills keep the address they know.
    assertEquals(clarify.json.answer_url, "https://grillthem.app/api/answer", "answer_url");
    assert(
      String(clarify.json.status_url).startsWith(`https://grillthem.app/api/status?id=${row.id}&r=`),
      `status_url: ${clarify.json.status_url}`,
    );
  });
});

Deno.test("on the hosted web app a Grill Them answer link is unchanged", async () => {
  reset();
  await withHostedAddress(async () => {
    for (const body of [ask, { ...ask, brand_variant: "grill-them" }]) {
      const res = await create(body);
      assertEquals(res.status, 201, "status");
      const row = tables.grills.at(-1)!;
      assertEquals(row.brand_variant, "grill-them", "stored brand");
      assertEquals(
        res.json.answer_page_url,
        `https://grillthem.app/a/${row.id}?t=${res.json.answer_token}`,
        "answer_page_url",
      );
    }
    // The demo is a Grill Them clarification, whatever brand the caller names.
    const demo = await create({ source: "try_it", asker: "ignored", question: "ignored", brand_variant: "please-clarify" });
    assertEquals(demo.status, 201, "demo status");
    assert(
      String(demo.json.answer_page_url).startsWith("https://grillthem.app/a/"),
      `demo answer_page_url: ${demo.json.answer_page_url}`,
    );
  });
});

Deno.test("a deployment with its own address keeps both brands on that address", async () => {
  reset();
  for (const brand_variant of ["grill-them", "please-clarify"]) {
    const res = await create({ ...ask, brand_variant });
    assertEquals(res.status, 201, "status");
    const row = tables.grills.at(-1)!;
    assertEquals(res.json.answer_page_url, `${SITE_URL}/a/${row.id}?t=${res.json.answer_token}`, brand_variant);
  }
});

Deno.test("a brand that is not known is refused, so no link is made for it", async () => {
  reset();
  const res = await create({ ...ask, brand_variant: "someone-else" });
  assertEquals(res.status, 400, "status");
  assertEquals(res.json, { error: "invalid_brand_variant" }, "body");
  assertEquals(tables.grills.length, 0, "rows");
});

Deno.test("the mail to the recipient carries the same Please Clarify link", async () => {
  reset();
  Deno.env.set("RESEND_API_KEY", "test-mail-key");
  try {
    await withHostedAddress(async () => {
      const res = await create(
        { ...ask, source: "app", brand_variant: "please-clarify", recipient_email: "dana@example.com" },
        { authorization: "Bearer " + addSession(ASKER) },
      );
      assertEquals(res.status, 201, "status");
      await settle();
      const mail = outbound.find((o) => o.url === "https://api.resend.com/emails");
      assert(mail, "one mail was handed to the mail service");
      assert(
        JSON.parse(mail.body).text.includes(String(res.json.answer_page_url)) &&
          String(res.json.answer_page_url).startsWith("https://pleaseclarify.com/a/"),
        `the mail holds the link: ${res.json.answer_page_url}`,
      );
    });
  } finally {
    Deno.env.delete("RESEND_API_KEY");
  }
});
