# Grill Them backend

Edge Functions in `functions/` (verify_jwt off, own token auth). Table `public.grills` has RLS on. The anonymous role has no grant on it. A signed-in account reads selected columns of the clarifications where it is the asker or the recipient. The hub's Outbox and Inbox read through those column grants and one policy, and the other hub tables have their own grants and policies. All writes go through the functions with the service role.
Vercel rewrites `/api/grill`, `/api/answer`, `/api/status` and `/api/mcp` to these functions. `GRILL_THEM_FUNCTIONS_URL` in the web app's environment sets the functions address, for example to point a test deployment at a test project.
Optional secret: `GRILL_WEBHOOK_KEY` (sent as `Authorization: Bearer` on outbound webhooks).
Secret `LEGACY_WEBHOOK_USER_IDS`: comma-separated auth user ids that own the `WEBHOOK_<SLUG>` secrets. A signed-in or API-key caller reaches a `WEBHOOK_<SLUG>` webhook only if its user id is in this list. A caller with no credential never reaches one. Set the same value in Vercel so `/api/buddies` reports `has_legacy_webhook` correctly. Set this secret before the first deploy stage (see Deploy order).

## Limits on creation

The `grill` function limits how many clarifications one caller creates in one hour. The `mcp` function creates through `grill`, so the same limits hold there. Reading and answering have no limit.

| Caller | Counted by | Default in one hour | Function secret |
| --- | --- | ---: | --- |
| No API key and no session | Caller address | 30 | `CREATE_LIMIT_ANONYMOUS` |
| Account, by key or by session | Account | 120 | `CREATE_LIMIT_ACCOUNT` |
| Account, clarifications marked for mail | Account | 20 | `CREATE_LIMIT_EMAIL` |
| The demo (`source: "try_it"`) | All callers together | 60 | None. The number is fixed. |

The function reserves each create before any webhook, mail or paid model call. A refused create returns status 429 with `error: "rate_limited"`, a `detail` sentence, `retry_after_seconds`, and a `Retry-After` header. Both give the same whole number of seconds, from 1 to 3600. A demo create also counts for its caller address. When the demo is full, the create returns status 429 with `error: "try_it_rate_limited"`, `retry_after_seconds` and the `Retry-After` header. That refusal has no `detail` sentence.

How the numbers work:

- The database function `reserve_create` counts the last hour and reserves the new create in one transaction. It locks each count that it reads until the transaction ends. Creates that arrive at the same moment wait for each other, so they cannot pass a limit together.
- When a create counts in two places, such as an account and its mail, the function reserves it in both places or in neither.
- The hour moves with the clock. No count starts again at midnight.
- A reservation stays when a later step of the create fails. A count can then be higher than the number of clarifications. It is never lower.
- The number for mail counts each create that the function marks for mail. The function marks a create when it has a mail provider key and the create names an email address, a contact with an email address, or a recipient with an account. A marked create counts also when no mail goes out, for example when the recipient turned mail off or the provider refused the message.
- The table `create_reservations` holds one row for each reservation: the name of the count and the time. A row that is older than one hour is in no count. A job that runs every ten minutes deletes those rows.
- A number in a function secret is a whole number from 0 to 2147483647. The function ignores any other value and uses the default.
- The retry time is the time until the oldest counted create leaves the hour. After you lower a number below the count that a caller already has, the function can refuse the caller again at that time. With the number 0, the function refuses every create, and the retry time has no meaning.

Secrets:

