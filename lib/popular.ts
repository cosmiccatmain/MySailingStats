// "Popular searches" on the home page. They refresh themselves: each hour the
// big events are re-resolved to their current edition (the one coming up next,
// or the one that just finished), clubs are ranked by how busy they are, and,
// once Supabase is set up, the terms people actually search most come first.

import { clubInfo } from "./clubspot";
import { search, type RegattaHit } from "./search";
import type { SearchType } from "./search-types";
import { normalize } from "./standings";

export type PopularItem = {
  label: string;
  href: string;
  kind: "Regatta" | "Club" | "Sail number" | "Sailor" | "Search";
  detail: string;
  /** Searches in the last two weeks, for trending terms. */
  searches?: number;
};

/** weight: how big the event is. A bigger event stays on the list longer after it ends. */
type EventSeed = { q: string; label: string; must: RegExp; not?: RegExp; prefer?: RegExp; weight?: number };

/** Marquee US junior events. Each resolves to its current edition on Clubspot. */
export const EVENTS: EventSeed[] = [
  { q: "Optimist US National Championship", label: "Optimist Nationals", must: /optimist.*national championship/i, not: /girls|team race|hong kong|hkoda|canad|coach/i, weight: 4 },
  { q: "Optimist Girls National Championship", label: "Opti Girls Nationals", must: /optimist.*girls.*national/i, not: /coach/i, weight: 2 },
  { q: "Optimist Team Trials", label: "Optimist Team Trials", must: /optimist team trials/i, not: /interest|registration|cancel/i, weight: 3 },
  { q: "Orange Bowl", label: "Orange Bowl", must: /orange bowl/i, not: /training|sign-?up|selectivo|test event|modificado/i, prefer: /open orange bowl/i, weight: 2 },
  { q: "Optimist Midwinter", label: "Optimist Midwinters", must: /optimist.*midwinter/i, not: /coach|clinic/i, weight: 2 },
  { q: "Optimist Team Race National Championship", label: "Opti Team Race Nationals", must: /optimist team race national/i },
  { q: "Sunshine State Championship", label: "Sunshine State", must: /sunshine state/i, not: /coach/i },
  { q: "Optimist New England Championship", label: "Opti New Englands", must: /optimist.*new england/i, not: /coach/i },
  { q: "Optimist Atlantic Coast Championship", label: "Opti Atlantic Coasts", must: /optimist.*atlantic coast/i, not: /coach/i },
  { q: "Optimist Pacific Coast Championship", label: "Opti Pacific Coasts", must: /optimist.*pacific coast/i, not: /coach/i },
  { q: "Optimist Midwest Championship", label: "Opti Midwesterns", must: /optimist.*midwest/i, not: /coach/i },
  { q: "Halloween Howl", label: "Halloween Howl", must: /halloween howl/i, not: /wingfoil|coach/i },
];

/** Big junior programs. The busiest ones right now are shown. */
export const CLUBS = [
  "Annapolis Yacht Club",
  "California Yacht Club",
  "Coral Reef Yacht Club",
  "Lauderdale Yacht Club",
  "San Diego Yacht Club",
  "Larchmont Yacht Club",
  "St. Francis Yacht Club",
  "Severn Sailing Association",
];

const DAY = 864e5;
const day = (iso: string) => Date.parse(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
const fmt = (iso: string) => new Date(day(iso)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/**
 * The edition of an event worth linking to today: one starting within six
 * weeks, else the most recent one (with results), else the next one.
 * Returns how timely it is, too (lower = more relevant right now).
 */
export function pickEdition(hits: RegattaHit[], seed: EventSeed, now = Date.now()): { hit: RegattaHit; when: "upcoming" | "results"; distance: number } | null {
  const ok = hits
    .filter((h) => !h.external && h.date && seed.must.test(h.name) && !(seed.not?.test(h.name) ?? false))
    .map((h) => ({ h, t: day(h.date!) }))
    .filter((x) => Number.isFinite(x.t));
  if (!ok.length) return null;
  const rank = (x: { h: RegattaHit }) => (seed.prefer?.test(x.h.name) ? 0 : 1);
  const upcoming = ok.filter((x) => x.t >= now - 3 * DAY).sort((a, b) => a.t - b.t || rank(a) - rank(b));
  const past = ok.filter((x) => x.t < now - 3 * DAY).sort((a, b) => b.t - a.t || rank(a) - rank(b));
  const soon = upcoming.find((x) => x.t - now <= 42 * DAY);
  if (soon) return { hit: soon.h, when: "upcoming", distance: Math.max(0, (soon.t - now) / DAY) };
  if (past[0]) return { hit: past[0].h, when: "results", distance: (now - past[0].t) / DAY };
  return { hit: upcoming[0].h, when: "upcoming", distance: (upcoming[0].t - now) / DAY };
}

const within = <T,>(p: Promise<T>, ms: number, fallback: T) =>
  Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]).catch(() => fallback);

