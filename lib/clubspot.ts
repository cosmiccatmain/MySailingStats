// Server-side access to sailing results on Clubspot. usoda.org and most US
// yacht-club regatta sites (local junior regattas included) run on Clubspot;
// their pages render in the browser from Clubspot's public Parse API and
// results service, so we call those directly.

import { parse } from "./parse-api";
import { findRegRows, type RegRow } from "./registrations";
import { computeStandings, normalize, type RawEntry, type Standing } from "./standings";

export { parse };

const RESULTS_URL = "https://results.theclubspot.com";
// Clubspot's results pages switch to the v5 scorer for regattas starting after this date.
const V5_CUTOFF = Date.parse("2024-12-31T23:59:59.999Z");

export type BoatClass = { id: string; name: string; method: string | null };

/** One regatta the sailor registered for, in the class (fleet) they sailed. */
export type Registration = {
  registrationId: string;
  regattaId: string;
  regatta: string;
  date: string; // ISO start date
  club: string;
  url: string;
  classId: string;
  className: string;
  method: string | null;
  sail: string;
};

export const titleCase = (s: string) => s.replace(/(^|[\s'-])(\p{L})/gu, (m) => m.toUpperCase());
export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Every Clubspot regatta this sailor raced in, across all clubs. The last name
 * is matched exactly (any capitalisation, plus a prefix match); the first name
 * is then checked loosely so "Max" finds "Maxwell". Upcoming regattas only come
 * from Clubspot's pre-2021 registrations: results (and so the index) start once racing does.
 */
export async function findRegistrations(fullName: string, when: "past" | "upcoming" = "past"): Promise<Registration[]> {
  const tokens = fullName.trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const first = tokens.length > 1 ? tokens[0] : "";
  const lastCandidates = new Set<string>();
  const rest = tokens.slice(tokens.length > 1 ? 1 : 0).join(" ");
  const lastWord = tokens[tokens.length - 1];
  for (const l of [rest, lastWord]) {
    for (const v of [l, titleCase(l.toLowerCase()), l.toLowerCase(), l.toUpperCase()]) lastCandidates.add(v);
  }

  // Our sailor index (built from public results) plus Clubspot's own registrations, which
  // it still serves for regattas before 2021. Exact surnames and a prefix match run in parallel.
  const [exact, prefix] = await Promise.all([
    findRegRows({ last: [...lastCandidates] }, 1000),
    findRegRows({ lastPrefix: rest }, 1000),
  ]);
  const rows = new Map<string, RegRow>();
  for (const r of [...exact, ...prefix]) rows.set(r.objectId, r);

  const wantFirst = normalize(first);
  const wantLast = normalize(rest);
  const now = Date.now();
  const byKey = new Map<string, Registration & { confirmed: boolean }>();
  for (const r of rows.values()) {
    const rg = r.regattaObject;
    const bc = r.boatClassObject;
    if (!rg?.startDate?.iso || !bc?.objectId || rg.archived || r.archived) continue;
    const start = Date.parse(rg.startDate.iso);
    if (when === "past" ? start > now : start < now - 36 * 3600e3) continue;
    if (bc.scoring?.method === "not_racing") continue;
    const last = normalize(r.lastName ?? "");
    if (last !== wantLast && last !== normalize(lastWord) && !last.startsWith(wantLast)) continue;
    if (wantFirst) {
      const f = normalize(r.firstName ?? "");
      if (!(f.startsWith(wantFirst) || (f.length >= 2 && wantFirst.startsWith(f)))) continue;
    }
    const key = `${rg.objectId}:${bc.objectId}`;
    const confirmed = r.status === "confirmed";
    const prev = byKey.get(key);
    if (prev && (prev.confirmed || !confirmed)) continue;
    byKey.set(key, {
      registrationId: r.objectId.split(":")[0], // crew rows are "<registration>:<n>"
      regattaId: rg.objectId,
      regatta: rg.name ?? "Regatta",
      date: rg.startDate.iso,
      club: rg.clubObject?.name ?? "",
      url: `https://theclubspot.com/regatta/${rg.objectId}/results`,
      classId: bc.objectId,
      className: bc.name ?? "",
      method: bc.scoring?.method ?? null,
      sail: r.sailNumber != null ? String(r.sailNumber) : "",
      confirmed,
    });
  }
  return [...byKey.values()]
    .map(({ confirmed: _c, ...reg }) => reg)
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Registrations under a sailor's name plus other spellings they raced under (found by the deeper search levels). */
export async function findRegistrationsAll(fullName: string, aka: string[] = [], when: "past" | "upcoming" = "past"): Promise<Registration[]> {
  const names = [fullName, ...aka.filter((n) => n.trim().split(/\s+/).length >= 2)].slice(0, 6);
  const lists = await Promise.all(names.map((n, i) => (i === 0 ? findRegistrations(n, when) : findRegistrations(n, when).catch(() => []))));
  const byKey = new Map<string, Registration>();
  for (const r of lists.flat()) if (!byKey.has(`${r.regattaId}:${r.classId}`)) byKey.set(`${r.regattaId}:${r.classId}`, r);
  return [...byKey.values()].sort((a, b) => b.date.localeCompare(a.date));
}

export async function fetchResults(
  regattaId: string,
  boatClass: BoatClass,
  startDate: string,
): Promise<{ standings: Standing[]; raceCount: number }> {
  const version = Date.parse(startDate) > V5_CUTOFF ? "v5" : "v3";
  const res = await fetch(
    `${RESULTS_URL}/clubspot-results-${version}/${regattaId}?boatClassIDs=${boatClass.id}`,
    { cache: "no-store" },
  );
  if (!res.ok) throw new Error(`Results ${regattaId} failed: ${res.status}`);
  const json = (await res.json()) as { scoresByRegistration?: RawEntry[]; races?: unknown[] };
  const standings = computeStandings(json.scoresByRegistration ?? [], boatClass.method ?? undefined);
  const raceCount = Math.max(json.races?.length ?? 0, ...standings.map((s) => s.races.length), 0);
  return { standings, raceCount };
}

export type RegattaInfo = {
  id: string;
  name: string;
  date: string | null;
  endDate: string | null;
  club: { id: string; name: string; location: string } | null;
  classes: BoatClass[];
};

/** A regatta and its racing classes (fleets), for the regatta page. */
export async function regattaInfo(id: string): Promise<RegattaInfo | null> {
  type Row = {
    objectId: string;
    name?: string;
    startDate?: { iso: string };
    endDate?: { iso: string };
    clubObject?: { objectId: string; name?: string; city?: string; state?: string; country?: string };
  };
  type ClassRow = { objectId: string; name: string; scoring?: { method?: string } };
  const ptr = { __type: "Pointer", className: "regattas", objectId: id };
  const [reg, classes] = await Promise.all([
    parse<{ results?: Row[] }>("classes/regattas", {
      _method: "GET",
      where: { objectId: id },
      include: "clubObject",
      keys: "name,startDate,endDate,clubObject.name,clubObject.city,clubObject.state,clubObject.country",
      limit: 1,
    }),
    parse<{ results?: ClassRow[] }>("classes/boatClasses", {
      _method: "GET",
      where: { regattaObject: ptr, archived: false },
      keys: "name,scoring",
      order: "name",
      limit: 100,
    }),
  ]);
  const r = reg.results?.[0];
  if (!r) return null;
  const c = r.clubObject;
  return {
    id: r.objectId,
    name: (r.name ?? "Regatta").trim(),
    date: r.startDate?.iso ?? null,
    endDate: r.endDate?.iso ?? null,
    club: c ? { id: c.objectId, name: c.name ?? "", location: [c.city, c.state].filter(Boolean).join(", ") } : null,
    classes: (classes.results ?? [])
      .filter((x) => x.scoring?.method !== "not_racing")
      .map((x) => ({ id: x.objectId, name: x.name.trim(), method: x.scoring?.method ?? null })),
  };
}

export type ClubInfo = {
  id: string;
  name: string;
  location: string;
  website: string | null;
  regattas: { id: string; name: string; date: string | null }[];
};

/** A club and its regattas on Clubspot, newest first. */
export async function clubInfo(id: string): Promise<ClubInfo | null> {
  type Row = { objectId: string; name?: string; city?: string; state?: string; country?: string; subdomain?: string; customDomain?: string };
  type RegRow = { objectId: string; name?: string; startDate?: { iso: string } };
  const [club, regs] = await Promise.all([
    // Clubspot only allows fetching a club by id now (searching clubs is denied).
    /^[A-Za-z0-9]{5,24}$/.test(id)
      ? parse<Row>(`classes/clubs/${id}`, { _method: "GET", keys: "name,city,state,country,subdomain,customDomain" }).then(
          (row) => ({ results: row?.objectId ? [row] : [] }),
          () => ({ results: [] as Row[] }),
        )
      : Promise.resolve({ results: [] as Row[] }),
    parse<{ results?: RegRow[] }>("classes/regattas", {
      _method: "GET",
      where: { clubObject: { __type: "Pointer", className: "clubs", objectId: id }, archived: { $ne: true } },
      keys: "name,startDate",
      order: "-startDate",
      limit: 100,
    }),
  ]);
  const c = club.results?.[0];
  if (!c) return null;
  const domain = c.customDomain || (c.subdomain && !c.subdomain.includes("/") ? `${c.subdomain}.theclubspot.com` : null);
  return {
    id: c.objectId,
    name: (c.name ?? "Club").trim(),
    location: [c.city, c.state, c.country && !/^us/i.test(c.country) ? c.country : ""].filter(Boolean).join(", "),
    website: domain ? `https://${domain}` : null,
    regattas: (regs.results ?? []).map((r) => ({ id: r.objectId, name: (r.name ?? "Regatta").trim(), date: r.startDate?.iso ?? null })),
  };
}
