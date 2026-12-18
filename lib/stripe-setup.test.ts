import assert from "node:assert/strict";
import { test } from "node:test";
import { PLAN_PRICES, lookupKey as scriptKey, setupStripe, WEBHOOK_EVENTS } from "../scripts/stripe-setup.mjs";
import { PLANS, type PlanId } from "./plans";
import { lookupKey, planCents } from "./stripe";

test("the setup script's prices match the plans", () => {
  for (const [plan, name, cents] of PLAN_PRICES as [PlanId, string, number][]) {
    assert.equal(PLANS[plan].name, name);
    assert.equal(planCents(plan), cents, plan);
    assert.equal(scriptKey(plan, cents), lookupKey(plan), "the build and the site look prices up the same way");
  }
  const buyable = (Object.keys(PLANS) as PlanId[]).filter((p) => planCents(p) != null);
  assert.deepEqual(buyable.sort(), PLAN_PRICES.map(([p]) => p).sort());
});

/** An in-memory stand-in for the parts of Stripe the setup uses. */
function fakeStripe() {
  let n = 0;
  const id = (p: string) => `${p}_${++n}`;
  const prices: { id: string; lookup_key: string }[] = [];
  const endpoints: { id: string; url: string; status: string; enabled_events: string[]; metadata: Record<string, string>; secret: string }[] = [];
  const portals: string[] = [];
  const calls: string[] = [];
  return {
    calls,
    endpoints,
    prices: {
      list: async ({ lookup_keys }: { lookup_keys: string[] }) => ({ data: prices.filter((p) => lookup_keys.includes(p.lookup_key)) }),
      create: async (p: { lookup_key: string }) => (calls.push("price"), prices.push({ id: id("price"), lookup_key: p.lookup_key }), prices.at(-1)),
    },
    products: { create: async () => ({ id: id("prod") }) },
    webhookEndpoints: {
      retrieve: async (i: string) => {
        const e = endpoints.find((x) => x.id === i);
        if (!e) throw new Error("No such webhook endpoint");
        return e;
      },
      list: async () => ({ data: endpoints }),
      del: async (i: string) => (calls.push("del"), endpoints.splice(endpoints.findIndex((x) => x.id === i), 1)),
      create: async (e: { url: string; enabled_events: string[]; metadata: Record<string, string> }) => {
        calls.push("webhook");
        const ep = { ...e, id: id("we"), status: "enabled", secret: `whsec_${n}` };
        endpoints.push(ep);
        return ep;
      },
    },
    billingPortal: {
      configurations: {
        retrieve: async (i: string) => {
          if (!portals.includes(i)) throw new Error("No such configuration");
          return { id: i };
        },
        create: async () => (calls.push("portal"), portals.push(id("bpc")), { id: portals.at(-1)! }),
      },
    },
  };
}

test("stripe setup creates everything once, then leaves it alone", async () => {
  const stripe = fakeStripe();
  const store = new Map<string, string>();
  const settings = { get: async (k: string) => store.get(k) ?? null, set: async (k: string, v: string) => void store.set(k, v) };
  const run = () => setupStripe({ stripe, settings, site: "https://www.sailingstats.com", mode: "test", log: () => {} });

  const first = await run();
  assert.equal(stripe.calls.filter((c) => c === "price").length, 6);
  assert.equal(stripe.endpoints.length, 1);
  assert.equal(stripe.endpoints[0].url, "https://www.sailingstats.com/api/billing/webhook");
  assert.deepEqual(stripe.endpoints[0].enabled_events, WEBHOOK_EVENTS);
  assert.equal(store.get("stripe_test_webhook_secret"), stripe.endpoints[0].secret);
  assert.ok(store.get("stripe_test_portal_config"));
  assert.ok(first.length >= 8);

  assert.deepEqual(await run(), [], "second run changes nothing");

  // The saved secret is lost: the old endpoint is replaced, not duplicated.
  store.delete("stripe_test_webhook_secret");
  await run();
  assert.equal(stripe.endpoints.length, 1);
  assert.equal(store.get("stripe_test_webhook_secret"), stripe.endpoints[0].secret);
});
