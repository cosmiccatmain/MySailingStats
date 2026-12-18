// Builds the sailor-name index (supabase: sailor_entries) from Clubspot's public
// results. Clubspot no longer lets anyone search registrations by name, but each
// regatta's results list every boat's sailors, so we read those regatta by regatta.
//
// Each run (see /api/cron/index-sailors) works within a time budget:
//   1. refreshes regattas from the last few days, whose results are still changing;
//   2. retries a few that failed earlier;
//   3. walks back through older regattas from a saved cursor (the backfill).
// Requests go out a few at a time to stay gentle on Clubspot. No database code
// here: the store is passed in, so the job can be dry-run against memory.

import { parse, parseDate, regattaPointer } from "./parse-api";
import { normalize } from "./standings";

const RESULTS_URL = "https://results.theclubspot.com";
// Clubspot's results pages switch to the v5 scorer for regattas starting after this date.
const V5_CUTOFF = Date.parse("2024-12-31T23:59:59.999Z");

/** Classes that aren't sailors racing a boat (same rule as the search). */
export const NON_RACING_CLASS = /coach|spectator|withdrawn|removed|parent|volunteer|support boat/i;
/** Template, test, clinic and practice entries clubs keep alongside real regattas (same rule as club pages). */
export const PLACEHOLDER_REGATTA = /template|\(test\)|\btest\b|training|clinic|coaching|practice/i;

export type IndexRegatta = { id: string; name: string; start: string; hostClub: string };
export type IndexClass = { id: string; name: string; method: string | null };

/** One sailor in one regatta's results: a row of sailor_entries. */
export type EntryRow = {
  id: string; // registration id, plus ":n" for crew
  registration_id: string;
  role: "skipper" | "crew";
  first_name: string;
  last_name: string;
  sail: string;
  boat_name: string;
  sailor_club: string;
  regatta_name: string;
  regatta_start: string;
  host_club: string;
  class_id: string;
  class_name: string;
  scoring_method: string | null;
};

export type RegattaMeta = { regatta_id: string; regatta_name: string; start_date: string; status?: "skipped" };
export type IndexedState = { at: string; status: string };

export interface IndexStore {
  /** Replace a regatta's entries and record it as read (status indexed / empty, or skipped). */
  replaceRegatta(meta: RegattaMeta, rows: EntryRow[]): Promise<number>;
  /** Record a failed read without touching entries already there. */
  markFailed(meta: RegattaMeta): Promise<void>;
  /** When each of these regattas was last read, and how it went. */
  indexed(ids: string[]): Promise<Map<string, IndexedState>>;
  /** Regattas whose last read failed before `before`, oldest first. */
  failed(before: string, limit: number): Promise<string[]>;
  getState(key: string): Promise<string | null>;
  setState(key: string, value: string): Promise<void>;
}

// ---------- reading Clubspot ----------

type RegattaRow = { objectId: string; name?: string; startDate?: { iso: string }; archived?: boolean; clubObject?: { name?: string } };

const toRegatta = (r: RegattaRow): IndexRegatta | null =>
  r.startDate?.iso && !r.archived
    ? { id: r.objectId, name: (r.name ?? "").trim(), start: r.startDate.iso, hostClub: (r.clubObject?.name ?? "").trim() }
    : null;

const REGATTA_QUERY = { include: "clubObject", keys: "name,startDate,archived,clubObject.name" };

/** Regattas starting within [from, to], newest first (or oldest first). */
export async function listRegattas(from: string, to: string, limit: number, order: "newest" | "oldest" = "newest"): Promise<IndexRegatta[]> {
  const r = await parse<{ results?: RegattaRow[] }>("classes/regattas", {
    _method: "GET",
    where: { startDate: { $gte: parseDate(from), $lte: parseDate(to) }, archived: { $ne: true } },
    ...REGATTA_QUERY,
    order: order === "newest" ? "-startDate" : "startDate",
    limit,
  });
  return (r.results ?? []).map(toRegatta).filter((x): x is IndexRegatta => !!x);
}

