# Secrets and environment variables

Grill Them reads its settings from environment variables. The web app reads them from its host, for example Vercel. The Edge Functions read them from the function secrets of the Supabase project.

This page lists each name and the side that reads it. It also gives a layout that keeps the values in [Doppler](https://docs.doppler.com/docs).

Doppler is optional. The code does not call Doppler. It reads environment variables only. You can set each name by hand at each host and ignore the Doppler sections.

This page holds names only. Do not put a value in this repository, in an issue or in a pull request.

## Names the code reads

- **Functions** means the Supabase Edge Functions in `supabase/functions`.
- **Web app** means the Next.js app.
- A **secret** value is a credential. A **private** value is not a credential, but you keep it out of public files. A **public** value is safe to show.
- `<SLUG>` is a recipient label in capital letters, with `_` in place of `-`. The label `grok` gives `WEBHOOK_GROK`.

### Names you set

| Name | Read by | Kind | Recommended config | Use |
| --- | --- | --- | --- | --- |
| `BASE_URL` | Functions | public | `prd_supabase` | The address of your web app. The functions use it to build answer links. Set it for your own deployment. If it is not set, the functions use the address in the code. With your own address, every answer link is on that address. Only the hosted address has a second domain, for the answer links of Please Clarify. |
| `CALLER_HASH_SECRET` | Functions | secret | `prd_supabase` | Required. The functions use it as the key for the hash of a caller address in the limits on creation. Without it, each create returns an error that names this secret. See [`supabase/README.md`](../supabase/README.md#limits-on-creation). |
| `FORWARD_SECRET_PREVIOUS` | Functions | secret | `prd_supabase` | Leave it unset in normal operation. The procedure for a planned change of `FORWARD_SECRET` sets it for a short time. Do not set it when the old value is no longer secret. See [`supabase/README.md`](../supabase/README.md#limits-on-creation). |
| `CREATE_LIMIT_ANONYMOUS`, `CREATE_LIMIT_ACCOUNT`, `CREATE_LIMIT_EMAIL` | Functions | public | `prd_supabase` | Optional. They are the three numbers for the limits on creation. The code has a default for each. |
| `MCP_API_KEY` | Functions | secret | `prd_supabase` | Optional. When it is set, the `mcp` function refuses a tool call that does not send this key. |
| `RESEND_API_KEY` | Functions | secret | `prd_supabase` | Optional. Without it, the functions send no email. |
| `RESEND_FROM` | Functions | public | `prd_supabase` | Optional. The sender address for email. Set it to an address on your own domain. |
| `GRILL_WEBHOOK_KEY` | Functions | secret | `prd_supabase` | Optional. The functions send it as `Authorization: Bearer` to a `WEBHOOK_<SLUG>` address that has no key of its own. |
| `WEBHOOK_KEY_<SLUG>` | Functions | secret | `prd_supabase` | Optional. The key for one `WEBHOOK_<SLUG>` address. It replaces `GRILL_WEBHOOK_KEY` for that recipient. |
| `FORWARD_SECRET` | Functions and web app | secret | `prd` | The web app and the `mcp` function sign the caller address with it. The `grill` function checks the signature. Both sides need the same value. See [`supabase/README.md`](../supabase/README.md#limits-on-creation). |
| `WEBHOOK_<SLUG>` | Functions and web app | secret | `prd` | Optional. The webhook address for one recipient label. The functions send the clarification there. The web app only checks that the name is set. |
| `LEGACY_WEBHOOK_USER_IDS` | Functions and web app | private | `prd` | You need it only with `WEBHOOK_<SLUG>`. It is a comma-separated list of the auth user ids that own the `WEBHOOK_<SLUG>` addresses. Both sides need the same value. |
| `AI_GATEWAY_API_KEY` | Functions and web app | secret | `prd` | Optional. The key for AI drafting and for suggested options. Without it, those features are off. |
| `AI_GATEWAY_MODEL` | Functions and web app | public | `prd` | Optional. The model id. The code has a default. |
| `GRILL_THEM_FUNCTIONS_URL` | Web app | public | `prd_vercel` | The address of your functions. Set it for your own deployment. If it is not set, the web app uses the address in the code. The web app reads it when it builds, for the `/api` rewrites, and when it runs, for the first name on a link preview. Give both the same value. |
| `CLARIFY_START_SITES` | Web app | private | `prd_vercel` | Optional. List approved public company domains, separated by commas. Use a bare domain such as `example.com`. A matching visitor sees the source domain. |
| `CLARIFY_REDIRECT_ORIGIN` | Web app | public | `prd_vercel` | Optional. The redirect switch that `README.md` describes. |
| `CALLER_ADDRESS_HEADER` | Web app | public | None on Vercel | You need it only on a web host that is not Vercel. Set it at that host. The web app ignores it when `VERCEL` is `1`. See the note on `VERCEL` below and [`supabase/README.md`](../supabase/README.md#limits-on-creation). |

`lib/cloud/email.ts` also reads the two `RESEND_*` names, but no web app route uses that file.

The scripts in `scripts/` and the tests read some other names for local runs. Those names are not part of a deployment.

### Names a platform writes

A platform or the framework sets these names. Do not put them in Doppler. The notes below give the exceptions.

| Name | Read by | Kind | Who writes it |
| --- | --- | --- | --- |
| `SUPABASE_URL` | Functions | public | Supabase gives it to each function. |
| `SUPABASE_SECRET_KEYS` | Functions | secret | Supabase gives it to each function. It holds the secret keys of the project as a JSON object. The functions use the key named `default`, or the first key. |
| `SUPABASE_SERVICE_ROLE_KEY` | Functions | secret | Supabase gives it to each function. It is the old key. The functions use it only when `SUPABASE_SECRET_KEYS` has no key. |
| `NEXT_PUBLIC_SUPABASE_URL` | Web app | public | The Supabase integration for Vercel. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Web app | public | The Supabase integration for Vercel. |
| `SUPABASE_URL` | Web app | public | The Supabase integration for Vercel. |
| `SUPABASE_SECRET_KEY` | Web app | secret | The Supabase integration for Vercel. |
| `SUPABASE_SERVICE_ROLE_KEY` | Web app | secret | The old key. The web app uses it only when `SUPABASE_SECRET_KEY` is not set. See the note below. |
| `NODE_ENV` | Web app | public | Next.js sets it. Do not set it yourself. |
| `VERCEL` | Web app | public | Vercel sets it to `1` when the project exposes the system environment variables. See the note below. Never set it on a different host. See [`supabase/README.md`](../supabase/README.md#limits-on-creation). |

Notes:

- Supabase refuses a function secret whose name starts with `SUPABASE_`. A name like that in `prd` or in `prd_supabase` cannot sync to Supabase.
- The server routes of the web app read `SUPABASE_SECRET_KEY` first, then `SUPABASE_SERVICE_ROLE_KEY`. Set one of them. When you delete a secret key in Supabase, make sure that `SUPABASE_SECRET_KEY` holds a key that still exists. On 2026-12-12 the Supabase integration page for Vercel did not list this name. Look in your Vercel project. If the name is not there, set it in Vercel or in `prd_vercel`. Do not put it in `prd`.
- If you do not use the Supabase integration for Vercel, set `SUPABASE_URL`, `SUPABASE_SECRET_KEY` and the two `NEXT_PUBLIC_*` names yourself, in Vercel or in `prd_vercel`.
- Set the two `NEXT_PUBLIC_*` names for your own project. If they are not set, the web app uses the values in `lib/supabase.ts`.
- `VERCEL` is a system environment variable. [Vercel's documentation](https://vercel.com/docs/environment-variables/system-environment-variables) says that it shows that the system environment variables are exposed to the deployments of the project. The Vercel project setting "Enable access to System Environment Variables" turns this on or off. You find it in the project settings, under Environment Variables. The web app reads the caller address from Vercel's header only when `VERCEL` is `1`. With the setting off, the web app handles a request as it does on a different host. Make sure that the setting is on for your project.

## Recommended Doppler layout

Use one Doppler project. `doppler.yaml` calls it `grill-them`.

```
prd                root config: names that both sides read
├── prd_supabase   branch config: names that only the functions read
└── prd_vercel     branch config: names that only the web app reads
dev                root config: local use
stg                root config: a staging deployment, if you have one
```

- A branch config gets each name of its root config. When you change a value in `prd`, Doppler changes it in the two branch configs.
- A branch config can also hold its own value for a name. That value replaces the root value in that branch.
- The name of a branch config starts with the name of its root config.
- Put a name that both sides read in `prd`. You then enter the value one time.
- Sync the two branch configs. Do not sync `prd` itself. Each host then gets the shared names and its own names, and no others.

Create two syncs:

| Doppler config | Destination |
| --- | --- |
| `prd_supabase` | The function secrets of your Supabase project |
| `prd_vercel` | The Production environment of your Vercel project |

Continuous integration needs no sync and no deployment credentials. The tests use variable names from this page with fixture values only. The `check` workflow reads no repository secret. Thus you store no real secret in GitHub Actions.

## First-time setup

A person does the steps that enter a value or give access. An agent can help with the other steps. The skill in `skills/grill-them-secrets` gives the rules for an agent.

These steps are for the names and the syncs only. [`supabase/README.md`](../supabase/README.md#deploy-order) has the migrations and the deploy order. Read it too. It says which names you must set before a deploy.

1. Create a Doppler project. Use the name `grill-them`, or change `project` in `doppler.yaml`.
2. Under `prd`, create the branch configs `prd_supabase` and `prd_vercel`.
3. Enter each value that your deployment needs, in the config that the table recommends. Use the Doppler dashboard. The table says which names are optional and which name you leave unset.
4. Do the comparison in [Before you create a sync](#before-you-create-a-sync) for each of the two syncs.
5. Create the Supabase sync from `prd_supabase`. Doppler asks for a Supabase personal access token. Create the token yourself. Paste it into Doppler.
6. Create the Vercel sync from `prd_vercel`. Select the Production environment. Doppler needs one sync for each Vercel environment. Doppler also asks for a Vercel variable type. Read [Doppler's Vercel page](https://docs.doppler.com/docs/vercel) before you select one.
7. Deploy the web app again. Vercel applies a changed variable only to a new deployment. The functions read a new secret immediately.
8. Do the checks in [Check a sync without reading values](#check-a-sync-without-reading-values).

Some hosts do not show a value after you save it. `supabase secrets list` prints a digest, not the value. Vercel does not show a variable of type Secret again. People with access to the Vercel project can view a variable of a different type. To move a value that you cannot view into Doppler, get it from its source again or make a new one.

For local work, use these commands:

```bash
doppler login
doppler setup
doppler run -- npm run dev
```

`doppler setup` reads `doppler.yaml` and selects the `dev` config. `doppler run` gives the `dev` values to the command. Do not use it with a command that prints its environment.

## Before you create a sync

A sync starts when you create it. Doppler's Supabase page says that the secrets sync immediately. Compare the names first.

Do the comparison one time for each sync. Use the config that the sync reads and the destination that the sync writes.

| Sync | Names in the Doppler config | Names at the destination |
| --- | --- | --- |
| Supabase | `doppler secrets --only-names --project grill-them --config prd_supabase` | `supabase secrets list` |
| Vercel | `doppler secrets --only-names --project grill-them --config prd_vercel` | The settings of the Vercel project, Production environment |

The list of a branch config includes the names from `prd`.

1. List the names in the Doppler config of the sync.
2. List the names at the destination of the same sync.
3. Write the owner of each name at the destination. The owner is Doppler, a platform or integration, or a person who set the name by hand.
4. Find each name that is in the two lists. Expect the sync to replace the value at the destination with the value from Doppler.
5. Give each name one owner. If Doppler owns the name, make sure that Doppler holds the correct value. If Doppler does not own the name, remove the name from the Doppler config before you create the sync.

## Delete a sync

When you delete a sync, Doppler asks what to do with the synced values at the destination. Doppler's Vercel page shows this choice. The maintainers saw the same choice for the Supabase sync.

Select the option that keeps the values at the destination. The functions and the web app continue to work with those values.

Delete the values at the destination only as a separate decision, when you want those names removed from the host. If you delete them, the functions or the web app lose those names.

## Add a name

When a sync is active, a name that you save in Doppler goes to the destination. Check the destination before you add the name.

1. Find the side that reads the name. Select the config from the layout above.
2. Find each destination that the config reaches. `prd_supabase` reaches Supabase. `prd_vercel` reaches Vercel. `prd` reaches the two destinations.
3. List the names at each of those destinations. The table in [Before you create a sync](#before-you-create-a-sync) shows how.
4. If the name is at a destination already, find its owner. Expect the sync to replace that value with the value from Doppler. Continue only if Doppler must own the name. If a platform or a person owns it, stop.
5. Enter the value in the Doppler dashboard.
6. Wait for the sync. If the web app reads the name, deploy the web app again.
7. Check the name at the destination.
8. Add the name to the table on this page in the same pull request as the code that reads it.

Do not enter a value with the Doppler CLI. `doppler secrets set` reads the value as normal terminal input. Doppler's documentation says that this keeps the value out of the shell history. It does not say that the terminal hides the value. The terminal can show the value while you type or paste it. A recording of the terminal or of the screen can keep it. Without `--silent`, the command also prints the value when it finishes.

## Rotate a value

These steps are for a value that an issuer gives you, for example an API key. For `FORWARD_SECRET` and `CALLER_HASH_SECRET`, read [Values that you make yourself](#values-that-you-make-yourself).

Do not cancel the old value before step 9. A place that still holds the old value stops working when you cancel it.

1. Make the new value at its source. Keep the old value active.
2. List the candidates. A candidate is a place that holds its own value for the name.
   - In the Doppler dashboard, look in `prd`, in the two branch configs, and in `dev` and `stg`. A change in `prd` reaches a branch config only when the branch config has no value of its own. Doppler's page on [comparing secrets](https://docs.doppler.com/docs/comparing-secrets) says that a row with an inherited value shows the source config.
   - Add each place outside Doppler where a person set the name by hand. Examples are a different Vercel environment and a second Supabase project.
3. A person who can view the values gives each candidate one of three states:
   - The state is "migrate" when the candidate holds the credential that you retire.
   - The state is "independent" when the candidate holds a different credential for the same name. A branch config can do this on purpose. Do not change this candidate.
   - The state is "unknown" when nobody confirmed which credential the candidate holds. Do not change this candidate until a person finds its state.
4. If a candidate with the state "migrate" reaches Supabase, record the digest of the name at Supabase now. This is the baseline. Take it before you change Doppler.
5. Enter the new value in each candidate with the state "migrate". Leave the other candidates as they are.
6. If the web app gets the name from a candidate that you changed, deploy the web app again.
7. Get evidence that each destination that you changed holds the new value:
   - At Supabase, compare the digest with the baseline. A different digest shows that a new value arrived. If the digest is the same, read [If the digest did not change](#if-the-digest-did-not-change).
   - At Vercel there is no digest. A feature that works is not evidence, because the old value still works. Use evidence that belongs to the new value and to the deployment that you test. For example, send one request to a feature that the new deployment of the web app serves. Record the time. Then find that request in the issuer's record of the new key.
   - The functions and the web app can get the same new value. Then use of the new key at the issuer does not show which side used it. Test a feature that the web app serves without the functions. Use the evidence only if the issuer's record matches your request to the web app.
   - If the issuer gives no such evidence, read [If the issuer shows no use of the new value](#if-the-issuer-shows-no-use-of-the-new-value).
8. Look at the full list of candidates from step 2 before you cancel the old value. Do not look only at the candidates that you changed. Cancel only when each candidate is in one of these two states:
   - The candidate is migrated. It holds the new value. If it reaches a destination, one of two things is true. You have the evidence from step 7 for that destination, or the person selected the fallback for it. A candidate that reaches no destination, for example `dev`, is migrated when the person entered the new value there.
   - The candidate is independent. The person confirmed that it holds a different credential.

   If one candidate is unknown, keep the old value active. Do not enter the new value in that candidate. A person finds out which credential the candidate holds, for example from the person who set it. That person then gives the candidate a state. If the state is "migrate", do steps 4 to 7 for that candidate.
9. Cancel the old value at its source. Then use the features that read the name, on each side.

### If the digest did not change

A digest that is the same as the baseline can have more than one cause. Do not cancel the old value until you know the cause. These are examples. The list is not complete.

- The sync is late. Wait, then list the names again.
- The sync failed. Look at the sync in the Doppler dashboard.
- The config that the sync reads did not change. Look at the logs of that config in Doppler. A branch config with its own value does not get a change from `prd`.

If none of these examples explains the digest, keep the old value active and continue to look for the cause.

### If the issuer shows no use of the new value

Some issuers do not show which key was used. Then you have no evidence that belongs to the new value. Write this in your record of the rotation.

Use this fallback:

1. A person selects the time to cancel the old value. Select a time when that person can watch the feature.
2. Before that time, make sure that you can restore the feature. To restore, you make one more new value at the source, enter it in each candidate that you changed and deploy the web app again.
3. Cancel the old value at the selected time. Use the feature immediately.
4. If the feature fails, restore it first. Then find the cause. The failure can have a different cause.

The fallback replaces the evidence of step 7 only. It does not replace step 8. Do not use it while a candidate is unknown.

### Values that you make yourself

`FORWARD_SECRET` and `CALLER_HASH_SECRET` have no issuer. You make each value yourself. The steps in [Rotate a value](#rotate-a-value) are not for these two names.

[`supabase/README.md`](../supabase/README.md#limits-on-creation) is the guide for the two names:

- For `FORWARD_SECRET`, that file has a procedure. Find the line "To change `FORWARD_SECRET`". This page does not repeat the procedure.
- For `CALLER_HASH_SECRET`, that file has no procedure. It says what a change does: the counts of callers with no credential start again. Read the entry for `CALLER_HASH_SECRET` in its list "Secrets" before you change the value.

The procedure for `FORWARD_SECRET` has two cases. Find your case before you start.

| Case | What to do with `FORWARD_SECRET_PREVIOUS` |
| --- | --- |
| A planned change. The old value is still secret. | The procedure sets it for a short time and then removes it. |
| The old value is no longer secret. | Do not set it. If the name is in `prd_supabase` or at Supabase already, remove it. While the name holds the old value, the functions accept a signature made with the old value. |

These points apply when you use the layout on this page:

- A function secret is a name in `prd_supabase` or in `prd`. A variable in the web app's environment is a name in `prd_vercel` or in `prd`.
- `FORWARD_SECRET` is in `prd`, so one change in Doppler goes to the two destinations. The web app uses the new value after its next deployment.
- In a planned change, the procedure sets `FORWARD_SECRET_PREVIOUS` before it changes `FORWARD_SECRET`. Keep that order. Check that `FORWARD_SECRET_PREVIOUS` is at Supabase before you change `FORWARD_SECRET` in `prd`.
- `CALLER_HASH_SECRET` is in `prd_supabase` only.
- Before a change, list the candidates as in step 2 of [Rotate a value](#rotate-a-value). A branch config with its own value does not get a change from `prd`. If the old value is no longer secret, a candidate that keeps the old value keeps it in use.
- When you remove `FORWARD_SECRET_PREVIOUS`, delete it in `prd_supabase`. Then check that the name is gone at Supabase.
- A person enters and removes each value in the Doppler dashboard.

## Remove a name

1. Remove the code that reads the name. Search the code to make sure that no file reads it.
2. Delete the name in the Doppler config that holds it. Use the dashboard.
3. Check that the name is gone at the destination.
4. If the web app read the name, deploy the web app again.

## Check a sync without reading values

Check each sync with its own config and its own destination. The table in [Before you create a sync](#before-you-create-a-sync) gives the two pairs.

- In Doppler, the dashboard lists each sync. This command prints the names of one config. Use `prd_supabase` for the Supabase sync and `prd_vercel` for the Vercel sync:

  ```bash
  doppler secrets --only-names --project grill-them --config prd_supabase
  ```

- At Supabase, `supabase secrets list` prints each name with a digest. Compare the names with the list from `prd_supabase`. A digest changes when the value changes.
- At Vercel, the project settings list the variable names for each environment. Compare the names with the list from `prd_vercel`. A name in that list shows that the variable is there. It does not show which value the variable holds. Do not run `vercel env pull`. It writes the values to a file.
- Then use the feature that reads the name, on your own deployment. A feature that fails tells you to look for the cause. A wrong value is one possible cause. Other causes are possible, for example a deployment that is not new or a fault at the service that gives the key. During a rotation, a feature that works does not show which value the host holds. See [Rotate a value](#rotate-a-value).

Do not run `doppler secrets` without `--only-names`. It prints values. Do not run `doppler secrets download`. It prints the values or writes them to a file.

## What the sync does

The maintainers checked the items below on 2026-12-12.

The documentation says:

- `doppler.yaml` has a `setup` list with `project` and `config`. `doppler setup` reads it. ([Doppler CLI](https://docs.doppler.com/docs/cli))
- A change to a root config updates its branch configs. A value that a branch config overrode stays as it is. ([Root configs](https://docs.doppler.com/docs/root-configs), [Branch configs](https://docs.doppler.com/docs/branch-configs), [Deletion recovery](https://docs.doppler.com/docs/deletion-recovery))
- The Supabase sync uses a Supabase personal access token. The secrets sync immediately when you create the sync. You can check the result with `supabase secrets list`. You can create a separate sync for each Supabase branch. ([Doppler and Supabase](https://docs.doppler.com/docs/supabase))
- Each Vercel environment needs its own sync. When you delete a Vercel sync, Doppler offers to delete the synced variables in Vercel. ([Doppler and Vercel](https://docs.doppler.com/docs/vercel))
- `doppler secrets --only-names` prints names only. ([Accessing secrets](https://docs.doppler.com/docs/accessing-secrets))
- Functions read a new secret immediately. A custom secret name cannot start with `SUPABASE_`. ([Supabase function secrets](https://supabase.com/docs/guides/functions/secrets))
- A changed Vercel variable applies only to a new deployment. ([Vercel environment variables](https://vercel.com/docs/environment-variables))
- `VERCEL` shows that the system environment variables are exposed to the deployments of the project. Its example value is `1`. It is there at build time and at run time. ([Vercel system environment variables](https://vercel.com/docs/environment-variables/system-environment-variables))
- The Supabase integration writes its own variables to the Vercel project. ([Supabase on the Vercel Marketplace](https://supabase.com/docs/guides/integrations/vercel-marketplace))

The maintainers saw the behaviour below in December 2026. The documentation did not state it on that date. Check it in your own project.

- A sync adds and updates the names that Doppler manages. It leaves the other names at the destination.
- When you delete a name in Doppler, the sync removes it at the destination.
- Doppler adds `DOPPLER_CONFIG`, `DOPPLER_ENVIRONMENT` and `DOPPLER_PROJECT` at the destination.
- For a Supabase project with no branches, Doppler accepted one sync only.
- When you delete the Supabase sync, Doppler asks if it must leave or delete the synced secrets. See [Delete a sync](#delete-a-sync).
