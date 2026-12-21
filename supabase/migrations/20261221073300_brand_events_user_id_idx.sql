-- Indexes the foreign key from brand_events to auth.users, so deleting a user does not scan every event.
-- Production already has this index: it was built there with "create index concurrently" on 2026-12-21.
-- A migration runs in a transaction, so this one cannot build concurrently. "if not exists" makes it do nothing there.
-- Undo: drop index public.brand_events_user_id_idx;
create index if not exists brand_events_user_id_idx on public.brand_events (user_id);
