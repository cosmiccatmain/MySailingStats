import { after } from "next/server";
import { SEARCH_TYPES } from "@/lib/search-types";
import { loggable, logSearch } from "@/lib/search-log";
import { isLevel } from "@/lib/search-levels";

// POST /api/searches {q, type, results}: counts a search for "Popular searches".
// Sent by the browser (search results are edge-cached, so the server can't count them).
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { q?: unknown; type?: unknown; results?: unknown; level?: unknown; fast?: unknown } | null;
  const q = typeof body?.q === "string" ? body.q.trim().slice(0, 120) : "";
  const type = SEARCH_TYPES.some(([k]) => k === body?.type) ? (body!.type as string) : "all";
  const results = Math.max(0, Math.min(10_000, Math.floor(Number(body?.results) || 0)));
  const level = isLevel(body?.level) ? body!.level : null;
  if (loggable(q)) after(() => logSearch(q, type, results, level, body?.fast === true).catch(() => {}));
  return new Response(null, { status: 204 });
}
