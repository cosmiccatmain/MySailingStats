// Fleet levels within a regatta, aware of the boat class: Optimist regattas
// split into Championship / Red-White-Blue / Green fleets, while other classes
// use Gold-Silver splits and novice fleets. Green and Red/White/Blue labels are
// only ever used for Optimists.

import { classOf } from "./classes";

/** Novice / beginner fleets: "Green" in Optimists, "Novice", "Beginner", "C fleet" elsewhere. */
const NOVICE = /\b(green|novice|beginner|learn to race|intro|super green)\b/i;

export const isGreenFleet = (fleet: string, regatta = "") => NOVICE.test(fleet) && classOf(fleet, regatta) === "optimist";
export const isNoviceFleet = (fleet: string) => NOVICE.test(fleet);

export const isOptiFleet = (fleet: string, regatta = "") => classOf(fleet, regatta) === "optimist";

/**
 * Level of competition, strongest first. Championship fleets (USODA champ,
 * Gold/Silver, girls, trials) > Red/White/Blue club fleets (Optimist only)
 * > Open > Green / novice fleets.
 */
export type Tier = "champ" | "rwb" | "open" | "green";

export const TIERS: Tier[] = ["champ", "rwb", "open", "green"];

/** Generic labels, for charts mixing classes. Use `tierLabel` for one fleet. */
export const TIER_LABEL: Record<Tier, string> = {
  champ: "Championship",
  rwb: "Red/White/Blue",
  open: "Open",
  green: "Green / novice",
};

/**
 * Fixed per tier, never re-ordered by filters. The three categorical slots
 * validate for colour-vision deficiency in both themes; "Open" is a neutral
 * catch-all. Marker shape is the secondary encoding.
 */
export const TIER_COLOR: Record<Tier, string> = {
  champ: "var(--series-1)",
  rwb: "var(--series-2)",
  open: "var(--series-neutral)",
  green: "var(--series-3)",
};

export const TIER_SHAPE: Record<Tier, "circle" | "diamond" | "square" | "triangle"> = {
  champ: "circle",
  rwb: "diamond",
  open: "square",
  green: "triangle",
};

export function fleetTier(fleet: string, regatta = ""): Tier {
  const cls = classOf(fleet, regatta);
  const opti = cls === "optimist";
  // School regattas have no fleet splits: championships and nationals are the top level.
  if (cls === "high-school" || cls === "college") return /champ|national|mallory|baker|cressy|great oaks|bemis|smythe|sears/i.test(regatta) ? "champ" : "open";
  if (NOVICE.test(fleet)) return "green";
  if (/champ|\bgold\b|\bsilver\b|\bbronze\b|\bemerald\b|girls|trials|national|\bworlds?\b/i.test(fleet)) return "champ";
  if (opti && /\brwb\b|\bred\b|\bwhite\b|\bblue\b/i.test(fleet)) return "rwb";
  return "open";
}

/** The label for one fleet's level: "Green" only for Optimists, "Novice" for other classes. */
export function tierLabel(fleet: string, regatta = ""): string {
  const t = fleetTier(fleet, regatta);
  if (t === "green") return classOf(fleet, regatta) === "optimist" ? "Green" : "Novice";
  return TIER_LABEL[t];
}

/** Labels for a set of fleets: "Green" if they're all Optimist, "Novice" if none are, both otherwise. */
export function noviceLabel(fleets: { fleet: string; name?: string }[]): string {
  const novice = fleets.filter((f) => NOVICE.test(f.fleet));
  const opti = novice.filter((f) => classOf(f.fleet, f.name ?? "") === "optimist").length;
  if (!novice.length || opti === novice.length) return "Green fleet";
  return opti ? "Green and novice fleets" : "novice fleets";
}
