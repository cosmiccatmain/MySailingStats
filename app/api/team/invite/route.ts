import { siteUrl } from "@/lib/stripe";
import { currentUser, supabaseAdmin } from "@/lib/supabase/server";

type Invite = { email?: string; name?: string };
type Body = { orgId?: string; role?: "sailor" | "parent" | "coach" | "admin"; invites?: Invite[]; names?: string[] };
const LIMIT: Record<string, number> = { team: 40, teamplus: 1000, club: 5000 };

// POST /api/team/invite: add members. People with an account get an invitation in
// their inbox; new people get an email invitation; names alone go on the roster.
export async function POST(req: Request) {
  const svc = supabaseAdmin();
  const { sb, user } = await currentUser();
  if (!svc || !sb || !user) return Response.json({ error: "Sign in" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as Body;
  const { data: isAdmin } = await sb.rpc("is_org_admin", { org: b.orgId });
  if (!isAdmin) return Response.json({ error: "Only team admins can invite." }, { status: 403 });
  const { data: org } = await svc.from("orgs").select("id, name, plan, subscription_status").eq("id", b.orgId!).single();
  if (!org || !["active", "past_due"].includes(org.subscription_status)) return Response.json({ error: "Finish subscribing before inviting your team." }, { status: 402 });
  const role = ["sailor", "parent", "coach", "admin"].includes(b.role ?? "") ? b.role! : "sailor";

  const invites = (b.invites ?? [])
    .map((i) => ({ email: (i.email ?? "").trim().toLowerCase(), name: (i.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || null }))
    .filter((i) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(i.email))
    .slice(0, 200);
  const names = [...new Set((b.names ?? []).map((n) => n.replace(/\s+/g, " ").trim()).filter((n) => n.length >= 3 && n.length <= 80))].slice(0, 500);

  const { count } = await svc.from("org_members").select("id", { count: "exact", head: true }).eq("org_id", org.id).neq("status", "declined");
  if ((count ?? 0) + invites.length + names.length > (LIMIT[org.plan] ?? 40))
    return Response.json({ error: `The ${org.plan === "team" ? "Team" : "TeamPlus"} plan includes up to ${LIMIT[org.plan]} members. Upgrade to TeamPlus for more.` }, { status: 402 });

  const results: { email?: string; name?: string; result: string }[] = [];
  for (const i of invites) {
    const { data: existing } = await svc.from("profiles").select("id").ilike("email", i.email).maybeSingle();
    const row = { org_id: org.id, email: i.email, sailor_name: i.name, role, status: "invited", invited_by: user.id, user_id: existing?.id ?? null };
    const { data: m, error } = await svc.from("org_members").insert(row).select("id").single();
    if (error) {
      results.push({ email: i.email, result: error.code === "23505" ? "Already on the team" : error.message });
      continue;
    }
    if (existing) {
      await svc.from("notifications").insert({
        user_id: existing.id,
        kind: "org_invite",
        title: `You're invited to join ${org.name}`,
        body: role === "sailor" ? "Accept to see team rankings and get team results." : `As a ${role}.`,
        link: "/inbox",
        data: { member_id: m.id, org_id: org.id },
      });
      results.push({ email: i.email, result: "Sent to their inbox" });
    } else {
      // Supabase emails a sign-up link; signing up links the invitation (see the migration).
      const { error: e2 } = await svc.auth.admin.inviteUserByEmail(i.email, {
        redirectTo: `${siteUrl(req)}/auth/callback?next=/inbox`,
        data: { display_name: i.name ?? undefined, invited_to: org.name },
      });
      results.push({ email: i.email, result: e2 ? `Couldn't email: ${e2.message}` : "Invitation emailed" });
    }
  }
  if (names.length) {
    const { error } = await svc.from("org_members").insert(names.map((n) => ({ org_id: org.id, sailor_name: n, role: "sailor", status: "active", invited_by: user.id })));
    for (const n of names) results.push({ name: n, result: error ? error.message : "Added to roster" });
  }
  return Response.json({ results });
}
