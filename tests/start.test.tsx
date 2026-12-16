import assert from "node:assert/strict";
import { it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { readReceipt } from "@/components/clarify/StartReply";
import Review from "@/components/clarify/StartReview";
import Start from "@/components/clarify/Start";
import { companyProfile } from "@/lib/cloud/company-profile";
import { interview, makeRequest, publicCompany, question } from "@/lib/clarify/start";
import { normalizeQuestionsInput } from "@/lib/core/schema";

it("starts with just a required description and an optional, editable company", () => {
  const html = renderToStaticMarkup(<Start company="Example" />);
  assert.match(html, /What do you do/);
  assert.match(html, /value="Example"/);
  assert.equal(html.match(/<(input|textarea) /g)?.length, 2);
  assert.equal(html.match(/ required=""/g)?.length, 1);
  assert.doesNotMatch(html, /Grill Them|Sign in/);
});

it("uses only an approved public site, never the visitor's URL, to choose the topic", async () => {
  const visited: string[] = [];
  const fetchPage = async (url: string) => {
    visited.push(url);
    return new Response("<title>Database analytics and monitoring</title>");
  };
  for (const value of ["Example", "https://www.example.com/private?data=42"]) {
    const result = await companyProfile(value, "example.com", fetchPage);
    assert.equal(result?.topic, "analytics");
    assert.equal(result?.site, "example.com");
  }
  for (const value of ["", "example.com.invalid", "example.com@evil.com", "127.0.0.1"]) {
    assert.equal(await companyProfile(value, "example.com", fetchPage), null);
  }
  assert.deepEqual(visited, ["https://example.com/", "https://example.com/"]);
  assert.equal(
    await companyProfile("Example", "example.com", async () => {
      throw Error("offline");
    }),
    null,
  );
});

it("adapts the interview to the work and each choice, even without a company", () => {
  const business = interview("CEO", { site: "example.com", topic: "analytics" });
  const engineering = interview("CTO", { site: "example.com", topic: "analytics" });
  assert.match(business.paths[0].label, /metric/i);
  assert.match(engineering.paths[0].label, /source/i);
  assert.notDeepEqual(business.paths[0].questions, business.paths[1].questions);
  assert.notDeepEqual(business.paths[0].questions[0].next, business.paths[0].questions[1].next);
  assert.match(interview("I plan family vacations", null).prompt, /plan/i);
  assert.match(interview("I advise founders as a consultant", null).prompt, /client/i);
});

it("only creates the reviewed questions and never includes private setup answers or a delivery target", () => {
  const initial = interview("data analyst", null).paths[0].questions[0];
  const payload = makeRequest("  Sam  ", [initial, question("What should we skip?")]);
  assert.deepEqual(Object.keys(payload).sort(), ["asker", "brand_variant", "questions", "source"]);
  assert.equal(payload.asker, "Sam");
  assert.equal(payload.source, "api");
  assert.equal(payload.brand_variant, "please-clarify");
  assert.ok(!JSON.stringify(payload).includes('"next"'));
  assert.equal(normalizeQuestionsInput(payload)[1].prompt, "What should we skip?");
  assert.throws(() => makeRequest("Sam", [question("  ")]));
});

it("recognizes private bookmarks but rejects answer links and malformed capabilities", () => {
  const id = "00000000-0000-0000-0000-000000000000";
  const token = "x".repeat(43);
  assert.deepEqual(readReceipt("#reply=" + id + "." + token), { id, token });
  for (const hash of ["#reply=" + id, "#reply=no." + token, "#reply=" + id + "." + token + "x", "?t=" + token]) {
    assert.equal(readReceipt(hash), null);
  }
});

it("every suggested path produces distinct choices valid for the answer page", () => {
  for (const role of ["Data analyst", "Consultant", "Plan a family trip", "Design", "Other"]) {
    for (const path of interview(role, null).paths) {
      for (const first of path.questions) {
        for (const followUp of first.next) {
          const request = makeRequest("Sam", [first, followUp]);
          assert.equal(request.questions.length, 2);
          assert.ok(request.questions.every((q) => q.allowOther));
          assert.notEqual(request.questions[0].prompt, request.questions[1].prompt);
        }
      }
    }
  }
});

it("shows editable questions before creation and keeps the sharing controls distinct", () => {
  const html = renderToStaticMarkup(
    <Review
      questions={[question("Which day?", ["Friday", "Saturday"])]}
      setQuestions={() => {}}
      from="Sam"
      setFrom={() => {}}
      back={() => {}}
      summary="Planning dinner"
      onCreated={() => {}}
    />,
  );
  assert.match(html, /Edit question 1/);
  assert.match(html, /Preview as recipient/);
  assert.match(html, /Create link/);
  assert.match(html, /Share my answers/);
  assert.doesNotMatch(html, /#reply=|\/a\//);
});

it("does not use private website details as the sender or lookup", () => {
  assert.equal(publicCompany("https://www.example.com/work/ideas?code=test"), "example.com");
  assert.equal(publicCompany("site.example/private"), "site.example");
  assert.equal(publicCompany("Acme Studio"), "Acme Studio");
});
