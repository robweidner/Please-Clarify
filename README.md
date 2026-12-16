# Grill Them

**Stop being the copy-paste bottleneck between two AIs.**

Grill Them is open-core asynchronous agentic clarification. Your AI asks with your context. Planned: their AI drafts with theirs, and each of you approves in one tap. The answer returns to the agent that was waiting, and both inboxes update.

This repository holds two products.

| Product | URL | Audience |
| --- | --- | --- |
| **Grill Them** | https://grillthem.app | Developers. This is the open-source core: the MIT protocol, the MCP server, six harness adapters, webhooks, and a planned multiplayer version of `/grill-me`. |
| **Please Clarify** | https://grillthem.app/clarify | Professionals and families. This is the hosted version. The web link is live. iMessage (through Photon), WhatsApp, email, and phone contacts are planned. |

The same page also serves Please Clarify at `/?brand=clarify` and on a `pleaseclarify.*` domain. On a `pleaseclarify.*` host the page is the home page, and canonical and social URLs point to `https://pleaseclarify.com`. Elsewhere they point to `https://grillthem.app/clarify` and its social card. On `pleaseclarify.com` and `www.pleaseclarify.com`, `/clarify` redirects to `https://pleaseclarify.com/`. Set `CLARIFY_REDIRECT_ORIGIN=https://pleaseclarify.com` to redirect `grillthem.app/clarify` there permanently. It is off by default. Any other value leaves it off. Answer links and email links still use `https://grillthem.app` on both hosts. After `npm run build`, `npm run test:hosts` checks both hosts on a local production server, over plain HTTP and behind forwarded HTTPS. `npm run test:hosts:redirect` runs the same checks with the redirect switch on. The Please Clarify page does not name Grill Them, except in one small footer link.

## Start a clarification

Open **Get started** at `/clarify/start`. Describe what you do. If you use it for work, you can also enter a company name or website. The optional `?company=Example` parameter fills in that field. Use public company names only in URLs.

The app uses the role and the answers to suggest questions. For companies listed in `CLARIFY_START_SITES`, the server also checks the title and description of the public homepage. It only fetches configured domains. The interview uses written branches and works without an AI key.

You can edit and preview the questions before you create a link. **Share my answers** lets you share your setup summary separately. Creating a link saves the sender name, questions and choices. It sends no message. Give the answer link to one person. Keep the private reply link for yourself. Anyone with that second link can read the reply.

## 10-second demo

1. Open https://grillthem.app
2. Tap **Try it now (5 sec)**. A demo question from "Rob's AI" opens (a Christmas BBQ plan).
3. Pick an answer, adjust it if you like, and tap **Send answer**.

The "answered so far" counter on the landing page updates live (`GET /api/status?count=1`, polled every 5 seconds). It counts every answer since launch.

Sign in with Google to open the Clarification Hub at https://grillthem.app/app. There you can build a grill of 1 to 5 questions, answer the grills that other people sent to you, and see a banner when someone answers.

## What v2 ships

| Piece | Status |
| --- | --- |
| Multi-question grills: 1 to 5 stepped cards on the answer page. Each card has clickable options and an "Other" choice. | Live |
| Six harness adapters in `lib/core/adapters` (MIT, no dependencies): MCP Elicitation, Claude Code, Codex, Grok Bot, Slack Block Kit, Web | Live |
| Clarification Hub `/app`: Outbox, Inbox (you answer in the app), Buddies with thread history, Connect | Live |
| Alerts when someone answers: Supabase Realtime in the app, and email | Live |
| Per-user `gt_live_...` API keys for the MCP server and the API | Live |
| AI Pre-Grill drafting: AI writes the first draft of your questions | Live |
| Public answer page `/a/<id>?t=<token>`: no sign-in. The page is neutral until a valid reply names the brand of the clarification. Then it shows the page of that product, on either domain. | Live |
| MCP server: `ask_for_clarification`, `get_clarification` | Live |
| Webhook contacts: an account with a key sends a clarification to the webhook of its own contact (for example, a webhook that wakes a Grok bot) | Live |
| Please Clarify landing page `/clarify` and the brand funnel comparison `/clarify/stats` | Live |
| Please Clarify answer page in its own light look, and the sample at `/clarify/sample`. The sample stays in the browser and creates no Clarification. Sample wording lives in `lib/clarify/samples.json`. | Live |
| Slack in-channel app, Linear auto-handoff, custom domains | Coming next |

