import { search, SEARCH_TYPES, type SearchType } from "@/lib/search";
import { assess, costOf, isChoice, nextLevel, type LevelChoice } from "@/lib/search-levels";

export const maxDuration = 45;

// GET /api/search?q=...&type=all|sailors|regattas|clubs|boats|coaches
//   &level=auto|breeze|gust|gale|storm  &fast=1  &budget=<credits left, for Auto's step up>
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const q = (p.get("q") ?? "").trim().slice(0, 120);
  const type = (SEARCH_TYPES.find(([k]) => k === p.get("type"))?.[0] ?? "all") as SearchType;
  const choice: LevelChoice = isChoice(p.get("level")) ? (p.get("level") as LevelChoice) : "gust";
  const fast = p.get("fast") === "1";
  const budget = p.get("budget") === "unlimited" ? Infinity : Math.max(0, Number(p.get("budget")) || 0);
  if (q.length < 2) return Response.json({ error: "Type at least 2 characters" }, { status: 400 });
  try {
    const plan = choice === "auto" ? assess(q, type) : { level: choice, reasons: [] as string[] };
    let results = await search(q, type, { level: plan.level, fast });
    let steppedUpFrom: string | null = null;
    // Auto: when a name finds nobody, look once more at the next level (if the credits cover the difference).
    const nameLike = (type === "all" || type === "sailors") && /\p{L}{2,}/u.test(q) && !/^\d/.test(q);
    if (choice === "auto" && nameLike && !results.best && plan.level !== "storm") {
      const up = nextLevel(plan.level);
      if (costOf(up, fast) - costOf(plan.level, fast) <= budget) {
        steppedUpFrom = plan.level;
        results = await search(q, type, { level: up, fast });
      }
    }
    // Don't cache a result where a source timed out, or one slow lookup sticks for 10 minutes.
    const partial = results.sources.some((src) => !src.ok);
    return Response.json(
      { ...results, auto: choice === "auto", reasons: plan.reasons, steppedUpFrom },
      { headers: { "Cache-Control": partial ? "no-store" : "public, s-maxage=600, stale-while-revalidate=3600" } },
    );
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 502 });
  }
}
