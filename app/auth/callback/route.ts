import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

const safe = (next: string | null) => (next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/account");

// Where Supabase sends people back after Google sign-in, email confirmation,
// magic links and password resets.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const next = safe(url.searchParams.get("next"));
  const sb = await supabaseServer();
  if (!sb) return NextResponse.redirect(new URL("/login", url.origin));

  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const { error } = code
    ? await sb.auth.exchangeCodeForSession(code)
    : tokenHash && type
      ? await sb.auth.verifyOtp({ token_hash: tokenHash, type })
      : { error: new Error(url.searchParams.get("error_description") ?? "That link is missing its sign-in code.") };

  if (error) {
    const back = new URL("/login", url.origin);
    back.searchParams.set("error", error.message);
    back.searchParams.set("next", next);
    return NextResponse.redirect(back);
  }
  return NextResponse.redirect(new URL(type === "recovery" ? "/account?password=1" : next, url.origin));
}
