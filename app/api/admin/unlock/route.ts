import { LOCKOUT_MINUTES, MAX_TRIES_PER_ACCOUNT, MAX_TRIES_PER_IP, passwordMatches } from "@/lib/admin-password";
import { currentUser, supabaseAdmin } from "@/lib/supabase/server";

// POST /api/admin/unlock {password}: the right admin password makes the
// signed-in account a site admin. Wrong tries are counted and locked out.
export async function POST(req: Request) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return Response.json({ error: "The admin password isn't set up yet." }, { status: 503 });
  const { user } = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const admin = supabaseAdmin();
  if (!admin) return Response.json({ error: "Accounts aren't connected yet." }, { status: 503 });

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
  const since = new Date(Date.now() - LOCKOUT_MINUTES * 60e3).toISOString();
  const recent = (col: "user_id" | "ip", v: string) =>
    admin.from("admin_unlock_attempts").select("id", { count: "exact", head: true }).eq(col, v).eq("ok", false).gte("created_at", since);
  const [mine, fromIp] = await Promise.all([recent("user_id", user.id), ip ? recent("ip", ip) : Promise.resolve({ count: 0, error: null })]);
  if (mine.error || fromIp.error) return Response.json({ error: "Admin sign-in isn't ready yet. Try again after the next deploy." }, { status: 503 });
  if ((mine.count ?? 0) >= MAX_TRIES_PER_ACCOUNT || (fromIp.count ?? 0) >= MAX_TRIES_PER_IP) {
    return Response.json({ error: `Too many wrong tries. Wait ${LOCKOUT_MINUTES} minutes and try again.` }, { status: 429 });
  }

  const body = (await req.json().catch(() => null)) as { password?: unknown } | null;
  const ok = typeof body?.password === "string" && body.password.length <= 200 && passwordMatches(body.password, expected);
  await admin.from("admin_unlock_attempts").insert({ user_id: user.id, ip, ok });
  if (!ok) return Response.json({ error: "That's not the admin password." }, { status: 403 });

  const { error } = await admin.from("profiles").update({ is_admin: true }).eq("id", user.id);
  if (error) return Response.json({ error: "Couldn't switch admin on. Try again." }, { status: 500 });
  return Response.json({ ok: true });
}
