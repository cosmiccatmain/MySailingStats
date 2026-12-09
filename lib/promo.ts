import { createHash, timingSafeEqual } from "node:crypto";

// Promo codes. They live in the PROMO_CODES setting in Vercel, never in the code:
// comma-separated, each "code" (free) or "code:percent" (that much off, every
// month), e.g. "adminunlock,cycteam:60". Matching ignores case and spaces.

export type Promo = { code: string; percent: number };

const norm = (s: string) => s.trim().toLowerCase();
const digest = (s: string) => createHash("sha256").update(s, "utf8").digest();

export function promoTable(env = process.env.PROMO_CODES): Promo[] {
  return (env ?? "")
    .split(",")
    .map((entry) => {
      const [code, pct] = entry.split(":");
      const percent = pct == null || pct.trim() === "" ? 100 : Math.round(Number(pct));
      return { code: norm(code ?? ""), percent };
    })
    .filter((p) => p.code && Number.isFinite(p.percent) && p.percent >= 1 && p.percent <= 100);
}
export const promoCodes = (env = process.env.PROMO_CODES): string[] => promoTable(env).map((p) => p.code);

/** The matching promo, or null. Compared in constant time. */
export function matchPromo(given: unknown, env = process.env.PROMO_CODES): Promo | null {
  if (typeof given !== "string") return null;
  const c = norm(given);
  if (!c || c.length > 64) return null;
  let hit: Promo | null = null;
  for (const p of promoTable(env)) if (timingSafeEqual(digest(c), digest(p.code))) hit = p;
  return hit;
}

/** Monthly price after a promo, in dollars. */
export const discounted = (price: number, percent: number) => Math.round(price * (100 - percent)) / 100;

export const MAX_PROMO_TRIES = 10;
