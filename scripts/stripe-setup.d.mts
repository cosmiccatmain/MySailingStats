// Types for scripts/stripe-setup.mjs (used by lib/stripe-setup.test.ts).
export const PLAN_PRICES: [string, string, number][];
export function lookupKey(plan: string, cents: number): string;
export const WEBHOOK_EVENTS: string[];
export function setupStripe(o: {
  stripe: unknown;
  settings: { get: (k: string) => Promise<string | null>; set: (k: string, v: string) => Promise<void> };
  site: string;
  mode: "test" | "live";
  log?: (m: string) => void;
  manageWebhook?: boolean;
}): Promise<string[]>;
