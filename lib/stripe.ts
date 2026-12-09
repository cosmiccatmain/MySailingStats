// Stripe billing. Without STRIPE_SECRET_KEY the site stays in demo billing:
// choosing a plan activates it without payment.

import Stripe from "stripe";
import type { PlanId } from "./plans";

const KEY = process.env.STRIPE_SECRET_KEY ?? "";
export const stripeReady = Boolean(KEY);
let client: Stripe | null = null;
export const stripe = () => (KEY ? (client ??= new Stripe(KEY)) : null);

/** Stripe price id for each paid plan (monthly), from the environment. */
export function priceFor(plan: PlanId): string | null {
  const env: Partial<Record<PlanId, string | undefined>> = {
    boater: process.env.STRIPE_PRICE_BOATER,
    parent: process.env.STRIPE_PRICE_PARENT,
    platinum: process.env.STRIPE_PRICE_PLATINUM,
    coach: process.env.STRIPE_PRICE_COACH,
    team: process.env.STRIPE_PRICE_TEAM,
    teamplus: process.env.STRIPE_PRICE_TEAMPLUS,
  };
  return env[plan] || null;
}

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
