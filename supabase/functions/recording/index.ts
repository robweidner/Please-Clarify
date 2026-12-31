import { background, identify } from "../_shared/backend.ts";
import {
  BUCKET,
  type Clip,
  clipsOf,
  extension,
  MAX_BYTES,
  MAX_CLIPS,
  MAX_SECONDS,
  plainType,
  signUpload,
  sweep,
} from "../_shared/recordings.ts";
import { serviceKey } from "../_shared/service-key.ts";
// POST /api/recording : Authorization: Bearer <answer_token>, body {request_id, mime, bytes}
// Returns {path, upload_url, max_seconds, max_bytes}. The answer page PUTs one clip to upload_url, then names
// `path` in the recordings of its answer. Only a pending clarification takes clips.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const sha256hex = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))]
    .map((x) => x.toString(16).padStart(2, "0")).join("");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const m = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(\S+)$/i);
  if (!m) return json({ error: "missing_token" }, 401);
  let b: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 2000) return json({ error: "body_too_large" }, 413);
    b = JSON.parse(raw);
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  if (!b || typeof b !== "object" || Array.isArray(b)) return json({ error: "invalid_json" }, 400);
  const id = b.request_id;
  if (typeof id !== "string" || !UUID.test(id)) return json({ error: "invalid_request_id" }, 400);
  const mime = plainType(b.mime);
  if (!mime) return json({ error: "unsupported_type" }, 415);
  const bytes = Number(b.bytes);
  if (!Number.isInteger(bytes) || bytes < 1) return json({ error: "invalid_bytes" }, 400);
  if (bytes > MAX_BYTES) return json({ error: "too_large", max_bytes: MAX_BYTES }, 413);

  const sbUrl = Deno.env.get("SUPABASE_URL")!;
  const key = serviceKey();
  const H = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  let scope = "token_hash=eq." + await sha256hex(m[1]);
  if (m[1].split(".").length === 3) {
    const { id: user, apiKey } = await identify(req);
    if (!user || apiKey) return json({ error: "invalid_token" }, 401);
    scope = "recipient_user_id=eq." + user;
  }
  const res = await fetch(`${sbUrl}/rest/v1/grills?id=eq.${id}&${scope}&select=status,expires_at,recordings`, {
    headers: H,
  });
  if (!res.ok) return json({ error: "db_error" }, 500);
  const [row] = await res.json();
  if (!row) return json({ error: "invalid_token" }, 401);
  if (row.status === "answered") return json({ error: "already_answered" }, 409);
  if (row.status !== "pending" || new Date(row.expires_at) < new Date()) return json({ error: "expired" }, 410);
  const clips = clipsOf(row.recordings);
  if (clips.length >= MAX_CLIPS) return json({ error: "too_many_recordings", max: MAX_CLIPS }, 429);

  const path = `${id}/${crypto.randomUUID()}.${extension(mime)}`;
  const upload_url = await signUpload(path);
  if (!upload_url) return json({ error: "storage_error" }, 502);
  const clip: Clip = { path, mime, bytes, issued_at: new Date().toISOString(), sent: false };
  // Listed before the upload, so a clip that is never sent is still found and deleted. One statement in the
  // database, so two uploads at once (a walkthrough and a question) both stay listed.
  const add = await fetch(`${sbUrl}/rest/v1/rpc/append_recording`, {
    method: "POST",
    headers: H,
    body: JSON.stringify({ grill_id: id, clip, max_clips: MAX_CLIPS }),
  });
  if (!add.ok) return json({ error: "db_error" }, 500);
  if ((await add.json()) !== true) return json({ error: "too_many_recordings", max: MAX_CLIPS }, 429);
  background(sweep());
  return json({ path, upload_url, bucket: BUCKET, max_seconds: MAX_SECONDS, max_bytes: MAX_BYTES });
});
