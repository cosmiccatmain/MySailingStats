import { cleanClaim, type ClaimInput } from "@/lib/claims";
import { currentUser } from "@/lib/supabase/server";

// POST /api/account/claims: ask to manage a sailor's profile. Reviewed by an admin.
export async function POST(req: Request) {
  const { sb, user } = await currentUser();
  if (!sb) return Response.json({ error: "Accounts aren't switched on yet." }, { status: 503 });
  if (!user) return Response.json({ error: "Sign in to claim a profile." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as Partial<ClaimInput>;
  const claim = cleanClaim(body);
  if ("error" in claim) return Response.json(claim, { status: 400 });
  // submit_claim sends it to the club's membership admins if the club has a team plan, else to site admins.
  const { data, error } = await sb
    .rpc("submit_claim", {
      p_sailor_key: claim.sailor_key,
      p_sailor_name: claim.sailor_name,
      p_relationship: claim.relationship,
      p_sail_number: claim.sail_number ?? "",
      p_team: claim.home_club ?? "",
      p_team_key: claim.team_key,
      p_techscore_slug: claim.techscore_slug,
      p_evidence: claim.evidence,
    })
    .single();
  if (error) {
    if (error.code === "23505") return Response.json({ error: "You've already claimed this sailor. See your account for its status." }, { status: 409 });
    return Response.json({ error: error.message }, { status: 400 });
  }
  return Response.json(data, { status: 201 });
}