- `CALLER_HASH_SECRET` (function secret, required): a long random value. Without it, every create returns status 500 and names this secret. The function does not store a caller address. It stores an HMAC of the address, with this secret as the key. IPv4 counts the full address and IPv6 counts the /64. The key holds no date, so the count holds across midnight. The trade-off is this: while the secret stays the same, one address always gives the same hash. See "How long the database holds a hash" below. When you change this secret, the counts of callers with no credential start again.
- `FORWARD_SECRET` (function secret and web app environment, same value): a second long random value. It is never the service-role key. The `grill` function sees the web app and the `mcp` function as the caller. They pass the caller address on in `x-grill-caller-address`, and they sign it in `x-grill-forward-signature`. The signature is the time in seconds and an HMAC-SHA256 of that time and the address, with this secret as the key. No request carries the secret itself. The `grill` function accepts a signature for 60 seconds before and after its time, and only for the address that it signs. It ignores a forwarded address that has no such signature. The clock of the web host and the clock of the functions must agree within those 60 seconds.
- `FORWARD_SECRET_PREVIOUS` (function secret, only while you change `FORWARD_SECRET`): the old value. The functions accept a signature made with either value. This secret counts only together with `FORWARD_SECRET`. When `FORWARD_SECRET` is unset or empty, the functions accept no signature, and each caller that comes through a forwarder shares one count.
- `CALLER_ADDRESS_HEADER` (web app environment, only on a host other than Vercel): the request header in which your host puts the caller address and replaces any value that the caller sent. On Vercel the web app reads `x-vercel-forwarded-for` and ignores this value. The web app knows that it runs on Vercel only when `VERCEL` is `1`. Vercel sets `VERCEL` when the project setting "Enable access to System Environment Variables" is on. You find it in the project settings, under Environment Variables. With that setting off, the web app handles a request as it does on another host. Keep the setting on. With no header named, the web app vouches for no address. Never set `VERCEL` on another host. With `VERCEL=1` the forwarder trusts `x-vercel-forwarded-for`, and on another host the caller can send that header.
- The three numbers in the table (function secrets, optional).

How long the database holds a hash:

- Each reservation of a caller with no credential is one row with the hash. The job deletes a row at its first run after the row is one hour old. The job runs every ten minutes, so a row usually stays for 60 to 70 minutes.
- That time is not an upper limit. When the job runs late, fails or is off, the rows stay until its next good run. The counts stay correct, because a row that is older than one hour is in no count.
- A caller that creates again and again always has a row in the table. The same address gives the same hash while the secret stays the same, so those rows show that they belong to one address.
- The job deletes rows from the table only. A backup of the database keeps the rows that it holds until the backup itself ends.
- "Owner check of the job" below shows how to see that the job runs.

To change `FORWARD_SECRET`:

1. Set the function secret `FORWARD_SECRET_PREVIOUS` to the current value. Then set the function secret `FORWARD_SECRET` to the new value. The functions read a new secret at once.
2. Set `FORWARD_SECRET` in the web app's environment to the new value. Deploy the web app.
3. Remove the function secret `FORWARD_SECRET_PREVIOUS`.

If the value is no longer secret, do not use `FORWARD_SECRET_PREVIOUS`. Set the new value in both places. Until the web app runs with the new value, each caller that comes through the web app shares one count.

A caller that no forwarder vouches for shares one count with every other such caller. That is the safe default: a caller cannot leave the count. In this code it covers every request that goes straight to the functions address, because `edgeAddress` in `functions/_shared/backend.ts` returns no address. To count those callers apart, measure which address header the Supabase edge sets itself:

1. On a test project, deploy the function below. It returns the name of each request header and no value, with one exception: the headers that `ADDRESS_HEADERS` names. For those it returns the value when the value is a list of addresses. So it shows no key, token or signature. If the names show another header that can hold an address, add its name to `ADDRESS_HEADERS`. Then deploy again. Add no header that can hold a credential.

   ```ts
   // The function returns a value for these headers only.
   const ADDRESS_HEADERS = ["x-forwarded-for", "x-real-ip", "cf-connecting-ip", "true-client-ip", "x-client-ip"];
   const address = /^(\d{1,3}(\.\d{1,3}){3}|[0-9a-f]{0,4}(:[0-9a-f]{0,4}){2,7})$/i;
   Deno.serve((req) =>
     Response.json({
       names: [...req.headers.keys()],
       values: Object.fromEntries(
         ADDRESS_HEADERS.filter((name) => req.headers.has(name)).map((name) => {
           const value = req.headers.get(name)!;
           return [name, value.split(",").every((part) => address.test(part.trim())) ? value : "(not an address)"];
         }),
       ),
     })
   );
   ```

