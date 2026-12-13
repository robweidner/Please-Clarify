# Grill Them

**Stop being the copy-paste bottleneck between two AIs.**

Grill Them is open-core asynchronous agentic clarification. Your AI asks with your context. Planned: their AI drafts with theirs, and each of you approves in one tap. The answer returns to the agent that was waiting, and both inboxes update.

This repository holds two products.

| Product | URL | Audience |
| --- | --- | --- |
| **Grill Them** | https://grillthem.app | Developers. This is the open-source core: the MIT protocol, the MCP server, six harness adapters, webhooks, and a planned multiplayer version of `/grill-me`. |
| **Please Clarify** | https://grillthem.app/clarify | Professionals and families. This is the hosted version. The web link is live. iMessage (through Photon), WhatsApp, email, and phone contacts are planned. |

The same page also serves Please Clarify at `/?brand=clarify` and on a `pleaseclarify.*` domain. On a `pleaseclarify.*` host the page is the home page, and canonical and social URLs point to `https://pleaseclarify.com`. Elsewhere they point to `https://grillthem.app/clarify` and its social card. On `pleaseclarify.com` and `www.pleaseclarify.com`, `/clarify` redirects to `https://pleaseclarify.com/`. Set `CLARIFY_REDIRECT_ORIGIN=https://pleaseclarify.com` to redirect `grillthem.app/clarify` there permanently. It is off by default. Any other value leaves it off. Answer links and email links still use `https://grillthem.app` on both hosts. After `npm run build`, `npm run test:hosts` checks both hosts on a local production server, over plain HTTP and behind forwarded HTTPS. `npm run test:hosts:redirect` runs the same checks with the redirect switch on. The Please Clarify page does not name Grill Them, except in one small footer link.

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

- **Frontend:** Next.js 16 + Tailwind 4 on Vercel. `next.config.ts` rewrites `/api/{grill,answer,status,mcp}` to the Edge Functions.
- **Supabase Auth:** Google OAuth for askers. The redirect uses the page origin, and the canonical domain is `https://grillthem.app`.
- **Postgres + locked RLS:** `public.grills` has RLS on, and the anonymous role has no grant on it. A signed-in account reads selected columns of the rows where it is the asker or the recipient, through column grants and a policy. All writes go through the Edge Functions with the service role.
- **4 Edge Functions:** `grill` (create), `answer` (submit), `status` (recipient, asker and public-count views), and `mcp` (Streamable HTTP MCP endpoint).
- **Webhook routing:** clients cannot send an arbitrary `webhook_url`. A caller with a key reaches the webhook of its own contact when the `recipient` label matches that contact. A caller with no credential reaches no webhook, and the result has `webhook_source: "none"`. The `WEBHOOK_<SLUG>` function secrets are a legacy route that only an operator account reaches.

## Security model

- **Answer tokens** are random, single-use, and stored hashed. They arrive only in the answer link (`?t=`) and are sent as `Authorization: Bearer` on `POST /api/answer`.
- **Read tokens** are separate from answer tokens. A recipient's link cannot read the answer. Only the asker (read token or Supabase JWT) can.
- **A create call cannot name a webhook address.** A destination is the saved webhook of a contact, or a legacy function secret that only an operator account reaches. A contact webhook must be a public https address, and the connection is pinned to the address that passed the check.
- **The `grill` function limits creation by the hour.** This item describes the code in this repository, with its default numbers. A caller with no credential gets 30 clarifications in one hour. The count is by address for a caller that comes through the web app. Callers that go straight to the functions address share one count. An account gets 120. The function marks a create for mail when the create can send mail, and an account gets 20 of those. A marked create counts also when no mail goes out. The database counts and reserves each create in one transaction, so creates at the same moment cannot pass a number together. A refused create returns 429 with the time to retry. Reading and answering have no limit. For a caller with no credential, the database stores a keyed hash of the address and never the address. A job that runs every ten minutes deletes the rows that are older than one hour. A late or failed job leaves the rows for longer. The same address gives the same hash while the key stays the same. The job does not delete rows from a backup. See `supabase/README.md` for the secrets, the migration that the limits need, and the owner checks.
- **The answer page leaks nothing:** `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`, and link preview metadata that never includes the question, the asker, a client or an answer. The preview reads no record, so it is the same with and without a valid token. All routes send `X-Content-Type-Options: nosniff`.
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
| `POST /api/grill` `{ asker, question, recipient?, context?, options?, source? }` | `{ request_id, answer_token, read_token, answer_url, answer_page_url, status_url, expires_at, webhook_source, webhook_status? }` |
| `POST /api/grill` `{ source: "try_it", asker: "Rob's AI", question: "demo" }` | A fixed-copy demo grill and its `answer_page_url` |
| `GET /api/status?count=1` | `{ answered_count }` |
| `GET /api/status?id=<id>&t=<answer_token>` | Recipient view: question, context and options while pending. `brand_variant` in every state. Never the answer. |
| `GET /api/status?id=<id>&r=<read_token>` | Asker view: `{ status, answer, answered_by, answered_at }` |
| `POST /api/answer` (Bearer answer token) `{ request_id, answer, answered_by }` | `{ ok: true }` |

`answer_page_url` is the answer link. On the hosted service, the link of a Please Clarify clarification (`brand_variant: "please-clarify"`) is on `https://pleaseclarify.com`. Every other answer link, and every API address, is on `https://grillthem.app`. A deployment with its own `BASE_URL` keeps every link on that address. A link opens the same page on either domain, so older links keep working. On `pleaseclarify.com` the link preview is the Please Clarify one: "A question for you." It names no person, because the code holds no permission to show a first name in public.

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
