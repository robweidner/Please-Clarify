import { isPreviewFirstName } from "../_shared/preview-name.ts";
import { serviceKey } from "../_shared/service-key.ts";
// GET /preview?id=<request_id> : the first name that the public link preview of an answer link may show.
//
// The web app asks this for the preview of a Please Clarify answer link. A link preview is public, so
// this function takes no credential and gives one thing: { "first_name": "<name>" } or { "first_name": null }.
//
// - It reads one column, preview_first_name. The grill function fills that column only when the asker
//   allowed their first name for that clarification, and the database accepts one first name there and
//   nothing else. This function never reads the asker text, the question, the context or an answer.
// - It takes no token. A read uses up nothing and changes nothing.
// - An id with no clarification, an id whose asker gave no permission, a Grill Them clarification and
//   text that is not an id all get the same reply: 200 with first_name null. So a caller learns nothing
//   about an id but the first name that its asker made public.
// - It sends no CORS header. A server calls it, and a page in a browser has no use for it.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

// Share a database lookup across the page, Open Graph and Twitter reads on this isolate.
// A fixed window bounds random-ID misses; entries expire together and never exceed the budget.
const lookups = new Map<string, Promise<string | null>>();
let windowStart = 0;
let misses = 0;

async function lookup(id: string): Promise<string | null> {
  const sbUrl = Deno.env.get("SUPABASE_URL")!;
  const key = serviceKey();

  const result = await fetch(
    `${sbUrl}/rest/v1/grills?id=eq.${id}&brand_variant=eq.please-clarify&preview_name_confirmed=eq.true&select=preview_first_name`,
    { headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(3000) },
  );
  // A failed read says nothing about the id. The web app then shows the anonymous preview.
  if (!result.ok) throw Error("db_error");
  const rows = await result.json();
  const name = Array.isArray(rows) ? (rows[0] as { preview_first_name?: unknown } | undefined)?.preview_first_name : null;
  return isPreviewFirstName(name) ? name : null;
}

Deno.serve(async (req) => {
  if (req.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const id = (new URL(req.url).searchParams.get("id") ?? "").toLowerCase();
  if (!UUID.test(id)) return json({ first_name: null });
  if (Date.now() - windowStart >= 10_000) {
    lookups.clear();
    windowStart = Date.now();
    misses = 0;
  }
  let pending = lookups.get(id);
  if (!pending) {
    if (misses >= 64) return json({ error: "busy" }, 429);
    misses++;
    pending = lookup(id);
    lookups.set(id, pending);
  }
  try {
    return json({ first_name: await pending });
  } catch {
    if (lookups.get(id) === pending) lookups.delete(id);
    return json({ error: "db_error" }, 503);
  }
});