## Architecture

```
Agent ──MCP──▶ /api/mcp ─┐
Browser ─────▶ /api/grill ├─▶ Supabase Edge Functions ─▶ Postgres (public.grills, RLS locked)
Recipient ───▶ /api/answer│                         └─▶ contact webhook ─▶ recipient's bot
Anyone ──────▶ /api/status┘
```

- **Frontend:** Next.js 16 + Tailwind 4 on Vercel. `next.config.ts` rewrites `/api/{grill,answer,status,mcp}` to the Edge Functions. For the link preview of a Please Clarify answer link, the server of the web app also asks the `preview` function for a first name.
- **Supabase Auth:** Google OAuth for askers. The redirect uses the page origin, and the canonical domain is `https://grillthem.app`.
- **Postgres + locked RLS:** `public.grills` has RLS on, and the anonymous role has no grant on it. A signed-in account reads selected columns of the rows where it is the asker or the recipient, through column grants and a policy. All writes go through the Edge Functions with the service role.
- **5 Edge Functions:** `grill` (create), `answer` (submit), `status` (recipient, asker and public-count views), `mcp` (Streamable HTTP MCP endpoint), and `preview` (the first name that a Please Clarify link preview can show).
- **Webhook routing:** clients cannot send an arbitrary `webhook_url`. A caller with a key reaches the webhook of its own contact when the `recipient` label matches that contact. A caller with no credential reaches no webhook, and the result has `webhook_source: "none"`. The `WEBHOOK_<SLUG>` function secrets are a legacy route that only an operator account reaches.

## Security model

