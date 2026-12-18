import { runIndexer } from "@/lib/sailor-indexer";
import { supabaseIndexStore } from "@/lib/sailor-index-store";
import { supabaseAdmin } from "@/lib/supabase/server";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

// GET /api/cron/index-sailors[?seconds=240] — reads new and older regatta results into the
// sailor index (lib/sailor-indexer.ts). Run by Vercel Cron (vercel.json), which sends
// "Authorization: Bearer $CRON_SECRET"; can also be called by hand with that header
// to speed up the backfill.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const sb = supabaseAdmin();
  if (!sb) return Response.json({ error: "Supabase service key not set" }, { status: 503 });
  const seconds = Math.min(270, Math.max(10, Number(new URL(req.url).searchParams.get("seconds")) || 240));
  try {
    const stats = await runIndexer(supabaseIndexStore(sb), { budgetMs: seconds * 1000 });
    console.log("[index-sailors]", JSON.stringify(stats));
    return Response.json(stats);
  } catch (err) {
    console.error("[index-sailors]", err);
    return Response.json({ error: (err as Error).message }, { status: 500 });
  }
}
