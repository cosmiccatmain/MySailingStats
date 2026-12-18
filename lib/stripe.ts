// Stripe billing. Only STRIPE_SECRET_KEY is needed: products and prices are found
// (or created) by lookup key, and the production build sets up the webhook and
// billing portal itself (scripts/stripe-setup.mjs), saving their ids and the
// webhook signing secret in the database. Without the key the site stays in demo
// billing: choosing a plan activates it without payment.

import Stripe from "stripe";
import { PLANS, type PlanId } from "./plans";
import { supabaseAdmin } from "./supabase/server";

const KEY = process.env.STRIPE_SECRET_KEY ?? "";
export const stripeReady = Boolean(KEY);
let client: Stripe | null = null;
export const stripe = () => (KEY ? (client ??= new Stripe(KEY)) : null);

/** "test" or "live", from the key; settings are kept per mode so switching keys starts clean. */
export const stripeMode = () => (KEY.startsWith("sk_live_") || KEY.startsWith("rk_live_") ? "live" : "test");

/** Monthly price in cents for each plan that can be bought online. */
export function planCents(plan: PlanId): number | null {
  const p = PLANS[plan];
  if (!p || p.price == null || p.price <= 0) return null;
  return Math.round(p.price * 100);
}
/** Stable key for a plan's price, so it's created once and found again. Bump the version when a price changes. */
export const lookupKey = (plan: PlanId) => `sailingstats_${plan}_monthly_${planCents(plan)}`;

const ENV_PRICE: Partial<Record<PlanId, string | undefined>> = {
  boater: process.env.STRIPE_PRICE_BOATER,
  parent: process.env.STRIPE_PRICE_PARENT,
  platinum: process.env.STRIPE_PRICE_PLATINUM,
  coach: process.env.STRIPE_PRICE_COACH,
  team: process.env.STRIPE_PRICE_TEAM,
  teamplus: process.env.STRIPE_PRICE_TEAMPLUS,
};
const priceCache = new Map<PlanId, string>();

/** Stripe price id for a plan: an override from the environment, else found or created by lookup key. */
export async function priceFor(plan: PlanId): Promise<string | null> {
  if (ENV_PRICE[plan]) return ENV_PRICE[plan]!;
  const cents = planCents(plan);
  const s = stripe();
  if (!s || cents == null) return null;
  const cached = priceCache.get(plan);
  if (cached) return cached;
  const find = async () => (await s.prices.list({ lookup_keys: [lookupKey(plan)], active: true, limit: 1 })).data[0]?.id ?? null;
  let id = await find();
  if (!id) {
    try {
      const product = await s.products.create({ name: `sailingstats.com ${PLANS[plan].name}`, metadata: { app: "sailingstats", plan } });
      id = (
        await s.prices.create({
          product: product.id,
          currency: "usd",
          unit_amount: cents,
          recurring: { interval: "month" },
          lookup_key: lookupKey(plan),
          metadata: { app: "sailingstats", plan },
        })
      ).id;
    } catch {
      id = await find(); // created at the same moment by another request
    }
  }
  if (id) priceCache.set(plan, id);
  return id;
}

/** A Stripe coupon for "percent off every month" (created once, then reused). */
export async function couponFor(percent: number): Promise<string | null> {
  const s = stripe();
  if (!s || percent < 1 || percent >= 100) return null;
  const id = `sailingstats_${percent}pct_off_forever`;
  try {
    return (await s.coupons.retrieve(id)).id;
  } catch {
    try {
      return (await s.coupons.create({ id, percent_off: percent, duration: "forever", name: `${percent}% off (promo code)` })).id;
    } catch {
      return (await s.coupons.retrieve(id)).id; // created at the same moment by another request
    }
  }
}

// ---------- settings the build saved (webhook secret, portal configuration) ----------

const settingCache = new Map<string, string | null>();
export async function billingSetting(name: string): Promise<string | null> {
  const key = `stripe_${stripeMode()}_${name}`;
  if (settingCache.has(key)) return settingCache.get(key)!;
  const svc = supabaseAdmin();
  const { data } = svc ? await svc.from("billing_settings").select("value").eq("key", key).maybeSingle() : { data: null };
  const v = (data?.value as string | undefined) ?? null;
  if (v) settingCache.set(key, v);
  return v;
}

export const webhookSecret = async () => process.env.STRIPE_WEBHOOK_SECRET || (await billingSetting("webhook_secret"));
export const portalConfiguration = () => billingSetting("portal_config");

/** Stripe subscription status → our plan state. */
export function statusOf(s: Stripe.Subscription.Status): "active" | "past_due" | "canceled" | "incomplete" {
  if (s === "active" || s === "trialing") return "active";
  if (s === "past_due" || s === "unpaid") return "past_due";
  if (s === "canceled" || s === "incomplete_expired") return "canceled";
  return "incomplete";
}

/** Where emails and Stripe send people back to: the real domain in production, this deployment otherwise. */
export const siteUrl = (req: Request) =>
  process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_ENV === "production" ? "https://www.sailingstats.com" : new URL(req.url).origin);
