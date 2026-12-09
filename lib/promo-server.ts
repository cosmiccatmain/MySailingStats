import type { SupabaseClient } from "@supabase/supabase-js";
import { LOCKOUT_MINUTES } from "./admin-password";
import { MAX_PROMO_TRIES, matchPromo } from "./promo";

/** Checks a promo code for a signed-in account, counting wrong tries (10 per 15 minutes). */
export async function checkPromo(
  svc: SupabaseClient,
  userId: string,
  req: Request,
  given: unknown,
): Promise<{ code: string } | { error: string; status: number }> {
  const since = new Date(Date.now() - LOCKOUT_MINUTES * 60e3).toISOString();
  const { count, error } = await svc
    .from("admin_unlock_attempts")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("kind", "promo")
    .eq("ok", false)
    .gte("created_at", since);
  if (error) return { error: "Promo codes aren't ready yet. Try again after the next deploy.", status: 503 };
  if ((count ?? 0) >= MAX_PROMO_TRIES) return { error: `Too many wrong codes. Wait ${LOCKOUT_MINUTES} minutes.`, status: 429 };
  const code = matchPromo(given);
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
  await svc.from("admin_unlock_attempts").insert({ user_id: userId, ip, ok: !!code, kind: "promo" });
  return code ? { code } : { error: "That promo code isn't valid.", status: 403 };
}
