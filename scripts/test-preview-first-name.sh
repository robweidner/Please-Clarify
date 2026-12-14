#!/usr/bin/env bash
# Tests the migration that adds grills.preview_first_name on a real PostgreSQL server: the default, the
# check on the column, the grants and the lock timeout. The function tests cannot do this, because they
# use no database.
#
# The script makes a new database on the server, builds the `grills` table there, applies the migration,
# tests, and drops the database. It also makes the three Supabase roles for the time of the test when the
# server does not have them. It needs psql and a role that can create databases and roles.
#
# Give the server with the standard variables of psql. PGHOST is required, and it must be this machine:
#
#   PGHOST=127.0.0.1 PGPORT=5432 PGUSER=postgres PGPASSWORD=postgres scripts/test-preview-first-name.sh
#
# Never point it at a deployed project. The script has the same two guards as
# scripts/test-create-reservations.sh:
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

# The names in this file are UTF-8 text.
export PGCLIENTENCODING=UTF8

here="$(cd "$(dirname "$0")" && pwd)"
migrations="$here/../supabase/migrations"
migration="${MIGRATION_FILE:-$migrations/20261213192822_grills_preview_first_name.sql}"
db="preview_name_test_$$"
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
# A statement that must fail: its output and its error text, with no error status.
fails() { sql -c "$1" 2>&1 || true; }

# The first session makes nothing. It fails here when the server is not on this machine.
host="$(admin -c '\echo :HOST')"

