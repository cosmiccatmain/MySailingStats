// Team dashboard numbers: how fast each member is, who is improving quickest,
// and top picks for selection. Built from each sailor's recent scored regattas.

import type { Tier } from "./fleets";

export type MemberResult = { date: string; pct: number | null; tier: Tier; place: number; entrants: number; regatta: string };

export type MemberStats = {
  name: string;
  regattas: number; // registered on Clubspot
  scored: number; // results used here
  speed: number | null; // 0–100: share of the fleet beaten, weighted by fleet level
  avgPct: number | null;
  recent: number | null; // speed over the last six months
  prior: number | null; // speed before that
  improvement: number | null; // recent − prior, in points
  champ: number; // championship-fleet results
  podiums: number;
  best: { regatta: string; place: number; entrants: number; tier: Tier } | null;
  lastDate: string | null;
  pick: number | null; // top-pick score
};

/** A finish in a Green fleet says less than the same finish in a Championship fleet. */
export const TIER_FACTOR: Record<Tier, number> = { champ: 1, rwb: 0.88, open: 0.85, green: 0.65 };
const HALF_YEAR = 182 * 864e5;
const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const r1 = (x: number | null) => (x == null ? null : Math.round(x * 10) / 10);

export function memberStats(name: string, regattas: number, results: MemberResult[], now = Date.now()): MemberStats {
  const scored = results.filter((r) => r.pct != null);
  const pts = (r: MemberResult) => r.pct! * TIER_FACTOR[r.tier];
  const recent = scored.filter((r) => now - Date.parse(r.date) <= HALF_YEAR).map(pts);
  const prior = scored.filter((r) => now - Date.parse(r.date) > HALF_YEAR).map(pts);
  const speed = mean(scored.map(pts));
  const rec = mean(recent);
  const pri = mean(prior);
  const champ = scored.filter((r) => r.tier === "champ").length;
  const best = [...scored].sort((a, b) => pts(b) - pts(a))[0] ?? null;
  // Top picks: recent form counts most, then overall speed and championship experience.
  const pick = speed == null ? null : 0.55 * (rec ?? speed) + 0.35 * speed + 10 * (Math.min(champ, 5) / 5);
  return {
    name,
    regattas,
    scored: scored.length,
    speed: r1(speed),
    avgPct: r1(mean(scored.map((r) => r.pct!))),
    recent: r1(rec),
    prior: r1(pri),
    improvement: recent.length >= 2 && prior.length >= 2 ? r1(rec! - pri!) : null,
    champ,
    podiums: scored.filter((r) => r.place <= 3).length,
    best: best ? { regatta: best.regatta, place: best.place, entrants: best.entrants, tier: best.tier } : null,
    lastDate: results.map((r) => r.date).sort().at(-1) ?? null,
    pick: r1(pick),
  };
}

/** Fastest first (or slowest first); members without results go last either way. */
export function rankBySpeed(list: MemberStats[], order: "fastest" | "slowest" = "fastest"): MemberStats[] {
  const has = list.filter((m) => m.speed != null).sort((a, b) => (order === "fastest" ? b.speed! - a.speed! : a.speed! - b.speed!));
  return [...has, ...list.filter((m) => m.speed == null)];
}

export const topPicks = (list: MemberStats[], n = 5) => list.filter((m) => m.pick != null && m.scored >= 2).sort((a, b) => b.pick! - a.pick!).slice(0, n);

export const improvingQuickest = (list: MemberStats[], n = 5) =>
  list.filter((m) => m.improvement != null && m.improvement > 0).sort((a, b) => b.improvement! - a.improvement!).slice(0, n);

/** Why someone is a top pick, in a few words. */
export function pickReasons(m: MemberStats): string[] {
  const out: string[] = [];
  if (m.recent != null && m.recent >= 70) out.push(`Beating ${Math.round(m.recent)}% lately`);
  if (m.improvement != null && m.improvement >= 5) out.push(`+${Math.round(m.improvement)} pts this half-year`);
  if (m.podiums) out.push(`${m.podiums} podium${m.podiums === 1 ? "" : "s"}`);
  if (m.champ) out.push(`${m.champ} championship fleet${m.champ === 1 ? "" : "s"}`);
  return out.slice(0, 3);
}
