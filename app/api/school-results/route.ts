import { schoolResults } from "@/lib/techscore";

export const maxDuration = 20;

// GET /api/school-results?name=First+Last — high school and college results from Techscore.
export async function GET(req: Request) {
  const name = new URL(req.url).searchParams.get("name")?.trim() ?? "";
  if (name.length < 3 || name.length > 80) return Response.json({ error: "name required" }, { status: 400 });
  try {
    const results = await schoolResults(name);
    return Response.json({ results }, { headers: { "Cache-Control": "public, s-maxage=21600, stale-while-revalidate=86400" } });
  } catch {
    return Response.json({ results: [] }, { headers: { "Cache-Control": "public, s-maxage=600" } });
  }
}
