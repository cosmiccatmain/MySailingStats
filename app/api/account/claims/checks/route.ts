import { compareClaim } from "@/lib/claims";
import { quickStats } from "@/lib/quickstats";
import { currentUser } from "@/lib/supabase/server";
import { sailorProfile } from "@/lib/techscore";

export const maxDuration = 30;

const within = <T,>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]).catch(() => null);

// GET /api/account/claims/checks?id=…: for whoever reviews a claim, what the
// public results say about this sailor, next to what the claimant told us.
export async function GET(req: Request) {
  const { sb, user } = await currentUser();
  if (!sb || !user) return Response.json({ error: "Sign in" }, { status: 401 });
  const id = new URL(req.url).searchParams.get("id") ?? "";
  // Row-level security already limits this to site admins and the team the claim was sent to.
  const { data: claim } = await sb.from("sailor_claims").select("*").eq("id", id).maybeSingle();
  if (!claim) return Response.json({ error: "Claim not found" }, { status: 404 });
  const [{ data: admin }, { data: teamAdmin }] = await Promise.all([
    sb.rpc("is_admin"),
    claim.org_id ? sb.rpc("is_org_admin", { org: claim.org_id }) : Promise.resolve({ data: false }),
  ]);
  if (!admin && !teamAdmin) return Response.json({ error: "Reviewers only" }, { status: 403 });

  const [stats, ts, others] = await Promise.all([
    within(quickStats(claim.sailor_name), 15000),
    claim.techscore_slug ? within(sailorProfile(claim.techscore_slug, "hs"), 10000) : Promise.resolve(null),
    sb.from("sailor_claims").select("id, relationship, status, created_at").eq("sailor_key", claim.sailor_key).neq("id", claim.id),
  ]);
  const found = { sails: stats?.sail ? [stats.sail] : [], clubs: stats?.club ? [stats.club] : [] };
  return Response.json({
    clubspot: stats ? { regattas: stats.regattas, sail: stats.sail, club: stats.club, first: stats.firstDate, last: stats.lastDate } : null,
    match: compareClaim(claim, found),
    techscore: ts ? { name: ts.name, school: ts.school, year: ts.year, nameMatches: ts.name.toLowerCase() === claim.sailor_name.toLowerCase() } : null,
    others: others.data ?? [],
  });
}
