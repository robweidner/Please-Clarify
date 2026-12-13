"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { isReplyId } from "@/lib/clarify/reply-return";
import { GRILL_COLUMNS, type Grill } from "@/lib/grills";
import { coalesceWorkspaceRefresh } from "@/components/hub/workspace-refresh";
import type { Sb } from "@/components/hub/api";

const REPLY_LIMIT = 50;

function senderReplies(sb: Sb, userId: string) {
  return sb.from("grills").select(`${GRILL_COLUMNS},brand_variant`)
    .eq("asker_user_id", userId).eq("brand_variant", "please-clarify").eq("status", "answered");
}

function isSenderReply(row: Grill, userId: string) {
  return row.asker_user_id === userId && row.brand_variant === "please-clarify" && row.status === "answered";
}

// The hub is keyed by user ID. Reply history and one-off selections live only in that hub.
export function useClarifyReplies(sb: Sb, userId: string, selection: string) {
  const [history, setHistory] = useState<Grill[] | null>(null);
  const [error, setError] = useState(false);
  const [lookup, setLookup] = useState<{ id: string; row?: Grill; failed?: boolean } | null>(null);
  const requestRefresh = useRef<(() => Promise<void>) | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);

  const load = useCallback(async () => {
    try {
      const { data, error } = await senderReplies(sb, userId)
        .order("answered_at", { ascending: false, nullsFirst: false })
        .order("id", { ascending: false }).limit(REPLY_LIMIT);
      const rows = data as unknown as Grill[] | null;
      if (error || !rows || rows.some((row) => !isSenderReply(row, userId))) throw new Error("Invalid reply history");
      setHistory(rows);
      setError(false);
      setRefreshVersion((version) => version + 1);
    } catch {
      setError(true);
    }
  }, [sb, userId]);

  const needsLookup = isReplyId(selection) && !history?.some((row) => row.id === selection);
  const canReadSelection = needsLookup && (history !== null || error);
  useEffect(() => {
    if (!canReadSelection) {
      setLookup(null);
      return;
    }
    const request = new AbortController();
    setLookup((previous) => previous?.id === selection ? previous : null);
    async function read() {
      try {
        const { data, error } = await senderReplies(sb, userId).eq("id", selection).abortSignal(request.signal).maybeSingle();
        const row = data as unknown as Grill | null;
        if (error || (row && (row.id !== selection || !isSenderReply(row, userId)))) throw new Error("Invalid reply");
        if (!request.signal.aborted) setLookup({ id: selection, row: row ?? undefined });
      } catch {
        if (!request.signal.aborted) setLookup({ id: selection, failed: true });
      }
    }
    requestRefresh.current = coalesceWorkspaceRefresh(request.signal, read);
    return () => {
      request.abort();
      requestRefresh.current = null;
    };
  }, [sb, userId, selection, canReadSelection]);

  useEffect(() => {
    if (canReadSelection) void requestRefresh.current?.();
  }, [sb, userId, selection, canReadSelection, refreshVersion]);

  const current = needsLookup && lookup?.id === selection ? lookup : null;
  return {
    load, history: history ?? [], ready: history !== null, error,
    selectionLoading: needsLookup && !current, selectionError: !!current?.failed, selectionRow: current?.row,
    retrySelection: () => { setLookup(null); void requestRefresh.current?.(); },
    atLimit: history?.length === REPLY_LIMIT,
  };
}
