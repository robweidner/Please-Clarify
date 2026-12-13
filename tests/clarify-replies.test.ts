import { coalesceReplyRefresh } from "@/components/hub/reply-refresh";

import { rememberReplyReturn, replyIdFromHash, takeReplyReturn } from "@/lib/clarify/reply-return";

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

test("sign-in return accepts only a fresh answered UUID and consumes it once", () => {
  const id = "7011c4ae-e95a-4746-9d74-245f83d2facc";
  const storage = new Map<string, string>();
  const tab = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); },
  };
  assert.equal(replyIdFromHash(`#answered/${id.toUpperCase()}`), id);
  assert.equal(replyLocation(`#answered/${id.toUpperCase()}`)?.selection, id);
  assert.equal(replyIdFromHash(`#waiting/${id}`), null);
  assert.equal(replyIdFromHash(`#answered/${id}/extra`), null);
  assert.equal(replyIdFromHash("#answered/https://example.invalid"), null);
  rememberReplyReturn(tab, id, 100);
  assert.equal(takeReplyReturn(tab, 200), id);
  assert.equal(takeReplyReturn(tab, 200), null);
  rememberReplyReturn(tab, id, 100);
  assert.equal(takeReplyReturn(tab, 600_101), null);
  rememberReplyReturn(tab, id, 100);
  assert.equal(takeReplyReturn(tab, 99), null);
  rememberReplyReturn(tab, id, 100);
  rememberReplyReturn(tab, null, 200);
  assert.equal(takeReplyReturn(tab, 201), null);
  rememberReplyReturn(tab, id, 100);
  const key = [...storage.keys()][0];
  tab.setItem(key, "{broken");
  assert.equal(takeReplyReturn(tab, 201), null);
  assert.equal(storage.size, 0);
});

test("reply refreshes coalesce without interrupting a read", async () => {
  const request = new AbortController();
  const finished: number[] = [];
  const release: (() => void)[] = [];
  const refresh = coalesceReplyRefresh(request.signal, async () => {
    const number = release.length;
    await new Promise<void>((resolve) => release.push(resolve));
    if (!request.signal.aborted) finished.push(number);
  });

  const first = refresh();
  await Promise.all([refresh(), refresh(), refresh()]);
  assert.equal(release.length, 1);
  release[0]();
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(finished, [0]);
  assert.equal(release.length, 2);
  await Promise.all([refresh(), refresh()]);
  request.abort();
  release[1]();
  await first;
  await refresh();
  assert.deepEqual(finished, [0]);
  assert.equal(release.length, 2);
});
