import { unstable_cache } from "next/cache";
import { quickStats } from "@/lib/quickstats";
import { memberStats } from "@/lib/team-metrics";

export const maxDuration = 60;

const within = <T,>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]).catch(() => null);

// Each sailor's recent scored regattas, cached for six hours.
const sailorResults = unstable_cache(
  async (name: string) => {
    const q = await quickStats(name);
    return { regattas: q.regattas, results: q.results.map((r) => ({ date: r.date, pct: r.pct, tier: r.tier, place: r.place, entrants: r.entrants, regatta: r.regatta })) };
  },
  ["team-member-v1"],
  { revalidate: 6 * 3600 },
);

// POST /api/team/stats {names}: speed, recent form and improvement for each name
// (results are public, so no account is needed; up to 12 names per call).
export async function POST(req: Request) {
  const { names } = (await req.json().catch(() => ({}))) as { names?: unknown };
  const list = Array.isArray(names) ? [...new Set(names.filter((n): n is string => typeof n === "string").map((n) => n.trim()).filter((n) => n.length >= 3 && n.length <= 80))].slice(0, 12) : [];
  const out = await Promise.all(
    list.map(async (name) => {
      const r = await within(sailorResults(name), 40000);
      return r ? memberStats(name, r.regattas, r.results) : { ...memberStats(name, 0, []), failed: true };
    }),
  );
  return Response.json({ members: out }, { headers: { "Cache-Control": "private, max-age=600" } });
}
