import { customerFor } from "@/lib/billing";
import { PLANS, type PlanId } from "@/lib/plans";
import { priceFor, siteUrl, stripe } from "@/lib/stripe";
import { currentUser, supabaseAdmin } from "@/lib/supabase/server";

// POST /api/billing/checkout {plan}: a Stripe Checkout page for a personal or coach plan.
// (Team plans start at /team/setup, which creates the team first.)
export async function POST(req: Request) {
  const s = stripe();
  const svc = supabaseAdmin();
  if (!s || !svc) return Response.json({ error: "Billing isn't connected yet." }, { status: 503 });
  const { user } = await currentUser();
  if (!user) return Response.json({ error: "Sign in to subscribe." }, { status: 401 });
  const { plan } = (await req.json().catch(() => ({}))) as { plan?: PlanId };
  const buyable = !!plan && plan in PLANS && !["free", "club", "team", "teamplus"].includes(plan);
  if (!buyable) return Response.json({ error: "That plan isn't available to buy online." }, { status: 400 });
  const price = await priceFor(plan!).catch(() => null);
  if (!price) return Response.json({ error: "Billing is still being set up. Try again in a minute." }, { status: 503 });
  const base = siteUrl(req);
  const session = await s.checkout.sessions.create({
    mode: "subscription",
    customer: await customerFor(svc, user),
    line_items: [{ price, quantity: 1 }],
    client_reference_id: user.id,
    metadata: { user_id: user.id, plan },
    subscription_data: { metadata: { user_id: user.id, plan } },
    allow_promotion_codes: true,
    success_url: `${base}/account?checkout=success`,
    cancel_url: `${base}/pricing`,
  });
  return Response.json({ url: session.url });
}
