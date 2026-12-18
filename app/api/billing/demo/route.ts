import { PLANS, type PlanId } from "@/lib/plans";
import { stripeReady } from "@/lib/stripe";
import { currentUser, supabaseAdmin } from "@/lib/supabase/server";

// POST /api/billing/demo {plan}: until Stripe is connected, choosing a plan
// records it on the account too (so paid-plan gold checks show). Refused once
// real billing is on.
export async function POST(req: Request) {
  if (stripeReady) return Response.json({ error: "Use checkout." }, { status: 400 });
  const svc = supabaseAdmin();
  const { user } = await currentUser();
  if (!svc || !user) return new Response(null, { status: 204 });
  const { plan } = (await req.json().catch(() => ({}))) as { plan?: PlanId };
  if (!plan || !(plan in PLANS) || plan === "club") return Response.json({ error: "Unknown plan" }, { status: 400 });
  await svc.from("profiles").update({ plan, plan_renews_at: plan === "free" ? null : new Date(Date.now() + 30 * 864e5).toISOString() }).eq("id", user.id);
  return new Response(null, { status: 204 });
}
