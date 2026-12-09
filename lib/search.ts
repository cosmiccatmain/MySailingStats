// Global sailing search: sailors, coaches, regattas, clubs and boats across
// Clubspot (usoda.org and thousands of club sites worldwide) plus Regatta
// Network's event calendar. Every query here hits an index on Clubspot except
// sail-number / boat-name lookups, which are slower and capped by a timeout.

import { clubKey, isAbbreviation } from "./clubs";
import { escapeRe, parse, titleCase } from "./clubspot";
import { searchRegattaNetwork } from "./regattanetwork";
import { normalize } from "./standings";
import { compact, distance, identityKey, nameSplits, nicknameOf, sameSailorBySail, sameSurname, surnameVariants, type Split } from "./names";
import type { LevelId } from "./search-levels";

import type { SearchType } from "./search-types";
export { SEARCH_TYPES, type SearchType } from "./search-types";

export type SailorHit = {
  name: string;
  regattas: number;
  clubs: string[];
  sail: string;
  lastRegatta: string;
  lastDate: string;
  classes: string[];
  coach: boolean;
  /** How the name relates to the query: the person searched for, a near-miss, a similar first name, or just the same surname. */
  match: "exact" | "close" | "similar" | "surname";
  /** Other ways this sailor's name was registered (the deeper search levels merge them). */
  aka?: string[];
};
export type RegattaHit = {
  id: string;
  name: string;
  date: string | null;
  club: string;
  location: string;
  source: "Clubspot" | "Regatta Network";
  url: string;
  external: boolean;
};
export type ClubHit = { id: string; name: string; location: string; url: string; match: "name" | "initials" };
// One boat = one sailor racing one sail number; their regattas are rolled up rather than listed.
export type BoatHit = {
  boat: string;
  sail: string;
  sailor: string;
  regatta: string; // most recent regatta
  regattaId: string;
  date: string; // most recent regatta date
  firstDate: string;
  regattas: number;
};

export type SearchResults = {
  q: string;
  /** The search level that answered (after Auto's choice and any step up). */
  level: LevelId;
  fast: boolean;
  /** The sailor the query names (exact full name, or the closest spelling). */
  best: SailorHit | null;
  sailors: SailorHit[];
  coaches: SailorHit[];
  regattas: RegattaHit[];
  clubs: ClubHit[];
  boats: BoatHit[];
  sources: { name: string; ok: boolean }[];
  tookMs: number;
};

type Ptr = { objectId: string };
const within = <T,>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
  Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]).catch(() => fallback);

function words(q: string): string[] {
  return normalize(q)
    .split(" ")
    .filter((w) => w.length >= 2)
    .slice(0, 5);
}

// ---------- people ----------

type RegRow = {
  objectId: string;
  firstName?: string;
  lastName?: string;
  sailNumber?: string | number;
  boatName?: string;
  regattaObject?: Ptr & { name?: string; startDate?: { iso: string }; clubObject?: Ptr & { name?: string } };
  boatClassObject?: Ptr & { name?: string; scoring?: { method?: string } };
};
const REG_KEYS = [
  "firstName", "lastName", "sailNumber", "boatName",
  "regattaObject.name", "regattaObject.startDate", "regattaObject.clubObject.name",
  "boatClassObject.name", "boatClassObject.scoring",
].join(",");
const REG_INCLUDE = "regattaObject,regattaObject.clubObject,boatClassObject";

async function registrations(where: Record<string, unknown>, limit = 400): Promise<RegRow[]> {
  const r = await parse<{ results?: RegRow[] }>("classes/registrations", {
    _method: "GET",
    where: { ...where, regattaObject: { $exists: true } },
    include: REG_INCLUDE,
    keys: REG_KEYS,
    limit,
  });
  return r.results ?? [];
}

const SAIL_LIKE = /^[a-z]{0,3}\s?\d{2,6}$/i;

// Registrations that aren't a sailor racing a boat.
const NON_RACING = /coach|spectator|withdrawn|removed|parent|volunteer|support boat/i;
const isCoachClass = (row: RegRow) => /coach/i.test(row.boatClassObject?.name ?? "");

