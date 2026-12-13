import assert from "node:assert/strict";
import { test } from "node:test";
import { replyLocation, replyRows } from "@/components/hub/clarify-replies";
import type { Grill } from "@/lib/grills";

function row(id: string, created: string, answered: string | null, status = "answered"): Grill {
  return { id, created_at: created, answered_at: answered, status, answered_by: null,
    expires_at: null, recipient: null, question: "Question", answer: null };
}

test("Answered uses reply time and retains undated records after dated replies", () => {
  const newest = row("latest", "2026-12-10T16:00:00Z", "2026-12-11T09:20:00-06:00");
  const older = row("older", "2026-12-11T05:00:00Z", "2026-12-11T14:20:00Z");
  const undated = row("undated", "2026-12-11T09:00:00Z", null);
  const waiting = row("waiting", "2026-12-11T08:00:00Z", null, "pending");
  const closed = row("closed", "2026-12-11T10:00:00Z", null, "expired");
  const sent = [undated, closed, waiting, older, newest];

  assert.deepEqual(replyRows(sent, "answered"), [newest, older, undated]);
  assert.deepEqual(replyRows(sent, "waiting"), [waiting]);
  assert.deepEqual(replyRows(sent, "closed"), [closed]);
  assert.deepEqual(replyRows([waiting], "answered"), []);
});

test("Reply links preserve explicit selection and the mobile list", () => {
  assert.deepEqual(replyLocation("#answered"), { view: "answered", selection: "" });
  assert.deepEqual(replyLocation("#answered/older"), { view: "answered", selection: "older" });
  assert.deepEqual(replyLocation("#waiting/list"), { view: "waiting", selection: "list" });
  assert.equal(replyLocation("#inbox"), null);
  assert.equal(replyLocation("#answered/older/extra"), null);
});
