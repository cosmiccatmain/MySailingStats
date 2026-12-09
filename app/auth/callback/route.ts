import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";

const safe = (next: string | null) => (next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/account");

/** Site admins are listed by email in the ADMIN_EMAILS setting (comma-separated) in Vercel. */
async function promoteAdmin(sb: NonNullable<Awaited<ReturnType<typeof supabaseServer>>>) {
  const admins = (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (!admins.length) return;
  const { data } = await sb.auth.getUser();
  const email = data.user?.email?.toLowerCase();
  if (!data.user || !email || !data.user.email_confirmed_at || !admins.includes(email)) return;
  await supabaseAdmin()?.from("profiles").update({ is_admin: true }).eq("id", data.user.id);
}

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

  if (!error) await promoteAdmin(sb).catch(() => {});
  if (error) {
    const back = new URL("/login", url.origin);
    back.searchParams.set("error", error.message);
    back.searchParams.set("next", next);
    return NextResponse.redirect(back);
  }
  return NextResponse.redirect(new URL(type === "recovery" ? "/account?password=1" : next, url.origin));
}