/** A sailor while results are being gathered: sets are rolled up into a SailorHit at the end. */
type Person = Omit<SailorHit, "regattas" | "clubs" | "classes" | "aka"> & {
  first: string;
  last: string;
  regattaIds: Set<string>;
  clubSet: Set<string>;
  classSet: Set<string>;
  sails: Set<string>;
  spellings: Set<string>;
};

function groupPeople(rows: RegRow[]): Person[] {
  const people = new Map<string, Person>();
  for (const r of rows) {
    const name = `${r.firstName ?? ""} ${r.lastName ?? ""}`.replace(/\s+/g, " ").trim();
    if (!name || !r.regattaObject?.startDate) continue;
    const key = normalize(name);
    const p: Person = people.get(key) ?? {
      name,
      first: (r.firstName ?? "").trim(),
      last: (r.lastName ?? "").trim(),
      sail: "",
      lastRegatta: "",
      lastDate: "",
      coach: false,
      match: "surname",
      regattaIds: new Set(),
      clubSet: new Set(),
      classSet: new Set(),
      sails: new Set(),
      spellings: new Set([name]),
    };
    p.regattaIds.add(r.regattaObject.objectId);
    if (r.regattaObject.clubObject?.name) p.clubSet.add(r.regattaObject.clubObject.name);
    if (r.boatClassObject?.name) p.classSet.add(r.boatClassObject.name.trim());
    if (r.sailNumber != null && String(r.sailNumber).trim()) p.sails.add(String(r.sailNumber).trim().toUpperCase());
    if (isCoachClass(r)) p.coach = true;
    const date = r.regattaObject.startDate.iso;
    if (date > p.lastDate) {
      p.lastDate = date;
      p.lastRegatta = r.regattaObject.name ?? "";
      if (r.sailNumber) p.sail = String(r.sailNumber);
      p.name = name;
      p.first = (r.firstName ?? "").trim();
      p.last = (r.lastName ?? "").trim();
    }
    people.set(key, p);
  }
  return [...people.values()];
}

/** Fold `b` into `a`: one sailor written two ways. */
function absorb(a: Person, b: Person) {
  for (const x of b.regattaIds) a.regattaIds.add(x);
  for (const x of b.clubSet) a.clubSet.add(x);
  for (const x of b.classSet) a.classSet.add(x);
  for (const x of b.sails) a.sails.add(x);
  for (const x of b.spellings) a.spellings.add(x);
  a.coach ||= b.coach;
  if (b.lastDate > a.lastDate) {
    a.lastDate = b.lastDate;
    a.lastRegatta = b.lastRegatta;
    if (b.sail) a.sail = b.sail;
  }
}

const shares = (a: Set<string>, b: Set<string>) => [...a].some((x) => b.has(x));

/** Spellings of one sailor (same two names in any order) that share a sail number or club. */
function mergeSpellings(people: Person[]): Person[] {
  const byKey = new Map<string, Person[]>();
  for (const p of people) {
    const k = identityKey(p.first, p.last);
    byKey.set(k, [...(byKey.get(k) ?? []), p]);
  }
  const gone = new Set<Person>();
  for (const group of byKey.values()) {
    if (group.length < 2) continue;
    group.sort((a, b) => b.regattaIds.size - a.regattaIds.size);
    for (let i = 0; i < group.length; i++) {
      const a = group[i];
      if (gone.has(a)) continue;
      for (const b of group.slice(i + 1)) {
        if (gone.has(b)) continue;
        if (shares(a.sails, b.sails) || shares(a.clubSet, b.clubSet)) {
          absorb(a, b);
          gone.add(b);
        }
      }
    }
  }
  return people.filter((p) => !gone.has(p));
}

const finish = ({ regattaIds, clubSet, classSet, sails: _s, spellings, first: _f, last: _l, ...p }: Person): SailorHit => ({
  ...p,
  regattas: regattaIds.size,
  clubs: [...clubSet].slice(0, 4),
  classes: [...classSet].slice(0, 6),
  ...(spellings.size > 1 ? { aka: [...spellings].filter((n) => n !== p.name).slice(0, 6) } : {}),
});