export async function regattasById(ids: string[]): Promise<IndexRegatta[]> {
  if (!ids.length) return [];
  const r = await parse<{ results?: RegattaRow[] }>("classes/regattas", {
    _method: "GET",
    where: { objectId: { $in: ids } },
    ...REGATTA_QUERY,
    limit: ids.length,
  });
  return (r.results ?? []).map(toRegatta).filter((x): x is IndexRegatta => !!x);
}

/** A regatta's racing classes (fleets). */
export async function regattaClasses(id: string): Promise<IndexClass[]> {
  const r = await parse<{ results?: { objectId: string; name?: string; scoring?: { method?: string } }[] }>("classes/boatClasses", {
    _method: "GET",
    where: { regattaObject: regattaPointer(id), archived: { $ne: true } },
    keys: "name,scoring",
    limit: 100,
  });
  return (r.results ?? [])
    .map((c) => ({ id: c.objectId, name: (c.name ?? "").trim(), method: c.scoring?.method ?? null }))
    .filter((c) => c.method !== "not_racing" && !NON_RACING_CLASS.test(c.name));
}

type ResultsRegistration = {
  objectId?: string;
  firstName?: string;
  lastName?: string;
  participantNames?: (string | null)[];
  clubName?: string;
  sailNumber?: string | number | null;
  boatName?: string;
};
export type ResultsJson = { scoresByRegistration?: { registrationObject?: ResultsRegistration }[] };

const clean = (s: unknown) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "");

/** "Mary Ann Smith" → first "Mary Ann", last "Smith". */
export function splitName(full: string): { first: string; last: string } {
  const n = clean(full);
  const i = n.lastIndexOf(" ");
  return i < 0 ? { first: "", last: n } : { first: n.slice(0, i), last: n.slice(i + 1) };
}

/** The sailors in one class's results: the skipper of each boat, then any crew named. */
export function entriesFromResults(json: ResultsJson, regatta: IndexRegatta, cls: IndexClass): EntryRow[] {
  const rows: EntryRow[] = [];
  for (const e of json.scoresByRegistration ?? []) {
    const r = e.registrationObject;
    if (!r?.objectId) continue;
    const names = (r.participantNames ?? []).map(clean).filter(Boolean);
    let first = clean(r.firstName);
    let last = clean(r.lastName);
    if (!first && !last && names[0]) ({ first, last } = splitName(names[0]));
    const base = {
      registration_id: r.objectId,
      sail: r.sailNumber != null ? String(r.sailNumber).trim() : "",
      boat_name: clean(r.boatName),
      sailor_club: clean(r.clubName),
      regatta_name: regatta.name,
      regatta_start: regatta.start,
      host_club: regatta.hostClub,
      class_id: cls.id,
      class_name: cls.name,
      scoring_method: cls.method,
    };
    const seen = new Set<string>();
    if (first || last) {
      rows.push({ ...base, id: r.objectId, role: "skipper", first_name: first, last_name: last });
      seen.add(normalize(`${first} ${last}`));
    }
    names.forEach((name, i) => {
      const key = normalize(name);
      if (!key || seen.has(key)) return;
      seen.add(key);
      const split = splitName(name);
      rows.push({ ...base, id: `${r.objectId}:${i + 1}`, role: "crew", first_name: split.first, last_name: split.last });
    });
  }
  return rows;
}

export async function classResults(regatta: IndexRegatta, cls: IndexClass): Promise<ResultsJson> {
  const version = Date.parse(regatta.start) > V5_CUTOFF ? "v5" : "v3";
  const res = await fetch(`${RESULTS_URL}/clubspot-results-${version}/${regatta.id}?boatClassIDs=${cls.id}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Results ${regatta.id}/${cls.id} failed: ${res.status}`);
  const text = await res.text();
  // Classes that were never scored answer with a plain-text message rather than JSON.
  if (!text.trimStart().startsWith("{")) return {};
  return JSON.parse(text) as ResultsJson;
}

/** Everything the index needs from Clubspot for one regatta. Swappable in tests. */
export type Source = {
  listRegattas: typeof listRegattas;
  regattasById: typeof regattasById;
  regattaClasses: typeof regattaClasses;
  classResults: typeof classResults;
};
export const clubspotSource: Source = { listRegattas, regattasById, regattaClasses, classResults };

