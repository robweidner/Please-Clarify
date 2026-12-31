// The server key for this project's own REST, Auth and Storage calls.
// Supabase gives a function the new secret keys as a JSON object, by key name, in SUPABASE_SECRET_KEYS.
// SUPABASE_SERVICE_ROLE_KEY is the old key. It stops working when the project turns the old keys off.
export function serviceKey(): string {
  try {
    const keys = Object.entries(JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}") ?? {})
      .filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[1] !== "");
    const found = keys.find(([name]) => name === "default") ?? keys[0];
    if (found) return found[1];
  } catch {
    // Not JSON: use the old key.
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
}
