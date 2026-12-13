#!/usr/bin/env bash
# Tests the create-limit migration on a real PostgreSQL server: the table, the reserve_create function
# and the job that deletes old rows. The function tests cannot do this, because they use no database.
#
# The script makes a new database on the server, applies the migration there, tests, and drops the database.
# It also makes the three Supabase roles for the time of the test when the server does not have them.
# It needs psql and a role that can create databases and roles.
#
# Give the server with the standard variables of psql. PGHOST is required, and it must be this machine:
#
#   PGHOST=127.0.0.1 PGPORT=5432 PGUSER=postgres PGPASSWORD=postgres scripts/test-create-reservations.sh
#
# Never point it at a deployed project. The script has two guards:
#
#   1. Before it opens a session, it reads the connection settings. PGHOST must be one host: 127.0.0.1,
#      ::1, localhost or a socket directory. A list of hosts with commas is refused, because a later
#      entry can name another machine. PGHOSTADDR must be unset or a loopback address. PGSERVICE and
#      PGSERVICEFILE must be unset, because a service file can name another host.
#   2. In every session, the first statement asks the server for the address of its end of the
#      connection. The session stops before the next statement when that address is not a loopback
#      address and not a socket. Each create and each drop runs after this statement, in the same session.
#
# Limit: a tunnel or a proxy on this machine that passes the connection to another machine can look
# local to both guards. Do not run the script while such a tunnel listens on the port that you give.
#
# At the end the script drops only what this run made: the database, after its create succeeded, and
# each role that it made. A database with the same name that a stopped run left behind stays.
# tests/database-test-script.test.ts tests the first guard and this rule, with no database.

set -euo pipefail

refuse() {
  echo "Refused: $1" >&2
  exit 2
}