// ---------- indexing ----------

const meta = (r: IndexRegatta, status?: "skipped"): RegattaMeta => ({
  regatta_id: r.id,
  regatta_name: r.name,
  start_date: r.start,
  ...(status ? { status } : {}),
});

export type RegattaOutcome = "indexed" | "empty" | "skipped" | "failed";

/** Read one regatta's results into the store. */
export async function indexRegatta(r: IndexRegatta, store: IndexStore, src: Source = clubspotSource): Promise<{ outcome: RegattaOutcome; entries: number }> {
  if (PLACEHOLDER_REGATTA.test(r.name)) {
    await store.replaceRegatta(meta(r, "skipped"), []);
    return { outcome: "skipped", entries: 0 };
  }
  try {
    const classes = await src.regattaClasses(r.id);
    const byId = new Map<string, EntryRow>();
    for (const c of classes) {
      for (const row of entriesFromResults(await src.classResults(r, c), r, c)) if (!byId.has(row.id)) byId.set(row.id, row);
    }
    const n = await store.replaceRegatta(meta(r), [...byId.values()]);
    return { outcome: n > 0 ? "indexed" : "empty", entries: n };
  } catch {
    await store.markFailed(meta(r)).catch(() => {});
    return { outcome: "failed", entries: 0 };
  }
}

export type RunOptions = {
  budgetMs: number;
  now?: number;
  concurrency?: number;
  /** Regattas that started this many days ago or later are refreshed every `refreshHours`. */
  recentDays?: number;
  refreshHours?: number;
  /** How far back the backfill goes (ISO date). */
  backfillFloor?: string;
  backfillBatch?: number;
  src?: Source;
  log?: (m: string) => void;
};

export type RunStats = {
  recent: number;
  retried: number;
  backfilled: number;
  entries: number;
  outcomes: Record<RegattaOutcome, number>;
  cursor: string;
  backfillDone: boolean;
  tookMs: number;
};

export const CURSOR_KEY = "backfill_before";
const DAY = 86_400_000;