2. Call it straight at the functions address from two networks, each time with and without a forged header, for example `curl -H "X-Forwarded-For: 198.51.100.9" https://<test ref>.supabase.co/functions/v1/<name>`.
3. Make the same calls through a web deployment that has `GRILL_THEM_FUNCTIONS_URL` set to the test project. A temporary rewrite to the test function is enough. Give that deployment its own `FORWARD_SECRET` value, not the value of a live service.
4. In `values`, find the one header entry that always holds the real address of the direct caller and never the forged value. Return that entry from `edgeAddress`. If there is no such entry, leave the function as it is.
5. Delete the test function.

## Deploy order

The deploy has two stages. The first stage holds the webhook routing rule and the `expires_at` field in the MCP result. The second stage holds the limits on creation.

Before the first stage, set the function secret `LEGACY_WEBHOOK_USER_IDS` to the user id of the operator account. Without it, the first stage stops every delivery by recipient label to a `WEBHOOK_<SLUG>` webhook, the owner's included. Each agent of the owner must also send an API key of that account.

1. Deploy the `grill` and `mcp` functions from the last commit before the limits. `git log --oneline -1 --diff-filter=A -- lib/cloud/caller-address.ts` names the commit that adds the limits. Deploy from its parent.
2. Run the hosted check from that same commit. See "The hosted check" below. When it passes, push the branch.
3. Apply the migration `20261212190511_create_reservations.sql` by the rules in Migrations. It adds one table, one function and one job. It changes no existing table and takes no lock on one. The functions of the first stage do not use the new objects. After the apply, run `scripts/compare-schema.sh` again, with a comparison database built from every file. It must report no difference.
4. Set `CALLER_HASH_SECRET` and `FORWARD_SECRET` as function secrets. Set `FORWARD_SECRET` in the web app's environment to the same value. Then deploy the web app, which holds the forwarder. The functions of the first stage ignore the new headers.
5. Deploy the functions with the limits, after the migration and after the forwarder is in place. Without the migration, every create returns status 500, because the function `reserve_create` does not exist. Without the forwarder, every caller that comes through the web app shares one count.
6. Run the hosted check again, from the commit that you deployed. Set `EVAL_SESSION_TOKEN` to the access token of a signed-in test account, and the check also proves that a signed-in account cannot read the table or call the function. Then do the two owner checks below.

A rollback is a redeploy of the functions from the first stage. The table, the function and the job stay. The functions of the first stage do not use them. If the Supabase GitHub integration deploys functions from `main`, stop that before the rollback. Otherwise it can deploy the functions with the limits again.

### The hosted check

The hosted check reads from and writes to the service that it names. Run it only for a deploy that the owner authorized. It needs an opt-in for each run. The script accepts two: the variable `EVAL_LIVE=1` and the argument `--live`.

```bash
EVAL_LIVE=1 node scripts/eval.mjs
node scripts/eval.mjs --live
```

Without one of the two, the script sends no request and checks nothing. No other value of `EVAL_LIVE` is an opt-in. An exit status of 0 is not enough proof. The check passed only when the summary line has the form `<number> passed, 0 failed, <number> total`, with a number above zero. From this version on, the script exits with status 2 when no check ran. The script of the first-stage commit exits with status 0 in that case.

### Owner check after the functions with the limits

A create that succeeds is not enough proof. The functions of the first stage also accept a create, and they use neither `reserve_create` nor the table. Do the three steps in this order:

1. Make sure that the deployed `grill` and `mcp` functions are the functions with the limits. Use the output of your deploy in step 5 of the deploy order, and the function list of the project.
2. Write down the time. Then make one create with no key. It must succeed.
3. On the deployed database, run the statement below with the time from step 2. It only reads, and it returns a number and no hash.

```sql
select count(*) as new_reservations
from public.create_reservations
where bucket like 'address:%' and created_at >= '<time from step 2>';
```

