import type { MetadataRoute } from "next";
import { unstable_cache } from "next/cache";
import { SITE_URL } from "@/lib/brand";
import { parse } from "@/lib/clubspot";

// Every Optimist regatta on Clubspot from the last three years and the next
// three months, plus each host club's page. The list is refreshed once a day;
// a failed refresh isn't kept, so the next request tries again.
export const dynamic = "force-dynamic";

type Row = { objectId: string; name?: string; startDate?: { iso: string }; updatedAt?: string; clubObject?: { objectId: string } };

const PLACEHOLDER = /^\s*template\b|\(test\)|\btest\b|training|clinic|coaching|practice/i;
const DAY = 864e5;

async function fetchRegattas(): Promise<Row[]> {
  const now = Date.now();
  const out: Row[] = [];
  // Clubspot returns at most 1,000 rows a request; page through by date.
  let before = new Date(now + 90 * DAY).toISOString();
  const since = new Date(now - 3 * 365 * DAY).toISOString();
  for (let page = 0; page < 5; page++) {
    const r = await parse<{ results?: Row[] }>("classes/regattas", {
      _method: "GET",
      where: {
        keywords: { $all: ["optimist"] },
        archived: { $ne: true },
        startDate: { $lt: { __type: "Date", iso: before }, $gte: { __type: "Date", iso: since } },
      },
      keys: "name,startDate,updatedAt,clubObject",
      order: "-startDate",
      limit: 1000,
    });
    const rows = r.results ?? [];
    out.push(...rows);
    if (rows.length < 1000) break;
    before = rows[rows.length - 1].startDate?.iso ?? since;
  }
  return out.filter((g) => g.name && g.startDate && !PLACEHOLDER.test(g.name));
}

const regattas = unstable_cache(fetchRegattas, ["sitemap-regattas-v1"], { revalidate: 86400 });

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const entries: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: "hourly", priority: 1 },
    { url: `${SITE_URL}/pricing`, changeFrequency: "monthly", priority: 0.4 },
    { url: `${SITE_URL}/feed`, changeFrequency: "daily", priority: 0.5 },
  ];
  let rows: Row[] = [];
  try {
    rows = await regattas();
  } catch {
    return entries; // Clubspot unreachable: try again on the next rebuild.
  }
  const seen = new Set<string>();
  const clubs = new Map<string, Date>();
  for (const g of rows) {
    if (seen.has(g.objectId)) continue;
    seen.add(g.objectId);
    const start = new Date(g.startDate!.iso);
    const updated = g.updatedAt ? new Date(g.updatedAt) : start;
    const recent = now.getTime() - start.getTime() < 30 * DAY;
    entries.push({
      url: `${SITE_URL}/regatta/${g.objectId}`,
      lastModified: updated,
      changeFrequency: recent ? "daily" : "yearly",
      priority: recent ? 0.9 : 0.6,
    });
    const club = g.clubObject?.objectId;
    if (club && (!clubs.has(club) || clubs.get(club)! < updated)) clubs.set(club, updated);
  }
  for (const [id, updated] of clubs) {
    entries.push({ url: `${SITE_URL}/club/${id}`, lastModified: updated, changeFrequency: "weekly", priority: 0.5 });
  }
  return entries;
}
