// Finding the regattas a sailor raced in. Clubspot made its registrations private
// from 2021 on, so the main source is our own index of the names in every
// regatta's public results (supabase: sailor_entries, filled by
// /api/cron/index-sailors). Clubspot's registrations are still asked too: it
// serves the ones from before 2021, and anything the index hasn't reached yet.
// Rows from both come back in Clubspot's registration shape, so callers group
// and grade them the same way.

import { parse } from "./parse-api";
import { supabaseAdmin } from "./supabase/server";

type Ptr = { objectId: string };

export type RegRow = {
  objectId: string; // registration id; "<registration>:<n>" for crew found in the index
  firstName?: string;
  lastName?: string;
  sailNumber?: string | number;
  boatName?: string;
  status?: string;
  archived?: boolean;
  regattaObject?: Ptr & {
    name?: string;
    startDate?: { iso: string };
    archived?: boolean;
    clubObject?: Ptr & { name?: string };
  };
  boatClassObject?: Ptr & { name?: string; scoring?: { method?: string } };
};

/** What to look up: surnames (any case), a surname prefix, a sail number, or a boat name. */
export type RegFilter =
  | { last: string[]; firstPrefix?: string }
  | { lastPrefix: string }
  | { sail: string }
  | { boat: string };

const REG_KEYS = [
  "firstName", "lastName", "sailNumber", "boatName", "status", "archived",
  "regattaObject.name", "regattaObject.startDate", "regattaObject.archived", "regattaObject.clubObject.name",
  "boatClassObject.name", "boatClassObject.scoring",
].join(",");
const REG_INCLUDE = "regattaObject,regattaObject.clubObject,boatClassObject";

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const unique = <T,>(xs: T[]) => [...new Set(xs)];

/** Clubspot's own registrations (public only before 2021). */
async function clubspotRows(f: RegFilter, limit: number): Promise<RegRow[]> {
  const query = (where: Record<string, unknown>, lim = limit) =>
    parse<{ results?: RegRow[]; error?: string }>("classes/registrations", {
      _method: "GET",
      where: { ...where, regattaObject: { $exists: true } },
      include: REG_INCLUDE,
      keys: REG_KEYS,
      limit: lim,
    }).then((r) => {
      if (r.error) throw new Error(r.error);
      return r.results ?? [];
    });
  if ("last" in f) {
    const where: Record<string, unknown> = { lastName: { $in: unique(f.last) } };
    if (f.firstPrefix) where.firstName = { $regex: `^${escapeRe(f.firstPrefix)}`, $options: "i" };
    return query(where);
  }
  if ("lastPrefix" in f) return query({ lastName: { $regex: `^${escapeRe(f.lastPrefix)}` } });
  // sailNumber and boatName aren't indexed on Clubspot: $in forces a full scan, while a plain
  // equality with a small limit stops early. So one query per variant (numbers are stored both ways).
  const values: unknown[] = "sail" in f ? [f.sail, ...(/^\d+$/.test(f.sail) ? [Number(f.sail)] : [])] : [f.boat];
  const field = "sail" in f ? "sailNumber" : "boatName";
  return (await Promise.all(values.map((v) => query({ [field]: v })))).flat();
}

type EntryRow = {
  id: string;
  first_name: string;
  last_name: string;
  sail: string;
  boat_name: string;
  regatta_id: string;
  regatta_name: string;
  regatta_start: string;
  host_club: string;
  class_id: string;
  class_name: string;
  scoring_method: string | null;
};
const ENTRY_COLS = "id,first_name,last_name,sail,boat_name,regatta_id,regatta_name,regatta_start,host_club,class_id,class_name,scoring_method";

// LIKE wildcards (and PostgREST's *) in a typed name would widen the match.
const likePrefix = (s: string) => `${s.toLowerCase().trim().replace(/[%_*\\]/g, "")}%`;

export const sailKey = (s: string) => s.toUpperCase().replace(/\s+/g, "");

export function entryToRow(e: EntryRow): RegRow {
  return {
    objectId: e.id,
    firstName: e.first_name,
    lastName: e.last_name,
    sailNumber: e.sail,
    boatName: e.boat_name,
    status: "confirmed", // everyone in a results sheet raced
    archived: false,
    regattaObject: {
      objectId: e.regatta_id,
      name: e.regatta_name,
      startDate: { iso: new Date(e.regatta_start).toISOString() },
      archived: false,
      clubObject: { objectId: "", name: e.host_club },
    },
    boatClassObject: { objectId: e.class_id, name: e.class_name, scoring: e.scoring_method ? { method: e.scoring_method } : undefined },
  };
}

/** Our sailor index. Null when it isn't set up (no service key, or the table isn't there yet). */
export async function indexRows(f: RegFilter, limit: number): Promise<RegRow[] | null> {
  const sb = supabaseAdmin();
  if (!sb) return null;
  let q = sb.from("sailor_entries").select(ENTRY_COLS);
  if ("last" in f) {
    const names = unique(f.last.map((n) => n.toLowerCase().trim()).filter(Boolean));
    if (!names.length) return [];
    q = q.in("last_lc", names);
    if (f.firstPrefix) q = q.like("first_lc", likePrefix(f.firstPrefix));
  } else if ("lastPrefix" in f) {
    if (!f.lastPrefix.trim()) return [];
    q = q.like("last_lc", likePrefix(f.lastPrefix));
  } else if ("sail" in f) {
    q = q.eq("sail_uc", sailKey(f.sail));
  } else {
    q = q.eq("boat_lc", f.boat.toLowerCase().trim());
  }
  const { data, error } = await q.order("regatta_start", { ascending: false }).limit(limit);
  if (error) {
    console.warn("[sailor index]", error.message);
    return null;
  }
  return (data as EntryRow[]).map(entryToRow);
}

/**
 * Registrations matching the filter, from the index and Clubspot together. The same
 * regatta can come back from both; callers already roll results up by regatta and class.
 */
export async function findRegRows(f: RegFilter, limit: number): Promise<RegRow[]> {
  const [fromIndex, fromClubspot] = await Promise.all([
    indexRows(f, limit).catch(() => null),
    clubspotRows(f, limit).then(
      (rows) => ({ rows, error: null as Error | null }),
      (error: Error) => ({ rows: [] as RegRow[], error }),
    ),
  ]);
  // Without the index, a Clubspot failure is a real failure (the API route reports it).
  if (!fromIndex && fromClubspot.error) throw fromClubspot.error;
  return [...(fromIndex ?? []), ...fromClubspot.rows];
}