async function eventItems(now: number): Promise<(PopularItem & { distance: number })[]> {
  const out = await Promise.all(
    EVENTS.map((seed) =>
      within(
        search(seed.q, "regattas").then((r) => {
          const e = pickEdition(r.regattas, seed, now);
          if (!e) return null;
          const year = e.hit.date!.slice(0, 4);
          return {
            label: `${seed.label} ${year}`,
            href: e.hit.url,
            kind: "Regatta" as const,
            detail: e.when === "upcoming" ? `Starts ${fmt(e.hit.date!)}` : `Results · ${fmt(e.hit.date!)}`,
            distance: e.distance / (seed.weight ?? 1),
          };
        }),
        8000,
        null,
      ),
    ),
  );
  return out.filter((x): x is NonNullable<typeof x> => x != null).sort((a, b) => a.distance - b.distance);
}

async function clubItems(now: number): Promise<(PopularItem & { activity: number })[]> {
  const out = await Promise.all(
    CLUBS.map((name) =>
      within(
        (async () => {
          const r = await search(name, "clubs");
          const c = r.clubs.find((x) => normalize(x.name) === normalize(name)) ?? r.clubs.find((x) => x.match === "name");
          if (!c) return null;
          const info = await clubInfo(c.id);
          const dated = (info?.regattas ?? []).filter((g) => g.date).map((g) => ({ ...g, t: day(g.date!) }));
          // Busy = regattas in the last three months plus the next two.
          const activity = dated.filter((g) => g.t > now - 90 * DAY && g.t < now + 60 * DAY).length;
          const next = dated.filter((g) => g.t >= now).sort((a, b) => a.t - b.t)[0];
          return {
            label: c.name,
            href: c.url,
            kind: "Club" as const,
            detail: next ? `Next: ${next.name.slice(0, 48)}` : activity ? `${activity} regattas lately` : c.location || "Club on Clubspot",
            activity,
          };
        })(),
        8000,
        null,
      ),
    ),
  );
  return out.filter((x): x is NonNullable<typeof x> => x != null).sort((a, b) => b.activity - a.activity);
}

const KIND: Record<SearchType, PopularItem["kind"]> = {
  all: "Search",
  sailors: "Sailor",
  coaches: "Sailor",
  regattas: "Regatta",
  clubs: "Club",
  boats: "Sail number",
};

/** Turn the most searched terms into home page links (free to open). */
export function trendingItems(rows: { q: string; kind: string; searches: number }[]): PopularItem[] {
  return rows.map((r) => {
    const type = (r.kind in KIND ? r.kind : "all") as SearchType;
    return {
      label: r.q,
      href: `/search?${new URLSearchParams({ q: r.q, type, via: "popular" })}`,
      kind: /^\d{3,6}$/.test(r.q.trim()) ? "Sail number" : KIND[type],
      detail: `${r.searches} searches this fortnight`,
      searches: r.searches,
    };
  });
}

/** Mix trending terms, timely events and busy clubs into one list. */
export function mergePopular(trending: PopularItem[], events: PopularItem[], clubs: PopularItem[], size = 9): PopularItem[] {
  const out: PopularItem[] = [];
  const seen = new Set<string>();
  const add = (x: PopularItem) => {
    const k = normalize(x.label.replace(/\s+\d{4}$/, ""));
    if (seen.has(k) || out.length >= size) return;
    seen.add(k);
    out.push(x);
  };
  trending.slice(0, 4).forEach(add);
  // Leave room for up to three clubs; events fill the rest.
  const evStop = size - Math.min(3, clubs.length);
  for (const e of events) if (out.length < evStop) add(e);
  clubs.forEach(add);
  events.forEach(add);
  return out;
}

export async function popularSearches(trending: { q: string; kind: string; searches: number }[] = [], now = Date.now()): Promise<PopularItem[]> {
  const [events, clubs] = await Promise.all([eventItems(now), clubItems(now)]);
  const items = mergePopular(trendingItems(trending), events, clubs);
  // A sail number shows off boat search; keep one if nothing else is a sail number.
  if (items.length && !items.some((i) => i.kind === "Sail number")) {
    items[items.length - 1] = {
      label: "22179",
      href: `/search?${new URLSearchParams({ q: "22179", type: "boats", via: "popular" })}`,
      kind: "Sail number",
      detail: "Every sailor who raced this number",
    };
  }
  return items;
}
