import { latestResults, upcomingRegattas } from "@/lib/home";
import { supabaseAdmin } from "@/lib/supabase/server";

export const maxDuration = 45;

// GET /api/feed — the iOS app's Feed: recent Optimist results with winners,
// upcoming regattas, USODA news and posts from people. Cached for 10 minutes.

type FeedItem = {
  id: string;
  kind: "result" | "news" | "post" | "upcoming";
  date: string;
  title: string;
  body?: string;
  source?: string;
  url?: string;
  imageURL?: string;
  regattaId?: string;
  club?: string;
  location?: string;
  author?: { name: string; accountType?: string };
  result?: { winner: string; winnerClub?: string; boats?: number; fleet?: string };
};

const settle = <T,>(p: Promise<T[]>): Promise<T[]> => p.catch(() => []);

/**
 * USODA news. usoda.org runs on Clubspot, whose blog loads through a Parse cloud
 * function in the browser. Wire this to that source (or to a hand-curated table)
 * and the app's News filter fills in; until then it returns nothing.
 */
async function usodaNews(): Promise<FeedItem[]> {
  return [];
}

async function posts(): Promise<FeedItem[]> {
  const sb = supabaseAdmin();
  if (!sb) return [];
  const { data } = await sb
    .from("posts")
    .select("id, author_name, author_type, body, regatta_id, created_at")
    .eq("hidden", false)
    .order("created_at", { ascending: false })
    .limit(50);
  return (data ?? []).map((p) => ({
    id: `post-${p.id}`,
    kind: "post" as const,
    date: p.created_at,
    title: "",
    body: p.body,
    regattaId: p.regatta_id ?? undefined,
    author: { name: p.author_name, accountType: p.author_type },
  }));
}

export async function GET() {
  const [results, upcoming, news, people] = await Promise.all([
    settle(latestResults(10)),
    settle(upcomingRegattas(10)),
    settle(usodaNews()),
    settle(posts()),
  ]);

  const items: FeedItem[] = [
    ...results.map((r) => ({
      id: `result-${r.id}`,
      kind: "result" as const,
      date: r.date,
      title: r.name,
      source: r.club || "Clubspot",
      regattaId: r.id,
      club: r.club || undefined,
      result: { winner: r.winner, winnerClub: r.winnerClub || undefined, boats: r.boats, fleet: r.fleet },
    })),
    ...upcoming.map((u) => ({
      id: `upcoming-${u.id}`,
      kind: "upcoming" as const,
      date: u.date,
      title: u.name,
      regattaId: u.id,
      club: u.club || undefined,
      location: u.location || undefined,
    })),
    ...news,
    ...people,
  ];

  return Response.json(
    { items },
    { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=3600" } },
  );
}
