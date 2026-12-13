"use client";
import { useEffect, useState } from "react";
import { rememberReplyReturn } from "@/lib/clarify/reply-return";
import { SITE, supabaseBrowser } from "@/lib/supabase";

// "light" is for the Please Clarify paper canvas: one quiet outlined pill in both sizes.
export default function SignInButton({ variant = "nav", label = "Sign in with Google", theme = "dark" }: { variant?: "nav" | "hero"; label?: string; theme?: "dark" | "light" }) {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => {
    supabaseBrowser().auth.getSession().then(({ data }) => setSignedIn(!!data.session));
  }, []);

  const base = theme === "light"
    ? `rounded-full border border-hairline bg-card font-medium text-ink transition hover:border-sage/50 hover:bg-oat ${variant === "hero" ? "px-6 py-3 text-base" : "px-4 py-2 text-sm"}`
    : variant === "hero"
      ? "rounded-full border border-white/15 px-6 py-3 text-base font-medium text-white/85 transition hover:border-white/30 hover:bg-white/5"
      : "rounded-full bg-fire px-4 py-2 text-sm font-semibold text-white shadow-[0_0_24px_rgba(255,106,26,0.35)] transition hover:brightness-110";

  if (signedIn) return <a href="/app" className={base}>Open app</a>;

  return (
    <button type="button" onClick={() => void signInWithGoogle()} className={base}>
      {label}
    </button>
  );
}


// All starts on this origin replace any previous tab-local return intent.
export async function signInWithGoogle(replyId: string | null = null) {
  const origin = window.location.origin;
  if (SITE(origin) !== origin) return;
  try { rememberReplyReturn(window.sessionStorage, replyId); } catch { /* Storage may be blocked. */ }
  try {
    const { error } = await supabaseBrowser().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${origin}/auth/callback` },
    });
    if (!error) return;
  } catch { /* Clear the intent when sign-in could not start. */ }
  try { rememberReplyReturn(window.sessionStorage, null); } catch { /* Storage may be blocked. */ }
}