const RANK = { exact: 0, close: 1, similar: 2, surname: 3 } as const;

/** How a sailor's registered name relates to one reading of the query. */
function grade(p: Person, s: Split, level: LevelId): SailorHit["match"] | null {
  const pl = normalize(p.last);
  const wl = normalize(s.last);
  const deep = level === "gale" || level === "storm";
  const lastOk = sameSurname(p.last, s.last) || pl.endsWith(` ${wl}`) || (deep && pl.startsWith(`${wl} `));
  if (!lastOk) return null;
  if (!s.first) return "surname";
  const pf = compact(p.first);
  const wf = compact(s.first);
  if (!pf) return "surname";
  if (pf === wf) return "exact";
  if (deep && nicknameOf(pf, wf)) return "close";
  if (pf.startsWith(wf) || wf.startsWith(pf)) return "similar";
  if (level !== "breeze" && wf.length >= 4 && distance(pf, wf) <= (wf.length >= (deep ? 6 : 7) ? 2 : 1)) return "close";
  return "surname";
}

async function searchPeople(q: string, level: LevelId, fast: boolean): Promise<Person[]> {
  if (!q.trim() || /^\d+$/.test(q.trim())) return [];
  const deep = level === "gale" || level === "storm";
  const max = level === "storm";
  const { splits } = nameSplits(q, deep, max);
  if (!splits.length) return [];
  const big = max ? 1000 : 400;

  const lookups = (s: Split): Promise<RegRow[]>[] => {
    const variants = surnameVariants(s.last, deep);
    const firstToken = s.first.split(/[\s-]+/)[0] ?? "";
    const prefix = firstToken.slice(0, deep ? 2 : 3);
    const named = s.first
      ? registrations({ lastName: { $in: variants }, firstName: { $regex: `^${escapeRe(prefix)}`, $options: "i" } }, 600)
      : Promise.resolve([] as RegRow[]);
    if (level === "breeze") return [s.first ? named : registrations({ lastName: { $in: variants } }, 200)];
    return [
      // The person themselves: never crowded out by a common surname's other registrations.
      named,
      registrations({ lastName: { $in: variants } }, big),
      registrations({ lastName: { $regex: `^${escapeRe(titleCase(s.last.toLowerCase()))}` } }, max ? 400 : 200),
    ];
  };
  const safe = (p: Promise<RegRow[]>) => p.catch(() => [] as RegRow[]);
  const [main, ...more] = splits;
  let rows: RegRow[];
  if (fast || !more.length) {
    // Fast: every reading of the name is looked up at once.
    rows = (await Promise.all(splits.flatMap(lookups).map(safe))).flat();
  } else {
    // Normal: the name as typed first, then the other readings (gentler on Clubspot).
    rows = (await Promise.all(lookups(main).map(safe))).flat();
    rows.push(...(await Promise.all(more.flatMap(lookups).map(safe))).flat());
  }
  const seen = new Set<string>();
  rows = rows.filter((r) => !seen.has(r.objectId) && !!seen.add(r.objectId));
  let people = groupPeople(rows);
  if (deep) people = mergeSpellings(people);

  for (const p of people) {
    let best: SailorHit["match"] = "surname";
    for (const s of splits) {
      const g = grade(p, s, level);
      if (g && RANK[g] < RANK[best]) best = g;
    }
    p.match = best;
  }
  people.sort((a, b) => RANK[a.match] - RANK[b.match] || b.regattaIds.size - a.regattaIds.size || b.lastDate.localeCompare(a.lastDate));

  // Storm: look up the top match's sail numbers for registrations under other spellings.
  if (max) {
    const top = people.find((p) => p.match === "exact" || p.match === "close");
    if (top?.sails.size) {
      const sails = [...top.sails].slice(0, 3);
      const byNumber = await Promise.all(
        sails.flatMap((v) => [v, ...(/^\d+$/.test(v) ? [Number(v)] : [])]).map((v) =>
          parse<{ results?: RegRow[] }>("classes/registrations", { _method: "GET", where: { sailNumber: v }, include: REG_INCLUDE, keys: REG_KEYS, limit: 80 }).then(
            (r) => r.results ?? [],
            () => [] as RegRow[],
          ),
        ),
      );
      const others = groupPeople(byNumber.flat().filter((r) => !seen.has(r.objectId)));
      for (const o of others) {
        if (normalize(o.name) === normalize(top.name)) {
          absorb(top, o);
          continue;
        }
        if (!sameSailorBySail(top, o)) continue;
        const twin = people.find((p) => p !== top && normalize(p.name) === normalize(o.name));
        if (twin) {
          absorb(top, twin);
          people = people.filter((p) => p !== twin);
        }
        absorb(top, o);
      }
    }
  }
  return people.slice(0, 40);
}