/** Run `fn` over items, `n` at a time, starting no new item after `deadline`. Returns the items that ran. */
async function pool<T>(items: T[], n: number, deadline: number, fn: (x: T) => Promise<void>): Promise<Set<T>> {
  const ran = new Set<T>();
  let i = 0;
  const worker = async () => {
    while (i < items.length && Date.now() < deadline) {
      const x = items[i++];
      await fn(x);
      ran.add(x);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
  return ran;
}

async function indexedChunked(store: IndexStore, ids: string[]): Promise<Map<string, IndexedState>> {
  const out = new Map<string, IndexedState>();
  for (let i = 0; i < ids.length; i += 150) for (const [k, v] of await store.indexed(ids.slice(i, i + 150))) out.set(k, v);
  return out;
}

export async function runIndexer(store: IndexStore, opts: RunOptions): Promise<RunStats> {
  const started = Date.now();
  const now = opts.now ?? started;
  const deadline = started + opts.budgetMs;
  const n = opts.concurrency ?? 4;
  const src = opts.src ?? clubspotSource;
  const log = opts.log ?? (() => {});
  const recentFrom = new Date(now - (opts.recentDays ?? 10) * DAY).toISOString();
  const floor = opts.backfillFloor ?? "2019-01-01T00:00:00.000Z";
  const stats: RunStats = {
    recent: 0,
    retried: 0,
    backfilled: 0,
    entries: 0,
    outcomes: { indexed: 0, empty: 0, skipped: 0, failed: 0 },
    cursor: "",
    backfillDone: false,
    tookMs: 0,
  };
  const run = async (r: IndexRegatta) => {
    const { outcome, entries } = await indexRegatta(r, store, src);
    stats.outcomes[outcome]++;
    stats.entries += entries;
    log(`${outcome.padEnd(7)} ${String(entries).padStart(4)}  ${r.start.slice(0, 10)}  ${r.name}`);
  };

  // 1. Recent regattas: results keep changing during and just after an event.
  const recent = await src.listRegattas(recentFrom, new Date(now + DAY).toISOString(), 400);
  const seen = await indexedChunked(store, recent.map((r) => r.id));
  const stale = new Date(now - (opts.refreshHours ?? 6) * 3_600_000).toISOString();
  const due = recent.filter((r) => {
    const s = seen.get(r.id);
    return !s || (s.status !== "skipped" && s.at < stale);
  });
  stats.recent = (await pool(due, n, deadline, run)).size;

  // 2. A few regattas that failed at least half a day ago.
  if (Date.now() < deadline) {
    const ids = await store.failed(new Date(now - DAY / 2).toISOString(), 10);
    const retry = await src.regattasById(ids).catch(() => [] as IndexRegatta[]);
    stats.retried = (await pool(retry, n, deadline, run)).size;
  }

  // 3. Backfill, newest to oldest, from the saved cursor.
  let cursor = (await store.getState(CURSOR_KEY)) ?? recentFrom;
  while (Date.now() < deadline && cursor > floor) {
    const batch = await src.listRegattas(floor, cursor, opts.backfillBatch ?? 60);
    if (!batch.length) {
      cursor = floor;
      break;
    }
    const known = await indexedChunked(store, batch.map((r) => r.id));
    const todo = batch.filter((r) => !known.has(r.id));
    const ran = await pool(todo, n, deadline, run);
    stats.backfilled += ran.size;
    // Move the cursor past the newest-first run of regattas that are now done.
    let next = cursor;
    for (const r of batch) {
      if (!known.has(r.id) && !ran.has(r)) break;
      next = r.start;
    }
    const allDone = batch.every((r) => known.has(r.id) || ran.has(r));
    // A full batch sharing one start time would never move the cursor ("$lte" lists it again).
    if (allDone && next >= cursor) next = new Date(Date.parse(cursor) - 1).toISOString();
    if (next !== cursor) {
      cursor = next;
      await store.setState(CURSOR_KEY, cursor);
    }
    if (!allDone) break; // out of time
  }
  if (cursor <= floor) await store.setState(CURSOR_KEY, floor);
  stats.cursor = cursor;
  stats.backfillDone = cursor <= floor;
  stats.tookMs = Date.now() - started;
  return stats;
}

// ---------- an in-memory store (dry runs and tests) ----------

export function memoryStore(): IndexStore & { entries: Map<string, EntryRow & { regatta_id: string }>; regattas: Map<string, IndexedState & Omit<RegattaMeta, "status"> & { entries: number }> } {
  const entries = new Map<string, EntryRow & { regatta_id: string }>();
  const regattas = new Map<string, IndexedState & Omit<RegattaMeta, "status"> & { entries: number }>();
  const state = new Map<string, string>();
  return {
    entries,
    regattas,
    async replaceRegatta(m, rows) {
      for (const [k, v] of entries) if (v.regatta_id === m.regatta_id) entries.delete(k);
      for (const r of rows) entries.set(r.id, { ...r, regatta_id: m.regatta_id });
      regattas.set(m.regatta_id, { regatta_id: m.regatta_id, regatta_name: m.regatta_name, start_date: m.start_date, entries: rows.length, at: new Date().toISOString(), status: m.status ?? (rows.length ? "indexed" : "empty") });
      return rows.length;
    },
    async markFailed(m) {
      const prev = regattas.get(m.regatta_id);
      regattas.set(m.regatta_id, { regatta_id: m.regatta_id, regatta_name: m.regatta_name, start_date: m.start_date, entries: prev?.entries ?? 0, at: new Date().toISOString(), status: "failed" });
    },
    async indexed(ids) {
      return new Map(ids.filter((id) => regattas.has(id)).map((id) => [id, { at: regattas.get(id)!.at, status: regattas.get(id)!.status }]));
    },
    async failed(before, limit) {
      return [...regattas.values()].filter((r) => r.status === "failed" && r.at < before).slice(0, limit).map((r) => r.regatta_id);
    },
    async getState(key) {
      return state.get(key) ?? null;
    },
    async setState(key, value) {
      state.set(key, value);
    },
  };
}