# Guard 1: the connection settings, before any session.
# libpq reads a comma in PGHOST as a list of hosts, so the test for a comma comes first.
case "${PGHOST:-}" in
  *,*) refuse "PGHOST is \"$PGHOST\", a list of hosts. Give one host." ;;
  127.0.0.1 | ::1 | localhost | /*) ;;
  "") refuse "PGHOST is not set. Set it to 127.0.0.1, ::1, localhost or a socket directory." ;;
  *) refuse "the host \"$PGHOST\" is not this machine." ;;
esac
case "${PGHOSTADDR:-}" in
  "" | 127.0.0.1 | ::1) ;;
  *) refuse "PGHOSTADDR is \"$PGHOSTADDR\", which is not a loopback address. Unset it." ;;
esac
[ -z "${PGSERVICE:-}" ] || refuse "PGSERVICE is set. A service can name another host. Unset it."
[ -z "${PGSERVICEFILE:-}" ] || refuse "PGSERVICEFILE is set. A service file can name another host. Unset it."

here="$(cd "$(dirname "$0")" && pwd)"
migration="${MIGRATION_FILE:-$here/../supabase/migrations/20261212190511_create_reservations.sql}"
db="create_limits_test_$$"
out="$(mktemp -d)"
made_db=0
made_roles=()

# Guard 2: the first statement of every session. It raises an error when the server's end of the
# connection is not on this machine, and ON_ERROR_STOP then ends the session before the next statement.
# inet_server_addr() is null on a socket connection.
guard="do \$\$ begin
  if inet_server_addr() is not null
    and not (inet_server_addr() <<= inet '127.0.0.0/8' or inet_server_addr() = inet '::1')
  then
    raise exception 'Refused: the server end of this connection is %, which is not this machine.', inet_server_addr();
  end if;
end \$\$"

# psql runs the options -c and -f in order, in one session. The guard is always the first.
admin() { psql -X -q -At -v ON_ERROR_STOP=1 -d postgres -c "$guard" "$@"; }
sql() { psql -X -q -At -v ON_ERROR_STOP=1 -d "$db" -c "$guard" "$@"; }
# One reservation as the service role, the way the functions make it.
reserve() { sql -c "set role service_role; select public.reserve_create(array[$1], array[$2]);"; }
held() { sql -c "select count(*) from public.create_reservations where bucket = '$1'"; }

# The first session makes nothing. It fails here when the server is not on this machine.
host="$(admin -c '\echo :HOST')"

cleanup() {
  if [ "$made_db" = 1 ]; then
    admin -c "drop database if exists $db with (force)" >/dev/null 2>&1 || true
  fi
  for role in ${made_roles[@]+"${made_roles[@]}"}; do
    admin -c "drop role if exists $role" >/dev/null 2>&1 || true
  done
  rm -rf "$out"
}
trap cleanup EXIT

failures=0
check() {
  # check <name> <actual> <expected>
  if [ "$2" = "$3" ]; then
    echo "ok   - $1"
  else
    echo "FAIL - $1: expected \"$3\", got \"$2\""
    failures=$((failures + 1))
  fi
}
check_match() {
  # check_match <name> <actual> <extended regular expression>
  if printf '%s' "$2" | grep -Eq "$3"; then
    echo "ok   - $1"
  else
    echo "FAIL - $1: \"$2\" does not match $3"
    failures=$((failures + 1))
  fi
}

for role in anon authenticated service_role; do
  if [ "$(admin -c "select count(*) from pg_roles where rolname = '$role'")" = "0" ]; then
    admin -c "create role $role nologin$([ "$role" = service_role ] && echo ' bypassrls')"
    made_roles+=("$role")
  fi
done
# The name holds the process id, and a stopped run can leave a database with the same name. Then this
# statement fails, and cleanup leaves that database as it is.
admin -c "create database $db"
made_db=1
# The migration names the job scheduler. This stand-in keeps what the migration schedules.
sql -f - <<'SQL'
create schema cron;
create table cron.job (jobname text primary key, schedule text not null, command text not null);
create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as $$
  insert into cron.job values (job_name, schedule, command)
  on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command
  returning 1::bigint
$$;
grant usage on schema public to anon, authenticated, service_role;
SQL
sql -f "$migration" >/dev/null
echo "Applied $(basename "$migration") to the test database on $host."

# 1. One caller, one bucket.
for n in 1 2 3; do check "create $n of 3 is allowed" "$(reserve "'one'" 3)" '{"allowed": true}'; done
refused="$(reserve "'one'" 3)"
check_match "create 4 of 3 is refused with the bucket and a retry time" "$refused" \
  '^\{"bucket": "one", "allowed": false, "retry_after_seconds": (3600|3599)\}$'
check "a refused create adds no row" "$(held one)" 3

# 2. Two buckets: all or nothing, and the first bucket at its limit is named.
check_match "a create in two buckets is refused when the second is at its limit" \
  "$(reserve "'pair-a', 'pair-b'" "5, 0")" '"bucket": "pair-b", "allowed": false, "retry_after_seconds": 3600'
check "the refused create adds no row to the first bucket" "$(held pair-a)" 0
check "a create in two buckets is allowed" "$(reserve "'pair-a', 'pair-b'" "5, 1")" '{"allowed": true}'
check "the allowed create adds one row to each bucket" "$(held pair-a)$(held pair-b)" 11

# 3. The retry time follows the oldest row of the hour. A row that is older is not counted.
sql -c "insert into public.create_reservations (bucket, created_at) values ('old', clock_timestamp() - interval '50 minutes')"
seconds="$(reserve "'old'" 1 | sed -E 's/.*"retry_after_seconds": ([0-9]+).*/\1/')"
check_match "ten minutes remain when the oldest row is fifty minutes old" "$seconds" '^(59[5-9]|600)$'
sql -c "update public.create_reservations set created_at = clock_timestamp() - interval '59 minutes 59.6 seconds' where bucket = 'old'"
check_match "the retry time is a whole second and never zero" "$(reserve "'old'" 1)" '"retry_after_seconds": 1\}$'
sql -c "update public.create_reservations set created_at = clock_timestamp() - interval '61 minutes' where bucket = 'old'"
check "a row that left the hour is not counted" "$(reserve "'old'" 1)" '{"allowed": true}'

# 4. Arguments that the function refuses.
for call in "array[]::text[], array[]::integer[]" "array['x'], array[1, 2]" "array['x', null], array[1, 2]" "array['x'], array[null]::integer[]"; do
  result="$(sql -c "select public.reserve_create($call)" 2>&1 || true)"
  check_match "reserve_create($call) is an error" "$result" 'one limit for each bucket'
