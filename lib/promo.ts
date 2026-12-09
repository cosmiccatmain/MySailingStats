import { createHash, timingSafeEqual } from "node:crypto";

// Promo codes that make any plan free. They live in the PROMO_CODES setting in
// Vercel (comma-separated), never in the code. Matching ignores case and spaces.

const norm = (s: string) => s.trim().toLowerCase();
const digest = (s: string) => createHash("sha256").update(s, "utf8").digest();

export const promoCodes = (env = process.env.PROMO_CODES): string[] => (env ?? "").split(",").map(norm).filter(Boolean);

/** The matching code (normalized), or null. Compared in constant time. */
export function matchPromo(given: unknown, env = process.env.PROMO_CODES): string | null {
  if (typeof given !== "string") return null;
  const c = norm(given);
  if (!c || c.length > 64) return null;
  let hit: string | null = null;
  for (const code of promoCodes(env)) if (timingSafeEqual(digest(c), digest(code))) hit = code;
  return hit;
}

export const MAX_PROMO_TRIES = 10;
