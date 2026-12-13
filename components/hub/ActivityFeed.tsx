"use client";
import { useEffect, useState } from "react";
import { coalesceWorkspaceRefresh } from "@/components/hub/workspace-refresh";
import type { Sb } from "@/components/hub/api";

type Event = { id: number; grill_id: string; event: string; at: string };

function latest(rows: Event[]): Event[] {
  return [...new Map(rows.map((row) => [row.id, row])).values()]
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.id - a.id).slice(0, 12);
}

// The last few database events on this user's grills, pushed live by Supabase Realtime.
export default function ActivityFeed({ sb, userId }: { sb: Sb; userId: string }) {
  const [events, setEvents] = useState<Event[]>([]);

  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const refresh = coalesceWorkspaceRefresh(controller.signal, async () => {
      try {
        const { data, error } = await sb.from("grill_events").select("id,grill_id,event,at,grills!inner(brand_variant,asker_user_id)")
          .eq("grills.brand_variant", "grill-them").eq("grills.asker_user_id", userId)
          .order("at", { ascending: false }).limit(12).abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        setFailed(!!error);
        if (data) setEvents(latest(data as Event[]));
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    });
    void refresh();
    const ch = sb
      .channel(`grill-events-${userId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "grill_events" }, () => { void refresh(); })
      .subscribe((status) => { if (status === "SUBSCRIBED") void refresh(); });
    return () => {
      controller.abort();
      void sb.removeChannel(ch);
    };
  }, [userId, sb]);

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs">
      {failed && <p role="alert">Couldn’t load recent activity.</p>}
      {!failed && events.length === 0 && <p className="text-white/40">No events yet.</p>}
      <ul className="space-y-1.5">
        {events.map((ev) => (
          <li key={ev.id} className="flex items-center justify-between gap-3 text-white/70">
            <span>
              <span className={`mr-2 inline-block h-1.5 w-1.5 rounded-full ${ev.event === "answered" ? "bg-emerald-400" : ev.event === "expired" ? "bg-white/30" : "bg-ember"}`} />
              grill {ev.grill_id.slice(0, 8)} {ev.event}
            </span>
            <span className="text-white/40">{new Date(ev.at).toLocaleTimeString()}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
