import { customerFor } from "@/lib/billing";
import { PLANS, type PlanId } from "@/lib/plans";
import { checkPromo } from "@/lib/promo-server";
import { couponFor, priceFor, siteUrl, stripe } from "@/lib/stripe";
import { currentUser, supabaseAdmin } from "@/lib/supabase/server";

// POST /api/billing/checkout {plan, promo?}: a Stripe Checkout page for a personal or coach plan.
// A percent-off promo code is applied as a discount on every month.
// (Team plans start at /team/setup, which creates the team first.)
export async function POST(req: Request) {
  const s = stripe();
  const svc = supabaseAdmin();
  if (!s || !svc) return Response.json({ error: "Billing isn't connected yet." }, { status: 503 });
  const { user } = await currentUser();
  if (!user) return Response.json({ error: "Sign in to subscribe." }, { status: 401 });
  const { plan, promo } = (await req.json().catch(() => ({}))) as { plan?: PlanId; promo?: string };
  const buyable = !!plan && plan in PLANS && !["free", "club", "team", "teamplus"].includes(plan);
  if (!buyable) return Response.json({ error: "That plan isn't available to buy online." }, { status: 400 });

  let coupon: string | null = null;
  let code: string | null = null;
  if (promo) {
    const check = await checkPromo(svc, user.id, req, promo);
    if ("error" in check) return Response.json({ error: check.error }, { status: check.status });
    if (check.percent >= 100) return Response.json({ error: "That code makes the plan free: use it on the pricing page." }, { status: 409 });
    coupon = await couponFor(check.percent).catch(() => null);
    if (!coupon) return Response.json({ error: "Couldn't apply the promo code. Try again in a minute." }, { status: 503 });
    code = check.code;
  }

  const price = await priceFor(plan!).catch(() => null);
  if (!price) return Response.json({ error: "Billing is still being set up. Try again in a minute." }, { status: 503 });
  const base = siteUrl(req);
  const meta = { user_id: user.id, plan: plan!, ...(code ? { promo: code } : {}) };
  const session = await s.checkout.sessions.create({
    mode: "subscription",
    customer: await customerFor(svc, user),
    line_items: [{ price, quantity: 1 }],
    client_reference_id: user.id,
    metadata: meta,
    subscription_data: { metadata: meta },
    // Stripe takes either a set discount or a promo-code box, not both.
    ...(coupon ? { discounts: [{ coupon }] } : { allow_promotion_codes: true }),
    success_url: `${base}/account?checkout=success`,
    cancel_url: `${base}/pricing`,
  });
  return Response.json({ url: session.url });
}