The number must be 1 or more. A create with no key makes one reservation in a count whose name starts with `address:`.

This check has a limit. The statement counts the reservations of all callers with no key from that time on. It cannot show which caller made a reservation. So a number of 1 or more shows only this: the table got one or more reservations of callers with no key at or after the time from step 2. It does not prove that one of them is from your create. A create of another caller in the same period gives the same number. Keep the time between step 2 and step 3 short, so that a reservation of another caller is less probable. The number also does not show which function accepted your create. Step 1 is the evidence for that: the functions with the limits accept a create only after `reserve_create` allows it.

A number of 0 shows that the table has no such reservation from that time on. Then your create succeeded and made no reservation. First make sure that the time in the statement is correct for the clock and the time zone of the database, because a time that is too late also gives 0. Then do step 1 again.

### Owner check of the job

Do this check ten minutes or more after the migration, and again from time to time. Run the statements on the deployed database as the role that applied the migration. The scheduler shows a job only to the role that owns it. The statements only read.

```sql
select jobname, schedule, active from cron.job where jobname = 'prune-create-reservations';

select status, return_message, start_time
from cron.job_run_details
where jobid = (select jobid from cron.job where jobname = 'prune-create-reservations')
order by start_time desc
limit 3;

select now() - min(created_at) as age_of_oldest_row from public.create_reservations;
```

- The first statement returns one row with the schedule `*/10 * * * *` and `active` true.
- The second statement returns the last runs. Each has the status `succeeded`, and the newest started less than 20 minutes ago.
- The third statement returns the age of the oldest row. It is empty when the table has no row. Otherwise it is below 1 hour and 20 minutes.

What a wrong result means:

- The first statement returns no row, or `active` is false: the job is not scheduled. It deletes no row.
- The third statement returns 1 hour and 20 minutes or more: old rows are still in the table. The job did not delete them.
- The second statement shows a run with the status `failed`: that run deleted nothing. Its `return_message` holds the error.
- The second statement returns no run, or the newest run has not ended: this alone does not prove that the job failed. The history of the scheduler can be off or cleared, and a run can be in progress. Wait ten minutes, run the three statements again, and use the third statement to decide.

In each of these cases the counts stay correct. While the job does not delete the old rows, the table keeps each hash.

## Migrations

The files in `migrations/` build the whole schema on a new project. The first seven carry the versions and names of the deployed project's migration history, and each of them holds the statement that the history stores for its version. The CLI decides what to apply by version only, so a project that has these seven versions gets nothing from them. Later files are new changes, such as the table and the function for the limits on creation.

Rules:

- A published file never changes. Add a new file for a change.
- A later change to the grants on `grills` grants or revokes single columns. It does not restate the full column list.
- Make no schema change on a deployed project through the SQL editor or an MCP tool.
- Before each apply to a deployed project, run `scripts/compare-schema.sh`. It compares a database built from these files with the deployed schema and then names the dry-run command. Apply only when the comparison is empty and the dry run lists exactly the new file.

How the migration for the limits builds its index: the file creates the table and the index in one transaction. No other session can see the table before the transaction ends, so the build blocks no write. Both ways to apply a file accept this form: `supabase db push`, and the Supabase GitHub integration. The integration runs each file in one transaction, so a file with `create index concurrently` fails there.

## Answer links and brand

The `grill` function builds the answer link with the rule in `functions/_shared/links.ts`. When `BASE_URL` is the hosted Grill Them address, the answer link of a Please Clarify clarification is on `https://pleaseclarify.com`. Every other answer link is on `BASE_URL`, and so are `answer_url` and `status_url`. A deployment with its own `BASE_URL` keeps every link on that address. The rule needs no new secret.

The `status` function returns `brand_variant` to an authorized caller in every state: waiting, answered and expired. The answer page uses it to show the page of the right product on either domain. A refused reply (401 or 404) holds no field of the clarification. A call with no credential gets `error` and one fixed `detail` line. Every other refused call gets only `error`.