// ---------- boats ----------

async function searchBoats(q: string): Promise<BoatHit[]> {
  const t = q.trim();
  if (!t) return [];
  const sailLike = SAIL_LIKE.test(t);
  // sailNumber and boatName aren't indexed on Clubspot: $in / $exists force a full scan (10s+), while a
  // plain equality with a small limit stops as soon as it has enough matches. So run one query per variant.
  const variants = sailLike
    ? [...new Set([t.replace(/^[a-z]+\s?/i, ""), t.toUpperCase().replace(/\s+/g, "")])]
    : [...new Set([t, titleCase(t.toLowerCase())])];
  const field = sailLike ? "sailNumber" : "boatName";
  const batches = await Promise.all(
    variants.map((v) =>
      parse<{ results?: RegRow[] }>("classes/registrations", {
        _method: "GET",
        where: { [field]: v },
        include: REG_INCLUDE,
        keys: REG_KEYS,
        limit: 60,
      }).then((r) => r.results ?? [], () => [] as RegRow[]),
    ),
  );
  const seen = new Set<string>();
  const rows = batches
    .flat()
    .filter((r) => !seen.has(r.objectId) && !!seen.add(r.objectId))
    .filter((r) => r.regattaObject?.startDate && !NON_RACING.test(r.boatClassObject?.name ?? ""))
    .sort((a, b) => b.regattaObject!.startDate!.iso.localeCompare(a.regattaObject!.startDate!.iso));
  const boats = new Map<string, BoatHit & { ids: Set<string> }>();
  for (const r of rows) {
    const sailor = `${r.firstName ?? ""} ${r.lastName ?? ""}`.replace(/\s+/g, " ").trim();
    const sail = r.sailNumber != null ? String(r.sailNumber).trim() : "";
    const key = `${normalize(sailor)}|${sail.toUpperCase()}`;
    const regattaId = r.regattaObject!.objectId;
    const date = r.regattaObject!.startDate!.iso;
    let b = boats.get(key);
    if (!b) {
      b = { boat: r.boatName || "", sail, sailor, regatta: r.regattaObject?.name ?? "", regattaId, date, firstDate: date, regattas: 0, ids: new Set() };
      boats.set(key, b);
    }
    if (!b.boat && r.boatName) b.boat = r.boatName;
    if (b.ids.has(regattaId)) continue; // same regatta entered in two fleets
    b.ids.add(regattaId);
    b.regattas++;
    b.firstDate = date;
  }
  return [...boats.values()]
    .map(({ ids: _ids, ...b }) => b)
    .sort((a, b) => b.regattas - a.regattas || b.date.localeCompare(a.date))
    .slice(0, 30);
}

// ---------- regattas & clubs ----------

type RegattaRow = Ptr & {
  name?: string;
  startDate?: { iso: string };
  archived?: boolean;
  location?: { name?: string; city?: string; state?: string } | string;
  clubObject?: Ptr & { name?: string; city?: string; state?: string; country?: string };
};

