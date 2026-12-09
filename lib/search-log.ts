// Anonymous search counts in Supabase, behind the "Popular searches" list.
// Only the term, its type and how many results it had are stored.

import { search } from "./search";
import type { SearchType } from "./search-types";
import { normalize } from "./standings";
import { supabaseAdmin } from "./supabase/server";

/** Letters, numbers and ordinary punctuation only: no links or markup in the log. */
export const loggable = (q: string) => /^[\p{L}\p{N} .,'&()\-/]{2,120}$/u.test(q) && !/https?:|www\./i.test(q);

export async function logSearch(q: string, kind: string, results: number, level: string | null = null, fast = false): Promise<void> {
  const sb = supabaseAdmin();
  const term = q.trim().replace(/\s+/g, " ");
  if (!sb || !loggable(term)) return;
  const row = { q: term, q_norm: normalize(term), kind, results };
  // `level` and `fast` arrived with search levels; keep logging if that migration hasn't run yet.
  const { error } = await sb.from("search_events").insert({ ...row, level, fast });
  if (error) await sb.from("search_events").insert(row);
}

type Row = { q: string; kind: string; searches: number };

const within = <T,>(p: Promise<T>, ms: number, fallback: T) =>
  Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]).catch(() => fallback);

/**
 * The most searched terms, checked before they go on the home page: each must
 * still find a regatta, club or sail number. A person's name only shows if that
 * sailor has verified their profile, so children's names never trend publicly.
 */
export async function trendingSearches(): Promise<Row[]> {
  const sb = supabaseAdmin();
  if (!sb) return [];
  const { data, error } = await sb.rpc("popular_searches", { days: 14, min_count: 3, lim: 8 });
  if (error || !Array.isArray(data)) return [];
  const rows = data.map((r: { q: string; kind: string; searches: number | string }) => ({ q: r.q, kind: r.kind, searches: Number(r.searches) })).filter((r) => loggable(r.q));
  const checked = await Promise.all(
    rows.map(async (r) => {
      const kind = (["all", "sailors", "regattas", "clubs", "boats", "coaches"].includes(r.kind) ? r.kind : "all") as SearchType;
      const res = await within(search(r.q, kind), 6000, null);
      if (!res) return null;
      const person = res.best ?? (kind === "sailors" || kind === "coaches" ? res.sailors[0] ?? res.coaches[0] : null);
      if (person) {
        const { data: v } = await sb.from("claimed_sailors").select("sailor_key").eq("sailor_key", normalize(person.name)).maybeSingle();
        return v ? r : null;
      }
      return res.regattas.length || res.clubs.length || res.boats.length ? r : null;
    }),
  );
  return checked.filter((r): r is Row => r != null);
}
