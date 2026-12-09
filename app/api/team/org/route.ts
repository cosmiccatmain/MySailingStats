import { customerFor } from "@/lib/billing";
import { clubKey } from "@/lib/clubs";
import { checkPromo } from "@/lib/promo-server";
import { priceFor, siteUrl, stripe } from "@/lib/stripe";
import { currentUser, supabaseAdmin } from "@/lib/supabase/server";

type Body = { name?: string; clubspotClubId?: string; plan?: "team" | "teamplus"; orgId?: string; role?: string; note?: string; promo?: string };

// POST /api/team/org {name, clubspotClubId, plan}: start a team for a club.
// With Stripe, returns a checkout link; in demo billing the team is active at once.
export async function POST(req: Request) {
  const svc = supabaseAdmin();
  const { user } = await currentUser();
  if (!svc) return Response.json({ error: "Teams switch on once accounts are connected." }, { status: 503 });
  if (!user) return Response.json({ error: "Sign in to set up a team." }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as Body;
  const name = (b.name ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  const key = clubKey(name);
  const plan = b.plan === "team" ? "team" : "teamplus";
  if (name.length < 2 || !/^[a-z0-9 ]{2,120}$/.test(key)) return Response.json({ error: "Choose your club." }, { status: 400 });
  const clubspot = /^[A-Za-z0-9]{1,20}$/.test(b.clubspotClubId ?? "") ? b.clubspotClubId! : null;

  const { data: live } = await svc.from("orgs").select("id, name").eq("club_key", key).in("subscription_status", ["active", "past_due"]).maybeSingle();
  if (live) return Response.json({ error: `${live.name} already has a team subscription. Ask its admins to invite you, or verify your profile with that team.` }, { status: 409 });

  // A promo code makes the team free: no checkout.
  let promo: string | null = null;
  if (b.promo) {
    const check = await checkPromo(svc, user.id, req, b.promo);
    if ("error" in check) return Response.json({ error: check.error }, { status: check.status });
    promo = check.code;
  }
  const s = promo ? null : stripe();
  const price = s ? await priceFor(plan).catch(() => null) : null;
  if (s && !price) return Response.json({ error: "This plan isn't available to buy online yet. Try again in a minute." }, { status: 503 });
  const { data: org, error } = await svc
    .from("orgs")
    .insert({
      name,
      club_key: key,
      clubspot_club_id: clubspot,
      plan,
      subscription_status: s ? "incomplete" : "active",
      created_by: user.id,
      ...(promo ? { promo_code: promo } : {}),
    })
    .select("id")
    .single();
  if (error || !org) return Response.json({ error: error?.message ?? "Couldn't create the team." }, { status: 500 });
  await svc.from("org_members").insert({ org_id: org.id, user_id: user.id, email: user.email, role: "admin", status: "active" });

  if (!s) {
    // Free with a promo code (no end date), or demo billing: the plan is on immediately.
    await svc
      .from("profiles")
      .update(promo ? { plan, plan_renews_at: null, promo_code: promo } : { plan, plan_renews_at: new Date(Date.now() + 30 * 864e5).toISOString() })
      .eq("id", user.id);
    return Response.json({ orgId: org.id, checkoutUrl: null });
  }
  const base = siteUrl(req);
  const session = await s.checkout.sessions.create({
    mode: "subscription",
    customer: await customerFor(svc, user),
    line_items: [{ price: price!, quantity: 1 }],
    client_reference_id: user.id,
    metadata: { user_id: user.id, plan, org_id: org.id },
    subscription_data: { metadata: { user_id: user.id, plan, org_id: org.id } },
    allow_promotion_codes: true,
    success_url: `${base}/team/setup?org=${org.id}&step=verify`,
    cancel_url: `${base}/team/setup?org=${org.id}&step=subscribe`,
  });
  return Response.json({ orgId: org.id, checkoutUrl: session.url });
}

// PATCH /api/team/org {orgId, role, note}: how the organizer represents the club,
// sent to site admins to verify the team.
export async function PATCH(req: Request) {
  const svc = supabaseAdmin();
  const { sb, user } = await currentUser();
  if (!svc || !sb || !user) return Response.json({ error: "Sign in" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as Body;
  const { data: isAdmin } = await sb.rpc("is_org_admin", { org: b.orgId });
  if (!isAdmin) return Response.json({ error: "Only team admins can do that." }, { status: 403 });
  const note = `${(b.role ?? "").trim().slice(0, 120)} — ${(b.note ?? "").trim().slice(0, 860)}`;
  const { data: org } = await svc.from("orgs").update({ verification_note: note }).eq("id", b.orgId!).select("name").single();
  const { data: admins } = await svc.from("profiles").select("id").eq("is_admin", true);
  if (admins?.length && org)
    await svc.from("notifications").insert(admins.map((a) => ({ user_id: a.id, kind: "org_verify_request", title: `Verify ${org.name}`, body: note, link: "/admin/claims" })));
  return new Response(null, { status: 204 });
}
