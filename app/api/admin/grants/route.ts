import { GRANTABLE } from "@/lib/grants";
import { PLANS, type PlanId } from "@/lib/plans";
import { currentUser, supabaseAdmin } from "@/lib/supabase/server";

// Free subscriptions given by site admins.
//   GET                          → accounts with a free plan from an admin
//   POST   {email, plan}         → give that account the plan, free, no end date
//   DELETE {userId}              → take it back (the account returns to Free)

async function admin() {
  const { user } = await currentUser();
  const svc = supabaseAdmin();
  if (!user || !svc) return null;
  const { data } = await svc.from("profiles").select("is_admin").eq("id", user.id).maybeSingle();
  return data?.is_admin ? { user, svc } : null;
}

export async function GET() {
  const a = await admin();
  if (!a) return Response.json({ error: "Admins only" }, { status: 403 });
  const { data, error } = await a.svc
    .from("profiles")
    .select("id, email, display_name, plan, granted_at")
    .not("granted_by", "is", null)
    .order("granted_at", { ascending: false })
    .limit(300);
  if (error) return Response.json({ error: "Free subscriptions aren't ready yet. Try again after the next deploy." }, { status: 503 });
  return Response.json({ grants: data ?? [] });
}

export async function POST(req: Request) {
  const a = await admin();
  if (!a) return Response.json({ error: "Admins only" }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { email?: unknown; plan?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const plan = body?.plan as PlanId;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Response.json({ error: "Enter the email address of their account." }, { status: 400 });
  if (!GRANTABLE.includes(plan)) return Response.json({ error: "Choose a plan." }, { status: 400 });

  const { data: who } = await a.svc.from("profiles").select("id, display_name, stripe_customer_id").eq("email", email).maybeSingle();
  if (!who) return Response.json({ error: `No account uses ${email} yet. Ask them to sign up first, then give the plan.` }, { status: 404 });

  const { error } = await a.svc
    .from("profiles")
    .update({ plan, plan_renews_at: null, promo_code: null, granted_by: a.user.id, granted_at: new Date().toISOString() })
    .eq("id", who.id);
  if (error) return Response.json({ error: "Couldn't give the plan. Try again." }, { status: 500 });
  await a.svc.from("notifications").insert({
    user_id: who.id,
    kind: "billing",
    title: `You've been given ${PLANS[plan].name} for free`,
    body: "A sailingstats.com admin switched this plan on for your account at no cost.",
    link: plan === "team" || plan === "teamplus" ? `/team/setup?plan=${plan}` : "/account",
  });
  return Response.json({ ok: true, name: who.display_name || email, hasStripe: !!who.stripe_customer_id });
}

export async function DELETE(req: Request) {
  const a = await admin();
  if (!a) return Response.json({ error: "Admins only" }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { userId?: unknown } | null;
  const id = typeof body?.userId === "string" ? body.userId : "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "Which account?" }, { status: 400 });
  const { error } = await a.svc
    .from("profiles")
    .update({ plan: "free", plan_renews_at: null, granted_by: null, granted_at: null })
    .eq("id", id)
    .not("granted_by", "is", null);
  if (error) return Response.json({ error: "Couldn't take the plan back. Try again." }, { status: 500 });
  return new Response(null, { status: 204 });
}
