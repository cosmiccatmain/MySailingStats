import { createHash, timingSafeEqual } from "node:crypto";

// The admin password lives in the ADMIN_PASSWORD setting in Vercel, never in the code.

const digest = (s: string) => createHash("sha256").update(s, "utf8").digest();

/** Compares in constant time, so the answer can't be timed out letter by letter. */
export function passwordMatches(given: string, expected: string | undefined): boolean {
  if (!expected) return false;
  return timingSafeEqual(digest(given.trim()), digest(expected.trim()));
}

/** Wrong tries allowed per account and per network address in LOCKOUT_MINUTES. */
export const MAX_TRIES_PER_ACCOUNT = 5;
export const MAX_TRIES_PER_IP = 20;
export const LOCKOUT_MINUTES = 15;
