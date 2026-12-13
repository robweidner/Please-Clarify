import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isClarifyHost } from "@/lib/cloud/brand";
import { REPLY_RETURN_PARAM } from "@/lib/clarify/reply-return";
import { SUPABASE_URL, SUPABASE_KEY, SITE } from "@/lib/supabase";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const fwd = request.headers.get("x-forwarded-host");
  const site = SITE(process.env.NODE_ENV !== "development" && fwd ? `https://${fwd}` : url.origin);
  if (code) {
    const store = await cookies();
    const supabase = createServerClient(SUPABASE_URL, SUPABASE_KEY, {
      cookies: {
        getAll: () => store.getAll(),
        setAll: (list) => list.forEach(({ name, value, options }) => store.set(name, value, options)),
      },
    });
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const app = new URL("/app", site);
      if (isClarifyHost(app.host)) app.searchParams.set(REPLY_RETURN_PARAM, "1");
      return NextResponse.redirect(app);
    }
  }
  return NextResponse.redirect(`${site}/?auth=failed`);
}
