-- Ephemeral state, only accessible from the server.
create table public.discovery_sessions (
 id text primary key, state jsonb not null, revision int not null default 0,
 expires_at timestamptz not null default (now()+interval '10 minutes')
);
create table public.discovery_limits (
 bucket text primary key, hits integer not null, expires_at timestamptz not null
);
alter table public.discovery_sessions enable row level security;
alter table public.discovery_limits enable row level security;
revoke all on public.discovery_sessions, public.discovery_limits from public, anon, authenticated;
grant select, insert, update, delete on public.discovery_sessions, public.discovery_limits to service_role;
create function public.discovery_take(k text, cap int, seconds int)
returns boolean language sql set search_path='' as $$
 with permit as (
 insert into public.discovery_limits as l values(k,1,now()+make_interval(secs=>seconds))
 on conflict(bucket) do update set
 hits=case when l.expires_at<=now() then 1 else l.hits+1 end,
 expires_at=case when l.expires_at<=now() then excluded.expires_at else l.expires_at end
 where l.hits<cap or l.expires_at<=now() returning 1)
 select exists(select from permit);
$$;
revoke execute on function public.discovery_take(text,int,int) from public,anon,authenticated;
grant execute on function public.discovery_take(text,int,int) to service_role;
select cron.schedule('discovery-cleanup','*/10 * * * *',
 'delete from public.discovery_sessions where expires_at<=now(); delete from public.discovery_limits where expires_at<=now()');
