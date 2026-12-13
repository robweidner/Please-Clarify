import { isPreviewFirstName } from "../_shared/preview-name.ts";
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

Deno.serve(async (req) => {
  if (req.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!UUID.test(id)) return json({ first_name: null });
  const sbUrl = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  let rows: unknown;
  try {
    const result = await fetch(
      `${sbUrl}/rest/v1/grills?id=eq.${id}&brand_variant=eq.please-clarify&select=preview_first_name`,
      { headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(3000) },
    );
    // A failed read says nothing about the id. The web app then shows the anonymous preview.
    if (!result.ok) return json({ error: "db_error" }, 503);
    rows = await result.json();
  } catch {
    return json({ error: "db_error" }, 503);
  }
  const name = Array.isArray(rows) ? (rows[0] as { preview_first_name?: unknown } | undefined)?.preview_first_name : null;
  return json({ first_name: isPreviewFirstName(name) ? name : null });
});
