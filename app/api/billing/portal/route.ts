import { portalConfiguration, siteUrl, stripe } from "@/lib/stripe";
import { currentUser, supabaseAdmin } from "@/lib/supabase/server";

// POST /api/billing/portal: Stripe's page for changing card, plan or cancelling.
export async function POST(req: Request) {
  const s = stripe();
  const svc = supabaseAdmin();
  if (!s || !svc) return Response.json({ error: "Billing isn't connected yet." }, { status: 503 });
  const { user } = await currentUser();
  if (!user) return Response.json({ error: "Sign in" }, { status: 401 });
  const { data } = await svc.from("profiles").select("stripe_customer_id").eq("id", user.id).maybeSingle();
  if (!data?.stripe_customer_id) return Response.json({ error: "No subscription on this account yet." }, { status: 404 });
  const configuration = (await portalConfiguration()) ?? undefined;
  const session = await s.billingPortal.sessions.create({ customer: data.stripe_customer_id, return_url: `${siteUrl(req)}/account`, configuration });
  return Response.json({ url: session.url });
}