async function searchClubspotRegattas(tokens: string[]): Promise<RegattaHit[]> {
  if (!tokens.length) return [];
  // Clubspot keywords are word prefixes, so "nationals" misses "National Championship": search the singular.
  const stems = tokens.map((w) => (w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w));
  const r = await parse<{ results?: RegattaRow[] }>("classes/regattas", {
    _method: "GET",
    where: { keywords: { $all: stems }, archived: { $ne: true } },
    include: "clubObject",
    keys: "name,startDate,archived,clubObject.name,clubObject.city,clubObject.state,clubObject.country",
    order: "-startDate",
    limit: 40,
  });
  // Clubs keep placeholder copies ("TEMPLATE | …", "… (Test)") they clone new events from.
  const placeholder = /^\s*template\b|\(test\)/i;
  return (r.results ?? []).filter((g) => !placeholder.test(g.name ?? "")).map((g) => {
    const c = g.clubObject;
    return {
      id: g.objectId,
      name: (g.name ?? "Regatta").trim(),
      date: g.startDate?.iso ?? null,
      club: c?.name ?? "",
      location: [c?.city, c?.state, c?.country && c.country !== "US" && c.country !== "USA" ? c.country : ""].filter(Boolean).join(", "),
      source: "Clubspot" as const,
      url: `/regatta/${g.objectId}`,
      external: false,
    };
  });
}

type ClubRow = Ptr & { name?: string; city?: string; state?: string; country?: string };

// Clubspot no longer lets anyone list or search its clubs directly ("Permission denied
// for action find on class clubs"). Its regatta index still works, and each regatta is
// indexed under its host club's distinctive words and initials ("annapolis", "ayc"),
// though not generic ones like "yacht" or "club". So clubs are found through their regattas.
const CLUB_GENERIC = new Set([
  "yacht", "club", "yc", "sailing", "sail", "association", "assn", "sa", "sc", "boat", "boating", "community", "center", "centre",
  "inc", "the", "of", "and", "at", "junior", "juniors", "youth", "program", "foundation", "team", "racing",
]);
/** The words of a club query that Clubspot's index knows: "Annapolis Yacht Club" → ["annapolis"]. */
export function clubSearchWords(q: string): string[] {
  return normalize(q)
    .split(" ")
    .filter((w) => w.length >= 2 && !CLUB_GENERIC.has(w))
    .slice(0, 4);
}
const initialsOf = (name: string) =>
  normalize(name)
    .split(" ")
    .filter((w) => w && !["of", "the", "and", "at"].includes(w))
    .map((w) => w[0])
    .join("");
// Archived copies and demo sites Clubspot keeps alongside real clubs.
const PLACEHOLDER_CLUB = /^\s*\(old\)|\bdemo\b|\btest\b/i;

async function searchClubs(q: string, quick = false): Promise<ClubHit[]> {
  const words = clubSearchWords(q);
  if (!words.length) return [];
  const r = await parse<{ results?: { clubObject?: ClubRow }[] }>("classes/regattas", {
    _method: "GET",
    where: { keywords: { $all: words } },
    include: "clubObject",
    keys: "clubObject.name,clubObject.city,clubObject.state,clubObject.country",
    order: "-startDate",
    limit: quick ? 150 : 400,
  });
  const clubs = new Map<string, { c: ClubRow; events: number }>();
  for (const g of r.results ?? []) {
    const c = g.clubObject;
    if (!c?.objectId || !c.name || PLACEHOLDER_CLUB.test(c.name)) continue;
    const e = clubs.get(c.objectId);
    if (e) e.events++;
    else clubs.set(c.objectId, { c, events: 1 });
  }
  const want = clubKey(q);
  const abbr = isAbbreviation(q) ? normalize(q) : "";
  const hits: (ClubHit & { events: number })[] = [];
  for (const { c, events } of clubs.values()) {
    const nameWords = normalize(c.name!).split(" ");
    // A name match uses every searched word (or its start: "annap" → Annapolis);
    // initials ("AYC") are only possible matches. Clubs that merely hosted a matching event are left out.
    const named = words.every((w) => nameWords.some((n) => n.startsWith(w)));
    const initials = !!abbr && initialsOf(c.name!) === abbr;
    if (!named && !initials) continue;
    hits.push({
      id: c.objectId,
      name: c.name!.trim(),
      location: [c.city, c.state, c.country && !/^us/i.test(c.country) ? c.country : ""].filter(Boolean).join(", "),
      url: `/club/${c.objectId}`,
      match: named ? "name" : "initials",
      events,
    });
  }
  // Exact name (in any spelling) first, then other name matches by how busy they are, then initials.
  const rank = (h: ClubHit) => (clubKey(h.name) === want ? 0 : h.match === "name" ? 1 : 2);
  return hits
    .sort((a, b) => rank(a) - rank(b) || b.events - a.events)
    .slice(0, 30)
    .map(({ events: _e, ...h }) => h);
}

