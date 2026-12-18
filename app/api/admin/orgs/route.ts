import { currentUser, supabaseAdmin } from "@/lib/supabase/server";

// GET /api/admin/orgs: paying teams that haven't been verified yet, with what
// their organizers told us (site admins only).
export async function GET() {
  const { sb, user } = await currentUser();
  if (!sb || !user) return Response.json({ error: "Sign in" }, { status: 401 });
  const { data: admin } = await sb.rpc("is_admin");
  if (!admin) return Response.json({ error: "Admins only" }, { status: 403 });
  const svc = supabaseAdmin();
  if (!svc) return Response.json({ orgs: [] });
  const { data } = await svc
    .from("orgs")
    .select("id, name, plan, created_at, verification_note, created_by")
    .eq("verified", false)
    .in("subscription_status", ["active", "past_due"])
    .order("created_at");
  const ids = [...new Set((data ?? []).map((o) => o.created_by).filter(Boolean))];
  const { data: people } = ids.length ? await svc.from("profiles").select("id, email").in("id", ids) : { data: [] };
  const email = new Map((people ?? []).map((p) => [p.id, p.email]));
  return Response.json({ orgs: (data ?? []).map(({ created_by, ...o }) => ({ ...o, created_by_email: email.get(created_by) ?? null })) });
}
