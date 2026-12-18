import { quickStats } from "@/lib/quickstats";

export const maxDuration = 30;

// GET /api/quick?name=First+Last — headline stats for a sailor, for the search results page.
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const name = sp.get("name")?.trim() ?? "";
  const aka = sp.getAll("aka").map((a) => a.trim().slice(0, 80)).filter(Boolean).slice(0, 5);
  if (name.split(/\s+/).length < 2 || name.length > 80) return Response.json({ error: "full name required" }, { status: 400 });
  try {
    return Response.json(await quickStats(name, aka), {
      headers: { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=86400" },
    });
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 502 });
  }
}