done
result="$(sql -c "begin isolation level repeatable read; select public.reserve_create(array['x'], array[1]); commit;" 2>&1 || true)"
check_match "another isolation level is an error" "$result" 'read committed'

# 5. Creates at the same moment. Each transaction stays open for a time after its reservation,
#    so the transactions overlap. Without the lock they could not see each other's rows.
concurrent() {
  # concurrent <clients> <label> <buckets for an odd client> <limits> <buckets for an even client> <limits>
  for n in $(seq 1 "$1"); do
    if [ $((n % 2)) = 1 ]; then echo "$3|$4"; else echo "$5|$6"; fi
  done >"$out/$2.calls"
  n=0
  while IFS='|' read -r buckets limits; do
    n=$((n + 1))
    sql -c "set role service_role; begin; select public.reserve_create(array[$buckets], array[$limits]); select pg_sleep(0.1); commit;" \
      >"$out/$2.$n.out" 2>&1 &
  done <"$out/$2.calls"
  wait
  cat "$out/$2".*.out
}
result="$(concurrent 12 same "'same'" 3 "'same'" 3)"
check "12 creates at the same moment with a limit of 3: 3 are allowed" "$(printf '%s\n' "$result" | grep -c '"allowed": true')" 3
check "and 9 are refused" "$(printf '%s\n' "$result" | grep -c '"allowed": false')" 9
check "and the bucket holds 3 rows" "$(held same)" 3

# Half of the callers name the two buckets in the other order.
result="$(concurrent 12 both "'both-a', 'both-b'" "100, 4" "'both-b', 'both-a'" "4, 100")"
check "12 creates at the same moment in two buckets with a limit of 4: 4 are allowed" "$(printf '%s\n' "$result" | grep -c '"allowed": true')" 4
check "and 8 are refused" "$(printf '%s\n' "$result" | grep -c '"allowed": false')" 8
check "and no caller gets an error" "$(printf '%s\n' "$result" | grep -ci 'error' || true)" 0
check "and each bucket holds 4 rows" "$(held both-a)$(held both-b)" 44

# 6. A caller does not wait without end for a bucket that another transaction holds.
sql -c "set role service_role; begin; select public.reserve_create(array['held'], array[5]); select pg_sleep(5); commit;" >/dev/null 2>&1 &
holder=$!
sleep 1
started=$SECONDS
result="$(reserve "'held'" 5 2>&1 || true)"
waited=$((SECONDS - started))
wait "$holder"
check_match "a caller that waits for a held bucket gets an error" "$result" 'lock timeout'
check_match "after about three seconds" "$waited" '^[234]$'
check "and adds no row" "$(held held)" 1

# 7. Only the service role reaches the table and the function.
for role in anon authenticated; do
  result="$(sql -c "set role $role; select public.reserve_create(array['x'], array[1])" 2>&1 || true)"
  check_match "$role cannot call reserve_create" "$result" 'permission denied for function reserve_create'
  result="$(sql -c "set role $role; select count(*) from public.create_reservations" 2>&1 || true)"
  check_match "$role cannot read create_reservations" "$result" 'permission denied for table create_reservations'
  result="$(sql -c "set role $role; insert into public.create_reservations (bucket) values ('x')" 2>&1 || true)"
  check_match "$role cannot write create_reservations" "$result" 'permission denied for table create_reservations'
done
check "row level security is on" "$(sql -c "select relrowsecurity from pg_class where oid = 'public.create_reservations'::regclass")" t

# 8. The job deletes the rows that are older than one hour, and only those.
check "the migration schedules the job every ten minutes" \
  "$(sql -c "select schedule from cron.job where jobname = 'prune-create-reservations'")" '*/10 * * * *'
sql -c "delete from public.create_reservations"
sql -c "insert into public.create_reservations (bucket, created_at) values ('job', now() - interval '61 minutes'), ('job', now() - interval '59 minutes'), ('job', now())"
sql -c "$(sql -c "select command from cron.job where jobname = 'prune-create-reservations'")"
check "the job leaves the two rows of the last hour" "$(held job)" 2

echo
if [ "$failures" -ne 0 ]; then
  echo "$failures check(s) failed."
  exit 1
fi
echo "All checks passed."
