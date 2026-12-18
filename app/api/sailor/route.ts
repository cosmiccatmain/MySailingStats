import { findRegistrationsAll } from "@/lib/clubspot";

export const maxDuration = 30;

// GET /api/sailor?name=First+Last[&aka=Other+Spelling] — every Clubspot regatta this sailor registered for.
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const name = sp.get("name")?.trim() ?? "";
  const aka = sp.getAll("aka").map((a) => a.trim().slice(0, 80)).filter(Boolean).slice(0, 5);
  if (name.length < 2) return Response.json({ error: "name required" }, { status: 400 });
  try {
    const registrations = await findRegistrationsAll(name, aka);
    return Response.json(
      { registrations },
      { headers: { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=86400" } },
    );
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 502 });
  }
}
