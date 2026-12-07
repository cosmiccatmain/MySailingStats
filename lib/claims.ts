// Profile claims: input checks shared by the claim form and the API.

import { clubKey } from "./clubs";
import { normalize } from "./standings";

export type Relationship = "self" | "parent" | "coach";
export const RELATIONSHIPS: [Relationship, string, string][] = [
  ["self", "This is me", "You are the sailor."],
  ["parent", "I'm their parent or guardian", "You manage the profile for your child."],
  ["coach", "I'm their coach", "Linked to your coaching account; the sailor or a parent can still claim it."],
];

export type ClaimInput = {
  name: string;
  relationship: Relationship;
  sail?: string;
  club?: string;
  techscore?: string;
  evidence?: string;
};

/** A Techscore profile link or slug → its slug ("christopher-small"). */
export function techscoreSlug(v: string | undefined): string | null {
  const t = (v ?? "").trim();
  if (!t) return null;
  const m = /\/sailors\/([a-z0-9-]+)\/?/i.exec(t);
  const slug = (m ? m[1] : t).toLowerCase();
  return /^[a-z0-9-]{1,80}$/.test(slug) ? slug : null;
}

export type CleanClaim = {
  sailor_key: string;
  sailor_name: string;
  relationship: Relationship;
  sail_number: string | null;
  home_club: string | null;
  team_key: string | null;
  techscore_slug: string | null;
  evidence: string | null;
};

/** Validate and tidy a claim, or return what's wrong with it. */
export function cleanClaim(input: Partial<ClaimInput>): CleanClaim | { error: string } {
  const name = (input.name ?? "").replace(/\s+/g, " ").trim();
  const key = normalize(name);
  if (name.length < 3 || !/\s/.test(name) || key.length < 3) return { error: "Enter the sailor's first and last name as it appears in results." };
  if (name.length > 80) return { error: "That name is too long." };
  if (!/^[a-z0-9 ]{2,80}$/.test(key)) return { error: "Use the sailor's name as it appears in results." };
  if (!RELATIONSHIPS.some(([r]) => r === input.relationship)) return { error: "Choose how you're related to this sailor." };
  const sail = (input.sail ?? "").trim().slice(0, 20) || null;
  const club = (input.club ?? "").replace(/\s+/g, " ").trim().slice(0, 120) || null;
  // Verification is by sail number and team.
  if (input.relationship !== "coach" && !sail) return { error: "Enter the sail number this sailor races." };
  if (sail && !/^[A-Za-z]{0,4}\s?-?\d{1,7}$/.test(sail)) return { error: "Sail numbers look like 22179 or USA 22179." };
  if (!club) return { error: "Enter the team or club this sailor races for." };
  const teamKey = clubKey(club);
  if (!/^[a-z0-9 ]{2,120}$/.test(teamKey)) return { error: "Enter the team or club name in letters and numbers." };
  const ts = (input.techscore ?? "").trim();
  const slug = techscoreSlug(ts);
  if (ts && !slug) return { error: "That Techscore link doesn't look right. Paste the link to the sailor's Techscore page, or leave it empty." };
  const evidence = (input.evidence ?? "").trim().slice(0, 1000) || null;
  return { sailor_key: key, sailor_name: name, relationship: input.relationship!, sail_number: sail, home_club: club, team_key: teamKey, techscore_slug: slug, evidence };
}

/** Does what the claimant told us line up with the public results? */
export function compareClaim(
  claim: { sail_number: string | null; home_club: string | null },
  found: { sails: string[]; clubs: string[] },
): { sail: boolean | null; club: boolean | null } {
  const digits = (s: string) => s.replace(/\D+/g, "");
  const sail = claim.sail_number ? found.sails.some((s) => digits(s) && digits(s) === digits(claim.sail_number!)) : null;
  const club = claim.home_club
    ? found.clubs.some((c) => {
        const a = normalize(c).replace(/\b(yacht club|yc|sailing club|sc|sailing association|sa)\b/g, "").trim();
        const b = normalize(claim.home_club!).replace(/\b(yacht club|yc|sailing club|sc|sailing association|sa)\b/g, "").trim();
        return !!a && !!b && (a.includes(b) || b.includes(a));
      })
    : null;
  return { sail: found.sails.length || !claim.sail_number ? sail : null, club: found.clubs.length || !claim.home_club ? club : null };
}
