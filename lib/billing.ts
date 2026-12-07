// Shared by the checkout routes: a Stripe customer for a signed-in account.

import type { SupabaseClient, User } from "@supabase/supabase-js";
import { stripe } from "./stripe";

export async function customerFor(svc: SupabaseClient, user: User): Promise<string> {
  const s = stripe()!;
  const { data } = await svc.from("profiles").select("stripe_customer_id, display_name").eq("id", user.id).maybeSingle();
  if (data?.stripe_customer_id) return data.stripe_customer_id as string;
  const c = await s.customers.create({ email: user.email, name: data?.display_name ?? undefined, metadata: { user_id: user.id } });
  await svc.from("profiles").update({ stripe_customer_id: c.id }).eq("id", user.id);
  return c.id;
}
