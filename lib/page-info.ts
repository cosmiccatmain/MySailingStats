// Server-side lookups for regatta and club pages: their titles, descriptions,
// preview images and structured data. Cached for an hour, and never allowed to
// hold a page up: if Clubspot is slow they return null and the browser loads the details itself.

import { unstable_cache } from "next/cache";
import { cache } from "react";
import { clubInfo, regattaInfo, type ClubInfo, type RegattaInfo } from "./clubspot";

const ID = /^[A-Za-z0-9]{6,20}$/;
const LIMIT_MS = 4000;

const within = <T,>(p: Promise<T>): Promise<T | null> =>
  Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), LIMIT_MS))]).catch(() => null);

const storedRegatta = unstable_cache((id: string) => regattaInfo(id), ["regatta-info-v1"], { revalidate: 3600 });
const storedClub = unstable_cache((id: string) => clubInfo(id), ["club-info-v1"], { revalidate: 3600 });

export const getRegattaInfo = cache((id: string): Promise<RegattaInfo | null> => (ID.test(id) ? within(storedRegatta(id)) : Promise.resolve(null)));
export const getClubInfo = cache((id: string): Promise<ClubInfo | null> => (ID.test(id) ? within(storedClub(id)) : Promise.resolve(null)));

/** "November 26, 2026". Clubspot dates are read in UTC so the server and preview images agree. */
export const longDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "";

export function describeRegatta(info: RegattaInfo): string {
  const parts = [`Race-by-race results for the ${info.name}`];
  const when = longDate(info.date);
  if (when) parts.push(when);
  if (info.club?.name) parts.push(`hosted by ${info.club.name}${info.club.location ? ` in ${info.club.location}` : ""}`);
  const fleets = info.classes.map((c) => c.name).slice(0, 4);
  const fleetText = fleets.length ? ` Fleets: ${fleets.join(", ")}${info.classes.length > 4 ? " and more" : ""}.` : "";
  return `${parts.join(", ")}.${fleetText} Every sailor, every race, throwouts and club standings. Free, no sign-in.`;
}

// Clubspot keeps template, practice and clinic entries alongside real regattas.
const PLACEHOLDER = /template|\(test\)|\btest\b|training|clinic|coaching|practice/i;

/** A club's real regattas, leaving out templates, clinics and practice sessions. */
export const realRegattas = (club: ClubInfo) => club.regattas.filter((r) => r.name && !PLACEHOLDER.test(r.name));

export function describeClub(club: ClubInfo): string {
  const now = new Date().toISOString();
  const recent = realRegattas(club)
    .filter((r) => (r.date ?? "") < now)
    .slice(0, 3)
    .map((r) => r.name.trim());
  const where = club.location ? ` in ${club.location}` : "";
  return `Results and race-by-race history for every regatta hosted by ${club.name}${where}${
    recent.length ? `, including ${recent.join(", ")}` : ""
  }. Free, no sign-in.`;
}