cleanup() {
  if [ "$made_db" = 1 ]; then
    admin -c "drop database if exists $db with (force)" >/dev/null 2>&1 || true
  fi
  for role in ${made_roles[@]+"${made_roles[@]}"}; do
    admin -c "drop role if exists $role" >/dev/null 2>&1 || true
  done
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
# The check on the column works on characters, so the database holds its text as UTF-8.
admin -c "create database $db template template0 encoding 'UTF8'"
made_db=1

# The table as the repository builds it: the first migration makes it. The statements after it stand in
# for the later files, which need the Supabase platform: the brand column, the grants of the signed-in
# role and the grant that the platform gives the service role on every table. Three rows are there
# before the new migration, one for each state.
sql -f "$migrations/20261211003146_create_grills.sql" >/dev/null
sql -f - <<'SQL'
alter table public.grills add column brand_variant text not null default 'grill-them';
grant usage on schema public to anon, authenticated, service_role;
grant select (id, asker, recipient, question, context, options, status, answer, answered_by, expires_at,
  created_at, answered_at, brand_variant) on public.grills to authenticated;
grant all on public.grills to service_role;
insert into public.grills (asker, question, token_hash, status, brand_variant) values
  ('Maya Okafor', 'Which day works?', 'hash-1', 'pending', 'please-clarify'),
  ('Rob''s AI', 'Charcoal or gas?', 'hash-2', 'answered', 'grill-them'),
  ('maya@example.com', 'Which day works?', 'hash-3', 'expired', 'please-clarify');
SQL

# 1. The migration does not wait without end for the table. A session that holds the table makes it
#    stop after about five seconds, and then nothing of the file is there.
sql -c "begin; lock table public.grills in access share mode; select pg_sleep(8); commit;" >/dev/null 2>&1 &
holder=$!
sleep 1
started=$SECONDS
result="$(sql -f "$migration" 2>&1 || true)"
waited=$((SECONDS - started))
wait "$holder"
check_match "the migration stops when another session holds the table" "$result" 'lock timeout'
check_match "after about five seconds" "$waited" '^[456]$'
check "and it leaves no column behind" \
  "$(sql -c "select count(*) from information_schema.columns where table_name = 'grills' and column_name = 'preview_first_name'")" 0

# 2. The migration applies, and each row that was there keeps the anonymous preview.
after="$(sql -f "$migration" -c 'show lock_timeout')"
echo "Applied $(basename "$migration") to the test database on $host."
check "the session has its own lock timeout again after the file" "$after" 0
check "the three rows that were there hold no name" \
  "$(sql -c "select count(*) filter (where preview_first_name is null), count(*) from public.grills" | tr '|' ' ')" "3 3"
check "a new row holds no name by default" \
  "$(sql -c "insert into public.grills (asker, question, token_hash, brand_variant) values ('Maya', 'q', 'hash-4', 'please-clarify') returning preview_first_name is null")" t
check "the first transaction defers validation" \
  "$(sql -c "select convalidated from pg_constraint where conname = 'grills_preview_first_name_check'")" f
sql -f "$migrations/20261213210100_validate_preview_name.sql"
sql -c "create schema auth; create table auth.users(id uuid primary key)"
sql -f "$migrations/20261213210200_confirmed_preview_names.sql"
for role in anon authenticated; do
  check "$role cannot read account settings" "$(sql -c "select has_table_privilege('$role','public.confirmed_preview_names','select')")" f
done
check "the check is validated" \
  "$(sql -c "select convalidated from pg_constraint where conname = 'grills_preview_first_name_check'")" t

# 3. The column takes one first name on a Please Clarify clarification.
store() {
  # store <brand> <name as an SQL string literal, with E'' escapes allowed>
  fails "insert into public.grills (asker, question, token_hash, brand_variant, preview_first_name) values ('a', 'q', 'h', '$1', $2) returning 'stored'"
}
for name in "'Maya'" "'Al'" "'Anne-Marie'" "'Zoë'" "'D’Arcy'" "'O''Neil'" "'Łukasz'" "'Abcdefghijklmnopqrst'"; do
  check "a Please Clarify clarification stores $name" "$(store please-clarify "$name")" stored
done

# 4. It refuses everything else: a last name, an email address, a link, a number, markup, other scripts,
#    a name that is too short or too long, and white space of any kind.
for name in "'Maya Okafor'" "'maya@example.com'" "'https://example.com/maya'" "'Maya2'" "'007'" "'M'" \
  "'Abcdefghijklmnopqrstu'" "'-Maya'" "'Maya-'" "'''Maya'" "'<b>Maya</b>'" "'Maya,'" "'Dr.'" "'名前'" "'Майя'" \
  "'Ma×ya'" "''" "' '" "' Maya'" "'Maya '" "E'Maya\\n'" "E'Maya\\nOkafor'" "E'Maya\\tOkafor'" "'Maya_Okafor'" "'Maya.Okafor'"; do
  check_match "a Please Clarify clarification refuses $name" "$(store please-clarify "$name")" \
    'violates check constraint "grills_preview_first_name_check"'
done

# 5. Only a Please Clarify clarification holds a name.
check_match "a Grill Them clarification refuses a name" "$(store grill-them "'Maya'")" \
  'violates check constraint "grills_preview_first_name_check"'
check "a Grill Them clarification stores no name" "$(store grill-them null)" stored
check_match "a clarification with a name cannot change to Grill Them" \
  "$(fails "update public.grills set brand_variant = 'grill-them' where preview_first_name = 'Maya'")" \
  'violates check constraint "grills_preview_first_name_check"'
check_match "a stored name cannot change to other text" \
  "$(fails "update public.grills set preview_first_name = asker where asker = 'Maya Okafor'")" \
  'violates check constraint "grills_preview_first_name_check"'
check "a stored name can go back to no name" \
  "$(sql -c "update public.grills set preview_first_name = null where preview_first_name = 'Al' returning 'cleared'")" cleared

# 6. Only the service role reaches the column. The signed-in role still reads the columns it had.
check "the service role reads the column" \
  "$(sql -c "set role service_role; select count(*) from public.grills where preview_first_name = 'Maya'")" 1
check "the service role writes the column" \
  "$(sql -c "set role service_role; insert into public.grills (asker, question, token_hash, brand_variant, preview_first_name) values ('a', 'q', 'h', 'please-clarify', 'Dana') returning preview_first_name")" Dana
for role in anon authenticated; do
  check_match "$role cannot read the column" \
    "$(fails "set role $role; select preview_first_name from public.grills")" 'permission denied for table grills'
  check_match "$role cannot read every column" \
    "$(fails "set role $role; select * from public.grills")" 'permission denied for table grills'
  check_match "$role cannot write the column" \
    "$(fails "set role $role; update public.grills set preview_first_name = 'Maya'")" 'permission denied for table grills'
  check "$role has no grant on the column" \
    "$(sql -c "select has_column_privilege('$role', 'public.grills', 'preview_first_name', 'select, insert, update, references')")" f
done
check "the signed-in role still reads the columns it had, behind row level security" \
  "$(sql -c "set role authenticated; select count(*) from (select id, asker, brand_variant from public.grills) as allowed")" 0
check "row level security is still on" "$(sql -c "select relrowsecurity from pg_class where oid = 'public.grills'::regclass")" t

echo
if [ "$failures" -ne 0 ]; then
  echo "$failures check(s) failed."
  exit 1
fi
echo "All checks passed."
