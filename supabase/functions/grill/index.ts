import {
  isSafeWebhookUrl,
  normalizeQuestionsInput,
  ownsLegacyWebhooks,
  slugifyBuddy,
} from "../_shared/schema.ts";
import { suggestOptionsWithAI } from "../_shared/ai.ts";
import {
  addressBucket,
  background,
  callerAddress,
  callerHash,
  hourlyLimit,
  identify,
  notify,
  reserveCreate,
  rows,
  UUID,
} from "../_shared/backend.ts";
import { postBuddyWebhook } from "../_shared/webhook.ts";
import { answerPageUrl, siteBase } from "../_shared/links.ts";
import { previewFirstName } from "../_shared/preview-name.ts";
// POST /api/grill : create a clarifying question, return a single-use answer token.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-grill-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(
    /=+$/,
    "",
  );
const sha256hex = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))]
    .map((x) => x.toString(16).padStart(2, "0")).join("");

const str = (v: unknown, max: number) => (typeof v === "string" && v.length <= max ? v : null);

// A refused create says why and when to retry.
const tooMany = (reason: string, seconds: number, advice = "") => {
  const minutes = Math.ceil(seconds / 60);
  const detail = `${reason} Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}${advice}.`;
  return new Response(JSON.stringify({ error: "rate_limited", detail, retry_after_seconds: seconds }), {
    status: 429,
    headers: { ...CORS, "Content-Type": "application/json", "Retry-After": String(seconds) },
  });
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) {
    return json({ error: "json_required" }, 415);
  }
  const raw = await req.text();
  if (raw.length > 64000) return json({ error: "body_too_large" }, 413);
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "invalid_json" }, 400);
  }
  const source = body.source ?? "api";
  if (!["api", "mcp", "app", "try_it"].includes(source as string)) {
    return json({ error: "invalid_source" }, 400);
  }
  const demo = source === "try_it";
  if (Object.hasOwn(body, "webhook_url")) {
    return json({
      error: "webhook_url_disabled",
      detail: "Webhooks are routed exclusively via server-side WEBHOOK_<SLUG> secrets.",
    }, 400);
  }
  if (demo) {
    body = {
      asker: "Rob's AI",
      recipient: "Sam",
      context: "pick the right Christmas BBQ gift",
      question: "Charcoal, gas, or pellet for your Christmas grill?",
      options: [
        "Charcoal — smoky flavor",
        "Gas — fast weeknight cooking",
        "Pellet — set it and forget it",
      ],
    };
  }
  const asker = str(body.asker, 200);
  let questions;
  try {
    questions = normalizeQuestionsInput(body);
  } catch {
    return json({ error: "invalid_questions" }, 400);
  }
  const question = questions[0].prompt;
  const recipient = body.recipient == null ? null : str(body.recipient, 200);
  const context = body.context == null ? null : str(body.context, 4000);
  if (
    !asker || !question || (body.recipient != null && recipient === null) ||
    (body.context != null && context === null)
  ) {
    return json({
      error: "invalid_fields",
      detail: "asker and question required; limits: asker 200, question 2000, context 4000",
    }, 400);
  }
  if (!Deno.env.get("CALLER_HASH_SECRET")) {
    return json({
      error: "server_misconfigured",
      detail: "The CALLER_HASH_SECRET function secret is not set. The operator must set it.",
    }, 500);
  }
  const identity = demo ? { id: null, apiKey: false } : await identify(req);
  const asker_user_id = identity.id ?? null;
  // recipient_email sends mail and writes to another account's inbox, so it needs an accountable caller.
  if (
    !asker_user_id &&
    (source === "app" || identity.apiKey || body.buddy_id || body.parent_grill_id ||
      body.recipient_email != null)
  ) {
    return json({ error: "unauthorized" }, 401);
  }
  const brand_variant = body.brand_variant ?? "grill-them";
  if (!["grill-them", "please-clarify"].includes(String(brand_variant))) {
    return json({ error: "invalid_brand_variant" }, 400);
  }
  // The permission to show a first name in the public link preview. Only the value true is a permission.
  if (body.public_first_name != null && typeof body.public_first_name !== "boolean") {
    return json({ error: "invalid_public_first_name", detail: "public_first_name must be true or false." }, 400);
  }
  for (const name of ["buddy_id", "parent_grill_id"]) {
    if (body[name] != null && !UUID.test(String(body[name]))) {
      return json({ error: "invalid_" + name }, 400);
    }
  }
  if (
    body.recipient_email != null &&
    (typeof body.recipient_email !== "string" || body.recipient_email.length > 254 ||
      !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(body.recipient_email))
  ) return json({ error: "invalid_email" }, 400);
  if (
    body.parent_grill_id &&
    !(await rows("grills", {
      id: "eq." + body.parent_grill_id,
      asker_user_id: "eq." + asker_user_id,
      select: "id",
    })).length
  ) return json({ error: "parent_not_found" }, 404);
  const buddy = asker_user_id && (body.buddy_id || recipient)
    ? (await rows("grilling_buddies", {
      owner_user_id: "eq." + asker_user_id,
      ...(body.buddy_id ? { id: "eq." + body.buddy_id } : { slug: "eq." + slugifyBuddy(recipient!) }),
      select: "id,slug,linked_user_id,email,channel_type,webhook_url,webhook_secret",
    }))[0]
    : null;
  if (body.buddy_id && !buddy) return json({ error: "buddy_not_found" }, 404);
  const email = buddy?.email || (body.recipient_email as string | undefined)?.toLowerCase();
  const recipient_user_id = buddy?.linked_user_id ||
    (email ? (await rows("profiles", { email: "eq." + email, select: "id" }))[0]?.id : null) || null;
  // Create limits, for each hour. A caller with no credential is counted by address, an account by its id.
  // Creates that send mail have a lower number, and the demo has one number for all callers.
  // One call to the database counts and reserves, before any paid model call, mail or webhook.
  const emailed = Boolean((email || recipient_user_id) && Deno.env.get("RESEND_API_KEY"));
  const limits: { bucket: string; limit: number; refuse: (seconds: number) => Response }[] = [];
  if (asker_user_id) {
    const limit = hourlyLimit("CREATE_LIMIT_ACCOUNT", 120);
    limits.push({
      bucket: "account:" + asker_user_id,
      limit,
      refuse: (wait) => tooMany(`This account reached the limit of ${limit} clarifications in one hour.`, wait),
    });
    if (emailed) {
      const mailLimit = hourlyLimit("CREATE_LIMIT_EMAIL", 20);
      limits.push({
        bucket: "mail:" + asker_user_id,
        limit: mailLimit,
        refuse: (wait) =>
          tooMany(
            `This account reached the limit of ${mailLimit} clarifications sent by email in one hour.`,
            wait,
            ", or share the link yourself",
          ),
      });
    }
  } else {
    const address = await callerAddress(req);
    const limit = hourlyLimit("CREATE_LIMIT_ANONYMOUS", 30);
    limits.push({
      bucket: "address:" + await callerHash(address),
      limit,
      // Callers with no known address share one count, so the reason must not blame one address.
      refuse: (wait) =>
        tooMany(
          addressBucket(address) === "unknown"
            ? `Callers with no API key reached their shared limit of ${limit} clarifications in one hour.`
            : `This address reached the limit of ${limit} clarifications in one hour with no API key.`,
          wait,
          ", or use an API key",
        ),
    });
    if (demo) {
      // The demo page looks for this error name. The retry time is the same pair as in every other refusal.
      limits.push({
        bucket: "demo",
        limit: 60,
        refuse: (wait) =>
          new Response(JSON.stringify({ error: "try_it_rate_limited", retry_after_seconds: wait }), {
            status: 429,
            headers: { ...CORS, "Content-Type": "application/json", "Retry-After": String(wait) },
          }),
      });
    }
  }
  let refused;
  try {
    refused = await reserveCreate(limits);
  } catch {
    return json({ error: "db_error" }, 500);
  }
  if (refused) return limits[refused.index].refuse(refused.seconds);
  let hook: URL | null = null;
  let webhook_source: "none" | "buddy" | "secret" = "none";
  let perKey: string | undefined;
  if (buddy?.channel_type === "webhook" && isSafeWebhookUrl(buddy.webhook_url)) {
    hook = new URL(buddy.webhook_url);
    perKey = buddy.webhook_secret;
    webhook_source = "buddy";
  } else if (
    // WEBHOOK_<SLUG> secrets belong to the operator. Only an operator account reaches them.
    // A caller with no credential never does, so a recipient label alone delivers nothing.
    asker_user_id && (buddy || recipient) &&
    ownsLegacyWebhooks(asker_user_id, Deno.env.get("LEGACY_WEBHOOK_USER_IDS"))
  ) {
    const slug = (buddy?.slug || slugifyBuddy(recipient!)).toUpperCase().replace(/-/g, "_");
    const url = slug && Deno.env.get("WEBHOOK_" + slug);
    if (url && isSafeWebhookUrl(url)) {
      hook = new URL(url);
      perKey = Deno.env.get("WEBHOOK_KEY_" + slug) || Deno.env.get("GRILL_WEBHOOK_KEY");
      webhook_source = "secret";
    }
  }
  // Paid model calls are for signed-in or API-key callers only; anonymous grills keep their own options.
  if (asker_user_id && Deno.env.get("AI_GATEWAY_API_KEY")) {
    await Promise.all(questions.map(async (q) => {
      if (!q.options.length) q.options = await suggestOptionsWithAI(q.prompt, context ?? undefined);
    }));
  }
  // The legacy options column stays an array of strings, as answer pages and bots expect.
  const options = body.questions === undefined && Array.isArray(body.options) &&
      body.options.every((o) => typeof o === "string")
    ? body.options
    : questions[0].options.map((o) => o.label);
  // The first name that the public link preview of this clarification may show. It is off by default.
  // The function stores a name only when all of this is true: the asker allowed it for this clarification
  // (public_first_name is true), the caller is an account, the clarification is a Please Clarify one, and
  // the asker text gives one usable first name. In every other case the preview stays anonymous.
  // An account is required because the preview is public text on the address of the service, and an
  // account is a caller that the operator can hold to its use.
  const preview_first_name = asker_user_id && brand_variant === "please-clarify"
    ? previewFirstName(asker, body.public_first_name === true)
    : null;
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const token_hash = await sha256hex(token);
  const read_token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const read_token_hash = await sha256hex(read_token);
  const sbUrl = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const ins = await fetch(`${sbUrl}/rest/v1/grills`, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify({
      asker,
      recipient,
      question,
      context,
      options,
      token_hash,
      read_token_hash,
      asker_user_id,
      source,
      questions,
      brand_variant,
      parent_grill_id: body.parent_grill_id ?? null,
      buddy_id: buddy?.id ?? null,
      recipient_user_id,
      // Only a create with a name sends the column. A create with none works as before, also on a
      // database that does not have the column yet.
      ...(preview_first_name ? { preview_first_name } : {}),
      ...(demo ? { expires_at: new Date(Date.now() + 7200000).toISOString() } : {}),
    }),
  });
  if (!ins.ok) return json({ error: "db_error" }, 500);
  const row = (await ins.json())[0];

  // The API addresses stay on the web app. The answer link goes to the site of the clarification's brand.
  const baseUrl = Deno.env.get("BASE_URL");
  const base = siteBase(baseUrl);
  const answer_url = `${base}/api/answer`;
  const status_url = `${base}/api/status?id=${row.id}&r=${read_token}`;
  const answer_page_url = answerPageUrl(brand_variant, row.id, token, baseUrl);
  const out: Record<string, unknown> = {
    request_id: row.id,
    answer_token: token,
    read_token,
    answer_url,
    answer_page_url,
    status_url,
    expires_at: row.expires_at,
    webhook_source,
    // What the public link preview shows of the asker: one first name, or null for the anonymous preview.
    preview_first_name,
  };

  if (email || recipient_user_id) {
    background(notify("incoming", recipient_user_id, email, question, answer_page_url));
  }
  if (hook) {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const wk = perKey;
    if (wk) headers.Authorization = `Bearer ${wk}`;
    out.webhook_auth = wk ? "bearer" : "none";
    try {
      const payload = JSON.stringify({
        request_id: row.id,
        asker,
        question,
        context,
        options,
        answer_token: token,
        answer_url,
        answer_page_url,
        questions,
        allow_other: true,
        render_hint: "Present clickable option cards with an Other free-text choice.",
      });
      out.webhook_status = webhook_source === "buddy"
        ? await postBuddyWebhook(hook, headers, payload)
        : (await fetch(hook, {
          method: "POST",
          headers,
          redirect: "error",
          signal: AbortSignal.timeout(8000),
          body: payload,
        })).status;
    } catch {
      out.webhook_status = "failed";
    }
  }
  return json(out, 201);
});