- **Answer tokens** are random, single-use, and stored hashed. They arrive only in the answer link (`?t=`) and are sent as `Authorization: Bearer` on `POST /api/answer`.
- **Read tokens** are separate from answer tokens. A recipient's link cannot read the answer. Only the asker (read token or Supabase JWT) can.
- **A create call cannot name a webhook address.** A destination is the saved webhook of a contact, or a legacy function secret that only an operator account reaches. A contact webhook must be a public https address, and the connection is pinned to the address that passed the check.
- **The `grill` function limits creation by the hour.** This item describes the code in this repository, with its default numbers. A caller with no credential gets 30 clarifications in one hour. The count is by address for a caller that comes through the web app. Callers that go straight to the functions address share one count. An account gets 120. The function marks a create for mail when the create can send mail, and an account gets 20 of those. A marked create counts also when no mail goes out. The database counts and reserves each create in one transaction, so creates at the same moment cannot pass a number together. A refused create returns 429 with the time to retry. Answer and status requests do not use the create limit. Public name lookups have a separate limit. For a caller with no credential, the database stores a keyed hash of the address and never the address. A job that runs every ten minutes deletes the rows that are older than one hour. A late or failed job leaves the rows for longer. The same address gives the same hash while the key stays the same. The job does not delete rows from a backup. See `supabase/README.md` for the secrets, the migration that the limits need, and the owner checks.
- **The answer page leaks nothing:** `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`, and link preview metadata that never includes the question, the note of the asker, a client, an answer, an email address or a last name. All routes send `X-Content-Type-Options: nosniff`.
- **A link preview shows a first name only with permission.** The permission is off by default, and the asker gives it for one Please Clarify clarification with `public_first_name: true`. The preview comes from the id in the link and never from the token. So it is the same with a valid token, a wrong token and no token, and a read of the preview uses up nothing. A link that has no name to show and a link that does not exist get the same anonymous preview. See [The first name on a link preview](#the-first-name-on-a-link-preview).
- **An answer link that cannot be opened shows one screen.** A missing token, a wrong token and a missing record get the same words, the tab title "Answer link" and no icon. A link that is already answered shows no answer and does not name the person who answered.
- **The page footer tells recipients:** "This is one quick question. It never asks for passwords, codes, or payment."
- **Dashboard links** are kept in `localStorage` per user (`grill-them:links:<user id>`), so a shared browser does not show one account's links to another.

## MCP setup

Claude Code:

```bash
claude mcp add --transport http grill-them https://grillthem.app/api/mcp
```

Any MCP client (JSON config):

```json
{
  "mcpServers": {
    "grill-them": { "type": "http", "url": "https://grillthem.app/api/mcp" }
  }
}
```

Tools: `ask_for_clarification` (returns an answer link and a read token) and `get_clarification` (polls for the answer).

## API

| Call | Returns |
| --- | --- |
| `POST /api/grill` `{ asker, question, recipient?, context?, options?, source?, brand_variant?, public_first_name? }` | `{ request_id, answer_token, read_token, answer_url, answer_page_url, status_url, expires_at, preview_first_name, webhook_source, webhook_status? }` |
| `POST /api/grill` `{ source: "try_it", asker: "Rob's AI", question: "demo" }` | A fixed-copy demo grill and its `answer_page_url` |
| `GET /api/status?count=1` | `{ answered_count }` |
| `GET /api/status?id=<id>&t=<answer_token>` | Recipient view: question, context and options while pending. `brand_variant` in every state. Never the answer. |
| `GET /api/status?id=<id>&r=<read_token>` | Asker view: `{ status, answer, answered_by, answered_at }` |
| `POST /api/answer` (Bearer answer token) `{ request_id, answer, answered_by }` | `{ ok: true }` |

`answer_page_url` is the answer link. On the hosted service, the link of a Please Clarify clarification (`brand_variant: "please-clarify"`) is on `https://pleaseclarify.com`. Every other answer link, and every API address, is on `https://grillthem.app`. A deployment with its own `BASE_URL` keeps every link on that address. A link opens the same page on either domain, so older links keep working. On `pleaseclarify.com` the link preview is the Please Clarify one: "A question for you." When the asker allowed it, the preview is "<First name> has a question for you."

### The first name on a link preview

A link preview is public. Anyone with the request ID can read the public preview endpoint directly. Each chat app or mail app that shows the link reads it, and so does each person who gets the link. For that reason the preview of a Please Clarify answer link is anonymous by default.

To show the first name of the asker, send `public_first_name: true` in the create call. The value must be `true` or `false`. Any other value gets status 400 with `invalid_public_first_name`. The service stores a first name only when all of these are true:

- `public_first_name` is `true`.
- The caller is an account: a signed-in session or an API key.
- `brand_variant` is `please-clarify`.
- The signed-in account owner has confirmed the exact first name at `/settings/preview-name`. Clearing or replacing it affects future questions only. Existing links and cached previews keep their original text.

In every other case the create call still succeeds, and the preview stays anonymous. The reply always has `preview_first_name`. It holds the first name that the preview shows, or `null`.

What you can expect from the service:

- The preview shows the first name and the fixed sentence. It never shows a last name, an email address, the question, the note of the asker or an answer.
- The name stays on the preview for the life of the clarification: waiting, answered and expired. No call removes it later. Ask the person before you set the permission.
- The web app gets the name from the `preview` function with the id of the clarification. It sends no token. For an id with no name to show, and for an id that does not exist, the function gives the same reply.
- A Grill Them link and its preview do not change.
- The MCP tool `ask_for_clarification` takes the same two fields, `brand_variant` and `public_first_name`, and its result has `preview_first_name`.
- The Clarification Hub has no control for the permission yet.

The open-source [Claude](skills/grill-them-claude/SKILL.md), [Codex](skills/grill-them-codex/SKILL.md) and [Grok](skills/grill-them-grok/SKILL.md) skills describe the same per-question consent.

## Scope notes

- Grills expire after 24 hours. The dashboard shows a pending grill past `expires_at` as **Expired**.
- Answer delivery back to an agent uses polling (`get_clarification`) or the recipient's webhook. There is no push to the asker's agent yet.

## Develop

```bash
npm install
npm run dev
```

Backend source and migrations are in `supabase/`. `supabase/README.md` holds the secrets, the deploy order and the owner checks.

[`docs/secrets.md`](docs/secrets.md) lists the environment variables and gives an optional Doppler layout for them.