// ---------- everything ----------

export type SearchOptions = { level?: LevelId; fast?: boolean };

// How long each source may take, by level; Fast halves the wait for slow sources.
const BUDGET: Record<LevelId, number> = { breeze: 7000, gust: 9000, gale: 12000, storm: 16000 };

export async function search(q: string, type: SearchType = "all", opts: SearchOptions = {}): Promise<SearchResults> {
  const t0 = Date.now();
  const level = opts.level ?? "gust";
  const fast = !!opts.fast;
  const budget = fast ? Math.round(BUDGET[level] * 0.6) : BUDGET[level];
  const tokens = words(q);
  const want = (k: SearchType) => type === "all" || type === k;
  const sources: { name: string; ok: boolean }[] = [];
  // Each source reports whether it answered in time; a slow or failing source never blocks the rest.
  const guard = <T,>(name: string, p: Promise<T>, fallback: T, ms = budget): Promise<T> => {
    let done = false;
    return within(
      p.then((v) => {
        done = true;
        sources.push({ name, ok: true });
        return v;
      }),
      ms,
      fallback,
    ).then((v) => {
      if (!done) sources.push({ name, ok: false });
      return v;
    });
  };

  const [people, csRegattas, rnRegattas, clubs, boats] = await Promise.all([
    want("sailors") || want("coaches") ? guard("Clubspot sailors", searchPeople(q, level, fast).then((ps) => ps.map(finish)), [] as SailorHit[]) : [],
    want("regattas") ? guard("Clubspot regattas", searchClubspotRegattas(tokens), [] as RegattaHit[]) : [],
    // Breeze sticks to Clubspot; Regatta Network is a slower outside site.
    want("regattas") && level !== "breeze"
      ? guard(
          "Regatta Network",
          searchRegattaNetwork(tokens).then((events) =>
            events.map(
              (e): RegattaHit => ({
                id: `rn-${e.id}`,
                name: e.name,
                date: e.date,
                club: e.club,
                location: e.state,
                source: "Regatta Network",
                url: e.url,
                external: true,
              }),
            ),
          ),
          [] as RegattaHit[],
          fast ? 4000 : budget,
        )
      : [],
    want("clubs") ? guard("Clubspot clubs", searchClubs(q, level === "breeze"), [] as ClubHit[]) : [],
    // Boat-name / sail-number lookups aren't indexed on Clubspot: cap them.
    // Boat-name lookups are slow on Clubspot (unindexed), so "Everything" only checks sail numbers.
    type === "boats" || (type === "all" && SAIL_LIKE.test(q.trim()))
      ? guard("Clubspot boats", searchBoats(q), [] as BoatHit[], type === "boats" ? budget : Math.min(budget, 6000))
      : [],
  ]);

  const regattas = [...csRegattas, ...rnRegattas].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const racers = people.filter((p) => !p.coach || p.classes.some((c) => !NON_RACING.test(c)));
  // A full name picks out one person; a near-miss spelling is offered only when nobody matches exactly.
  const best = want("sailors") ? (racers.find((p) => p.match === "exact") ?? racers.find((p) => p.match === "close") ?? null) : null;
  return {
    q,
    level,
    fast,
    best,
    sailors: want("sailors") ? racers.filter((p) => p !== best) : [],
    coaches: want("coaches") ? people.filter((p) => p.coach) : [],
    regattas,
    clubs,
    boats,
    sources,
    tookMs: Date.now() - t0,
  };
}
