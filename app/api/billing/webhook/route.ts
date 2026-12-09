import type Stripe from "stripe";
import { statusOf, stripe, webhookSecret } from "@/lib/stripe";
import { supabaseAdmin } from "@/lib/supabase/server";

// POST /api/billing/webhook: Stripe tells us about payments and plan changes.
// The production build registers this endpoint with Stripe and saves its signing
// secret (scripts/stripe-setup.mjs). Events: checkout.session.completed,
// customer.subscription.updated, customer.subscription.deleted.
export async function POST(req: Request) {
  const s = stripe();
  const svc = supabaseAdmin();
  const secret = await webhookSecret();
  if (!s || !svc || !secret) return new Response("Billing isn't configured", { status: 503 });
  let event: Stripe.Event;
  try {
    event = s.webhooks.constructEvent(await req.text(), req.headers.get("stripe-signature") ?? "", secret);
  } catch (err) {
    return new Response(`Bad signature: ${(err as Error).message}`, { status: 400 });
  }

  const apply = async (sub: Stripe.Subscription) => {
    const { user_id, plan, org_id } = sub.metadata ?? {};
    const status = statusOf(sub.status);
    const end = sub.items.data[0]?.current_period_end;
    const renews = end ? new Date(end * 1000).toISOString() : null;
    if (org_id) {
      await svc
        .from("orgs")
        .update({ subscription_status: status, stripe_subscription_id: sub.id, stripe_customer_id: String(sub.customer) })
        .eq("id", org_id);
    }
    if (user_id && plan) {
      await svc
        .from("profiles")
        .update({ plan: status === "canceled" ? "free" : plan, plan_renews_at: status === "canceled" ? null : renews })
        .eq("id", user_id);
    }
    return { user_id, plan, org_id, status };
  };

  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object;
      if (session.mode === "subscription" && session.subscription) {
        const sub = await s.subscriptions.retrieve(String(session.subscription));
        const r = await apply(sub);
        if (r.user_id) {
          await svc.from("notifications").insert({
            user_id: r.user_id,
            kind: "billing",
            title: r.org_id ? "Your team subscription is active" : "Your plan is active",
            link: r.org_id ? `/team/setup?org=${r.org_id}&step=verify` : "/account",
          });
        }
      }
      break;
    }
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      await apply(event.data.object);
      break;
  }
  return Response.json({ received: true });
}
