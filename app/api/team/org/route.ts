import { customerFor } from "@/lib/billing";
import { clubKey } from "@/lib/clubs";
import { checkPromo } from "@/lib/promo-server";
import { couponFor, priceFor, siteUrl, stripe } from "@/lib/stripe";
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

  // Free: a team plan an admin gave this account, or a 100% promo code. A percent-off code is a discount at checkout.
  const { data: me } = await svc.from("profiles").select("plan, granted_by").eq("id", user.id).maybeSingle();
  const granted = !!me?.granted_by && (me.plan === "teamplus" || me.plan === plan);
  let free: string | null = granted ? "admin" : null;
  let coupon: string | null = null;
  let code: string | null = null;
  if (!free && b.promo) {
    const check = await checkPromo(svc, user.id, req, b.promo);
    if ("error" in check) return Response.json({ error: check.error }, { status: check.status });
    if (check.percent >= 100) free = check.code;
    else if (stripe()) {
      coupon = await couponFor(check.percent).catch(() => null);
      if (!coupon) return Response.json({ error: "Couldn't apply the promo code. Try again in a minute." }, { status: 503 });
      code = check.code;
    }
  }
  const s = free ? null : stripe();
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
      ...(free || code ? { promo_code: free ?? code } : {}),
    })
    .select("id")
    .single();
  if (error || !org) return Response.json({ error: error?.message ?? "Couldn't create the team." }, { status: 500 });
  await svc.from("org_members").insert({ org_id: org.id, user_id: user.id, email: user.email, role: "admin", status: "active" });

  if (!s) {
    // Free (no end date), or demo billing: the plan is on immediately. An admin's grant stays as it is.
    if (!granted) {
      await svc
        .from("profiles")
        .update(free ? { plan, plan_renews_at: null, promo_code: free } : { plan, plan_renews_at: new Date(Date.now() + 30 * 864e5).toISOString() })
        .eq("id", user.id);
    }
    return Response.json({ orgId: org.id, checkoutUrl: null });
  }
  const base = siteUrl(req);
  const meta = { user_id: user.id, plan, org_id: org.id, ...(code ? { promo: code } : {}) };
  const session = await s.checkout.sessions.create({
    mode: "subscription",
    customer: await customerFor(svc, user),
    line_items: [{ price: price!, quantity: 1 }],
    client_reference_id: user.id,
    metadata: meta,
    subscription_data: { metadata: meta },
    ...(coupon ? { discounts: [{ coupon }] } : { allow_promotion_codes: true }),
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

// DELETE /api/team/org {orgId}: a team admin (or a site admin) deletes the team.
// A paid subscription is cancelled at once, members and invites go with the
// team, and verification requests sent to it fall back to the site admins.
export async function DELETE(req: Request) {
  const svc = supabaseAdmin();
  const { sb, user } = await currentUser();
  if (!svc || !sb || !user) return Response.json({ error: "Sign in" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as Body;
  if (!b.orgId || !/^[0-9a-f-]{36}$/i.test(b.orgId)) return Response.json({ error: "Choose a team." }, { status: 400 });
  const [{ data: isOrgAdmin }, { data: me }] = await Promise.all([
    sb.rpc("is_org_admin", { org: b.orgId }),
    svc.from("profiles").select("is_admin").eq("id", user.id).maybeSingle(),
  ]);
  if (!isOrgAdmin && !me?.is_admin) return Response.json({ error: "Only team admins can delete a team." }, { status: 403 });
  const { data: org } = await svc.from("orgs").select("id, name, plan, created_by, stripe_subscription_id, subscription_status").eq("id", b.orgId).maybeSingle();
  if (!org) return Response.json({ error: "That team no longer exists." }, { status: 404 });

  // Stop billing first: if Stripe refuses, keep the team so nobody is charged for a team that's gone.
  const s = stripe();
  if (org.stripe_subscription_id && org.subscription_status !== "canceled") {
    if (!s) return Response.json({ error: "Billing isn't reachable right now, so the subscription can't be cancelled. Try again later." }, { status: 503 });
    try {
      await s.subscriptions.cancel(org.stripe_subscription_id);
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code !== "resource_missing") return Response.json({ error: "Couldn't cancel the team's subscription. Try again in a minute." }, { status: 502 });
    }
  }

  const { data: admins } = await svc.from("org_members").select("user_id").eq("org_id", org.id).eq("role", "admin").eq("status", "active");
  const { error } = await svc.from("orgs").delete().eq("id", org.id);
  if (error) return Response.json({ error: error.message }, { status: 500 });

  // A team plan that came from this team (not from Stripe, which the webhook handles,
  // and not one a site admin gave) ends with it, unless they still run another team.
  if (org.created_by && !org.stripe_subscription_id) {
    const [{ data: owner }, { data: other }] = await Promise.all([
      svc.from("profiles").select("plan, granted_by").eq("id", org.created_by).maybeSingle(),
      svc.from("org_members").select("id, orgs!inner(subscription_status)").eq("user_id", org.created_by).eq("role", "admin").eq("status", "active").in("orgs.subscription_status", ["active", "past_due"]).limit(1),
    ]);
    if (owner && !owner.granted_by && owner.plan === org.plan && !other?.length)
      await svc.from("profiles").update({ plan: "free", plan_renews_at: null }).eq("id", org.created_by);
  }
  const others = (admins ?? []).map((a) => a.user_id).filter((id): id is string => !!id && id !== user.id);
  if (others.length)
    await svc.from("notifications").insert(others.map((id) => ({ user_id: id, kind: "org_deleted", title: `${org.name} was deleted`, body: "The team, its members list and its invites were removed.", link: "/team" })));
  return new Response(null, { status: 204 });
}
