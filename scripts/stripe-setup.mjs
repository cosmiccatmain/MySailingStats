// Sets up Stripe for the site on production builds, so STRIPE_SECRET_KEY is the
// only thing to configure:
//   - a product and monthly price for each plan (found again by lookup key)
//   - the webhook endpoint for /api/billing/webhook; its signing secret is saved
//     in public.billing_settings (server-only), since Stripe shows it only once
//   - a billing-portal configuration (change card, see invoices, cancel)
// Never fails the build: problems are printed as warnings.

import { fileURLToPath } from "node:url";

/** Kept in step with lib/plans.ts (checked by lib/stripe-setup.test.ts). */
export const PLAN_PRICES = [
  ["boater", "Boater", 799],
  ["parent", "Parent", 1499],
  ["platinum", "Platinum", 3999],
  ["coach", "Coach", 5900],
  ["team", "Team", 14900],
  ["teamplus", "TeamPlus", 29900],
];
export const lookupKey = (plan, cents) => `sailingstats_${plan}_monthly_${cents}`;
export const WEBHOOK_EVENTS = ["checkout.session.completed", "customer.subscription.updated", "customer.subscription.deleted"];

/**
 * @param {{ stripe: any, settings: { get: (k: string) => Promise<string | null>, set: (k: string, v: string) => Promise<void> },
 *           site: string, mode: "test" | "live", log?: (m: string) => void, manageWebhook?: boolean }} o
 */
export async function setupStripe(o) {
  const { stripe, settings, site, mode } = o;
  const log = o.log ?? console.log;
  const k = (n) => `stripe_${mode}_${n}`;
  const done = [];

  // 1. Products and prices.
  for (const [plan, name, cents] of PLAN_PRICES) {
    const key = lookupKey(plan, cents);
    const found = await stripe.prices.list({ lookup_keys: [key], active: true, limit: 1 });
    if (found.data[0]) continue;
    const product = await stripe.products.create({ name: `sailingstats.com ${name}`, metadata: { app: "sailingstats", plan } });
    await stripe.prices.create({
      product: product.id,
      currency: "usd",
      unit_amount: cents,
      recurring: { interval: "month" },
      lookup_key: key,
      metadata: { app: "sailingstats", plan },
    });
    done.push(`price ${name}`);
  }

  // 2. Webhook endpoint (unless a secret is set by hand in STRIPE_WEBHOOK_SECRET).
  if (o.manageWebhook !== false) {
    const url = `${site.replace(/\/$/, "")}/api/billing/webhook`;
    const savedId = await settings.get(k("webhook_id"));
    const savedSecret = await settings.get(k("webhook_secret"));
    let ok = false;
    if (savedId && savedSecret) {
      try {
        const ep = await stripe.webhookEndpoints.retrieve(savedId);
        ok = ep.url === url && ep.status === "enabled" && WEBHOOK_EVENTS.every((e) => ep.enabled_events.includes(e) || ep.enabled_events.includes("*"));
      } catch {
        ok = false;
      }
    }
    if (!ok) {
      // Earlier endpoints this setup made for the same address: their secrets are gone, so replace them.
      const list = await stripe.webhookEndpoints.list({ limit: 100 });
      for (const ep of list.data) {
        if (ep.url === url && ep.metadata?.app === "sailingstats") await stripe.webhookEndpoints.del(ep.id).catch(() => {});
      }
      const ep = await stripe.webhookEndpoints.create({
        url,
        enabled_events: WEBHOOK_EVENTS,
        description: "sailingstats.com (set up automatically)",
        metadata: { app: "sailingstats" },
      });
      await settings.set(k("webhook_id"), ep.id);
      await settings.set(k("webhook_secret"), ep.secret);
      done.push(`webhook → ${url}`);
    }
  }

  // 3. Billing portal configuration.
  let portal = await settings.get(k("portal_config"));
  if (portal) {
    try {
      await stripe.billingPortal.configurations.retrieve(portal);
    } catch {
      portal = null;
    }
  }
  if (!portal) {
    const c = await stripe.billingPortal.configurations.create({
      business_profile: { headline: "Manage your sailingstats.com plan" },
      default_return_url: `${site.replace(/\/$/, "")}/account`,
      features: {
        customer_update: { enabled: true, allowed_updates: ["email", "name"] },
        invoice_history: { enabled: true },
        payment_method_update: { enabled: true },
        subscription_cancel: { enabled: true, mode: "at_period_end" },
      },
    });
    await settings.set(k("portal_config"), c.id);
    done.push("billing portal");
  }

  log(done.length ? `[stripe] Set up (${mode} mode): ${done.join(", ")}.` : `[stripe] Up to date (${mode} mode).`);
  return done;
}

async function main() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return console.log("[stripe] No STRIPE_SECRET_KEY: billing stays in demo mode.");
  if (process.env.VERCEL && process.env.VERCEL_ENV !== "production") return console.log("[stripe] Preview build: Stripe setup runs on production deploys.");
  const dbUrl = process.env.POSTGRES_URL_NON_POOLING || process.env.SUPABASE_DB_URL || process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!dbUrl) return console.warn("[stripe] WARNING: no database connected, so the webhook secret can't be saved. Connect Supabase first.");

  const { default: Stripe } = await import("stripe");
  const { default: pg } = await import("pg");
  const u = new URL(dbUrl);
  for (const p of ["sslmode", "supa", "pgbouncer", "connection_limit"]) u.searchParams.delete(p);
  const local = /^(localhost|127\.0\.0\.1)$/.test(u.hostname);
  const db = new pg.Client({ connectionString: u.toString(), ssl: local ? false : { rejectUnauthorized: false }, connectionTimeoutMillis: 15000 });
  await db.connect();
  try {
    const settings = {
      get: async (k) => (await db.query("select value from public.billing_settings where key = $1", [k])).rows[0]?.value ?? null,
      set: async (k, v) => {
        await db.query(
          "insert into public.billing_settings (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value, updated_at = now()",
          [k, v],
        );
      },
    };
    await setupStripe({
      stripe: new Stripe(key),
      settings,
      site: process.env.NEXT_PUBLIC_SITE_URL || "https://www.sailingstats.com",
      mode: /^(sk|rk)_live_/.test(key) ? "live" : "test",
      manageWebhook: !process.env.STRIPE_WEBHOOK_SECRET,
    });
  } finally {
    await db.end().catch(() => {});
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => console.warn(`[stripe] WARNING: setup didn't finish (${e.message}). Checkout may not work until the next deploy.`));
}
