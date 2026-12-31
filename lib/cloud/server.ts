import { createClient } from "@supabase/supabase-js";
import { record } from "../core/schema";
type Client = ReturnType<typeof admin>;
function admin() {
  // SUPABASE_SERVICE_ROLE_KEY is the old key. It stops working when the project turns the old keys off.
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  return createClient(process.env.SUPABASE_URL!, key!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
export const response = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
export function route(
  run: (req: Request, db: Client, user: string) => Promise<Response>,
  optional = false,
) {
  return async (req: Request) => {
    try {
      const db = admin();
      const header = req.headers.get("authorization");
      let user = "";
      if (header || !optional) {
        const token = header?.match(/^Bearer (\S+)$/i)?.[1];
        if (!token) return response({ error: "unauthorized" }, 401);
        const { data, error } = await db.auth.getUser(token);
        if (error || !data.user) return response({ error: "unauthorized" }, 401);
        user = data.user.id;
      }
      return await run(req, db, user);
    } catch (e) {
      if (e instanceof Error && (e.message.startsWith("invalid_") || e instanceof SyntaxError)) {
        return response({ error: "invalid_input" }, 400);
      }
      return response({ error: "service_unavailable" }, 503);
    }
  };
}
export async function body(req: Request) {
  return record(await req.json());
}
export function idParam(req: Request) {
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) throw Error("invalid_id");
  return id;
}
export function email(v: unknown) {
  if (v == null || v === "") return null;
  if (typeof v !== "string" || v.length > 254 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(v)) {
    throw Error("invalid_email");
  }
  return v.toLowerCase();
}