For the earlier brand-only change the components could deploy in either order. For named previews follow the migration, functions, web order below. A web app that is newer than the functions shows the neutral screen for a link that is already answered or expired, because those replies do not name a brand yet. Answer links that exist keep their address and keep working.

## The first name on a link preview

The preview of a Please Clarify answer link can show the first name of the asker: "Maya has a question for you." The asker allows it for one clarification with `public_first_name: true` in the create call. Without that permission the preview is "A question for you."

The signed-in owner confirms the exact name at `/settings/preview-name`. The web route verifies the session and reads or writes only that owner's record in `confirmed_preview_names` using the service role. Browser database roles have no access. API keys and MCP tools can opt in for a question but cannot set a name. Omitted consent defaults to false. Explicit null and other non-booleans return 400.

On an opted-in Please Clarify create, the server copies the authenticated owner's confirmed name to the question. Updating or clearing the setting affects future questions only. Existing links and cached previews retain their original text.

Anyone with a request ID can call `GET /functions/v1/preview?id=<id>` directly, on any host, without a token. It exposes the confirmed snapshot across pending, answered and expired states. Anonymous and unknown IDs yield the same successful response body. Timing can vary. The table belongs to the Realtime publication. Verify the actual subscriber payload for asker, recipient and unrelated accounts in staging before rollout, including column grants and RLS. The private settings table is outside this publication.

The page, Open Graph image and Twitter image may each call the function. The web process shares up to 128 ID lookups per 10 seconds. The Edge Function coalesces requests by ID within each isolate and admits up to 64 new database lookups per 10-second window per isolate. Separate isolates have separate budgets. An overloaded or unavailable reader gives the web app an anonymous fallback. The web fetch uses a 2.5-second timeout. DNS, scheduling, image rendering and page delivery affect total time.

1. Apply the snapshot migration, the separate constraint validation migration, then the private settings migration. The first transaction adds the check as NOT VALID. The exclusive lock is released before the second transaction scans existing rows. The confirmation flag defaults to false on older snapshots.
2. Deploy the grill, mcp and preview functions. The public reader is directly accessible at this point.
3. Deploy the web app, including the signed-in settings page.

For rollback, disable or remove the public preview function first and verify a direct request with a previously named ID returns no name. Restore the earlier web app and writer functions. Keep the additive schema. Chat clients may retain previously cached images and text.

## Tests

Tests for the functions are in `functions/tests/`. They need no database and no network. A stand-in in memory answers the database calls. The functions use no package from `package.json`, and `DENO_NO_PACKAGE_JSON=1` tells Deno not to look for `node_modules`:

```bash
DENO_NO_PACKAGE_JSON=1 deno test --no-prompt --allow-env --allow-read supabase/functions/tests/
```

The test for the migration of the limits needs `psql` and a PostgreSQL server on this machine. It makes a database, applies the migration, calls `reserve_create` from many sessions at the same moment, and drops the database. `PGHOST` is required. Before the script opens a session, it refuses connection settings that name another machine. In each session it first asks the server for its own address. When that address is not on this machine, the session stops before it makes or drops anything:

```bash
PGHOST=127.0.0.1 PGUSER=postgres PGPASSWORD=postgres scripts/test-create-reservations.sh
```

A server in a container is on this machine for the script only when the container shares the network of the host, for example with `docker run --network host`. With a published port, the server reports the address of the container, and the script refuses it.

The test for the migration of the link preview name has the same needs and the same two safeguards. It makes a database, applies the migration, and tries names that the column must accept and names that it must refuse. It also checks the lock timeout and the grants, and then it drops the database. `npm run test:database` runs both scripts:

```bash
PGHOST=127.0.0.1 PGUSER=postgres PGPASSWORD=postgres scripts/test-preview-first-name.sh
```

The test for the web app's part of the limits needs no network. `npm run check` runs it:

```bash
node --import ./lib/core/adapters/ts-resolve.mjs --test lib/cloud/caller-address.test.ts
```

The `check` workflow runs all four on each pull request.
