import { isPreviewFirstName } from "@/lib/clarify/preview-name";
import { functionsUrl } from "./functions-url";

// Reads the first name that the link preview of a Please Clarify answer link may show. The server asks
// the `preview` Edge Function, which answers with one first name or with nothing.
//
// What goes out is the id of the link and nothing else. The answer token never comes here: the callers
// pass the id from the path and do not read the query. A read does not use up a token and does not
// change the Clarification.
//
// Every other outcome is the anonymous preview: an id that is not a UUID (no request goes out), a reply
// that is not 200, a slow reply, a body of another shape and a name of another shape. An id with no
// Clarification and an id whose asker gave no permission get the same reply from the function, so the
// preview does not show which ids exist.

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
// A chat app waits a few seconds for a page. A slow read must not cost the whole preview.
const TIMEOUT_MS = 2500;

export async function fetchPreviewFirstName(id: string, fetcher: typeof fetch = fetch, base = functionsUrl()): Promise<string | null> {
  if (!UUID.test(id)) return null;
  try {
    const res = await fetcher(`${base}/preview?id=${id}`, {
      headers: { accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status !== 200) return null;
    const body: unknown = await res.json();
    const name = body && typeof body === "object" ? (body as { first_name?: unknown }).first_name : null;
    return isPreviewFirstName(name) ? name : null;
  } catch {
    return null;
  }
}

// The page and image routes can run in different processes. Within one process,
// reuse the same lookup for a short window, including while it is in flight.
const recent = new Map<string, Promise<string | null>>();
let started = 0;

export function readPreviewFirstName(id: string): Promise<string | null> {
  if (!UUID.test(id)) return Promise.resolve(null);
  if (Date.now() - started >= 10_000) {
    recent.clear();
    started = Date.now();
  }
  const key = id.toLowerCase();
  const existing = recent.get(key);
  if (existing) return existing;
  if (recent.size >= 128) return Promise.resolve(null);
  const pending = fetchPreviewFirstName(key);
  recent.set(key, pending);
  return pending;
}
