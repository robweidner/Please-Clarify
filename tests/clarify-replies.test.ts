import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ShareCard from "@/components/ShareCard";
import { readReplyHistory, workspaceRow } from "@/components/hub/workspace-reads";
import { shareMessage } from "@/lib/share";

import { coalesceWorkspaceRefresh } from "@/components/hub/workspace-refresh";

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
  const refresh = coalesceWorkspaceRefresh(request.signal, async () => {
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

test("workspace rows require the active account and exact brand", () => {
  const sent = { ...row("sent", "", null), asker_user_id: "me", brand_variant: "please-clarify" } as const;
  const received = { ...sent, asker_user_id: "other", recipient_user_id: "me", brand_variant: "grill-them" } as const;
  assert.equal(workspaceRow(sent, "me", "please-clarify"), true);
  assert.equal(workspaceRow(sent, "other", "please-clarify"), false);
  assert.equal(workspaceRow(sent, "me", "grill-them"), false);
  assert.equal(workspaceRow(received, "me", "grill-them"), true);
  assert.equal(workspaceRow(received, "me", "please-clarify"), false);
  assert.equal(workspaceRow({ ...received, brand_variant: undefined }, "me", "grill-them"), false);
});

test("history waits for the visible fallback and spaces burst requests", () => {
  assert.equal(readReplyHistory(true, false, -Infinity, 0), true);
  assert.equal(readReplyHistory(true, false, 0, 2_000), false);
  assert.equal(readReplyHistory(true, false, 0, 15_000), true);
  assert.equal(readReplyHistory(false, true, 0, 60_000), false);
  assert.equal(readReplyHistory(true, true, 0, 499), false);
  assert.equal(readReplyHistory(true, true, 0, 500), true);
});

test("Please Clarify copied messages use reply wording and omit speed claims", () => {
  const parts = { recipient: "Priya", question: "Who will approve the scope?", tone: "professional" } as const;
  const link = "https://pleaseclarify.com/a/test?t=fictional";
  const message = shareMessage({ ...parts, clarify: true }, link);
  assert.match(message, /^Hello Priya, I have a question/);
  assert.ok(message.endsWith(link));
  assert.doesNotMatch(message, /quick|tap|seconds|grill|friend/i);
  assert.match(shareMessage({ ...parts, tone: "friendly" }, link), /takes 5 sec/);
});


test("the Please Clarify share card uses its pane layout and clear action labels", () => {
  const noop = () => {};
  const html = renderToStaticMarkup(createElement(ShareCard, {
    clarify: true, grill: row("pending", "2026-12-11T08:00:00Z", null, "pending"),
    link: "https://pleaseclarify.com/a/test?t=fictional", meta: { tone: "professional" },
    canShare: false, copied: "", unsaved: false, busy: false,
    onShare: noop, onClose: noop, onCopy: noop, onTone: noop, onFollowUp: noop,
  }));
  assert.match(html, /class="shareGrid"/);
  assert.match(html, /Share your question/);
  assert.match(html, /Copy message/);
  assert.match(html, /Open answer link/);
  assert.doesNotMatch(html, /bg-fire|takes 5 sec|grill/i);
});
