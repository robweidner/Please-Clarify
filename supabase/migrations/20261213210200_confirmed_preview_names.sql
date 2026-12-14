-- Older draft writers could derive names from asker. Only new confirmed snapshots are public.
set lock_timeout = '5s';
alter table public.grills add column preview_name_confirmed boolean not null default false;
reset lock_timeout;

-- Only a verified session can change this private setting through the web route.
create table public.confirmed_preview_names (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  first_name text not null check (
    first_name ~ '^[A-Za-zÀ-ÖØ-öø-ſ][A-Za-zÀ-ÖØ-öø-ſ''’-]{0,18}[A-Za-zÀ-ÖØ-öø-ſ]$'
  )
);
alter table public.confirmed_preview_names enable row level security;
revoke all on public.confirmed_preview_names from public, anon, authenticated;
grant select, insert, update, delete on public.confirmed_preview_names to service_role;
