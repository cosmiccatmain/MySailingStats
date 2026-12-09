// Search levels ("models"): each one looks harder for the person you mean and
// costs more credits. Auto picks a level from how hard the query looks, and Fast
// (the lightning bolt) runs every lookup at once for a quicker answer at 1.5×.
// Shared by the browser (picker, prices) and the server (what each level does).

import type { SearchType } from "./search-types";

export type LevelId = "breeze" | "gust" | "gale" | "storm";
export type LevelChoice = "auto" | LevelId;
export const LEVEL_ORDER: LevelId[] = ["breeze", "gust", "gale", "storm"];

export type Level = { id: LevelId; name: string; effort: string; credits: number; blurb: string; finds: string[] };

export const LEVELS: Record<LevelId, Level> = {
  breeze: {
    id: "breeze",
    name: "Breeze",
    effort: "Quick",
    credits: 50,
    blurb: "Exact names, sail numbers and regatta words.",
    finds: ["Exact name matches", "Sail numbers", "Regattas and clubs on Clubspot"],
  },
  gust: {
    id: "gust",
    name: "Gust",
    effort: "Standard",
    credits: 100,
    blurb: "Close spellings and short first names, across every source.",
    finds: ["Everything in Breeze", "Close spellings (Margo → Margot)", "Short first names (Max → Maxwell)", "Regatta Network events", "Club initials (CYC)"],
  },
  gale: {
    id: "gale",
    name: "Gale",
    effort: "Deep",
    credits: 200,
    blurb: "Surname-first names, accents, hyphens and nicknames. One sailor's spellings become one result.",
    finds: [
      "Everything in Gust",
      "Surname first (Zhou Aixi ↔ Aixi Zhou)",
      "Accents and hyphens (Müller, Smith-Jones)",
      "Nicknames (Will ↔ William, Kate ↔ Katherine)",
      "Spellings of one sailor merged when they share a sail number or club",
    ],
  },
  storm: {
    id: "storm",
    name: "Storm",
    effort: "Max",
    credits: 400,
    blurb: "Chinese characters, split given names and every name a sail number raced under.",
    finds: [
      "Everything in Gale",
      "Chinese characters (周艾希 → Aixi Zhou) and Cyrillic",
      "Split or joined given names (Ai Xi ↔ Aixi)",
      "Sail-number check that finds other spellings",
      "Deeper scans of common surnames",
    ],
  },
};

/** Fast multiplies the price. */
export const FAST_RATE = 1.5;
export const costOf = (level: LevelId, fast: boolean) => Math.round(LEVELS[level].credits * (fast ? FAST_RATE : 1));
export const nextLevel = (l: LevelId): LevelId => LEVEL_ORDER[Math.min(LEVEL_ORDER.indexOf(l) + 1, LEVEL_ORDER.length - 1)];
export const isLevel = (v: unknown): v is LevelId => typeof v === "string" && v in LEVELS;
export const isChoice = (v: unknown): v is LevelChoice => v === "auto" || isLevel(v);

const CJK = /[぀-ヿ㐀-鿿가-힯豈-﫿]/;
const OTHER_SCRIPT = /[Ͱ-ϿЀ-ӿ]/; // Greek, Cyrillic
const SAIL = /^[a-z]{0,4}\s?-?\d{1,7}$/i;
const ACCENTS = /[À-ɏ]/;
export const PARTICLES = new Set(["de", "da", "das", "dos", "del", "della", "di", "du", "van", "von", "der", "den", "ter", "le", "la", "mac", "st", "bin", "ben", "al", "el"]);
/** Common Chinese, Korean and Vietnamese surnames: names that are often written surname first. */
export const EAST_ASIAN_SURNAMES = new Set(
  (
    "zhou wang li zhang liu chen yang huang zhao wu xu sun ma zhu hu guo he lin gao luo zheng liang xie song tang han feng deng cao peng " +
    "zeng xiao tian dong pan yuan cai jiang yu du ye cheng wei su lu ding ren shen yao jin qian qin ouyang situ shangguan zhuge chan " +
    "chow chiu cheung wong leung lau tsang yip kwok ng ho lam fung tse kim park choi jung jeong kang cho yoon jang lim shin seo kwon " +
    "hwang ahn song nguyen tran pham hoang phan vu vo dang bui ngo duong ly"
  ).split(" "),
);

export type Assessment = { level: LevelId; reasons: string[] };

/** How hard a query looks, and the level Auto would use for it. */
export function assess(q: string, type: SearchType = "all"): Assessment {
  const t = q.trim();
  if (!t) return { level: "gust", reasons: [] };
  if (CJK.test(t)) return { level: "storm", reasons: ["Chinese, Japanese or Korean characters"] };
  if (OTHER_SCRIPT.test(t)) return { level: "storm", reasons: ["Cyrillic or Greek letters"] };
  if ((type === "all" || type === "boats") && SAIL.test(t)) return { level: "breeze", reasons: ["a sail number: an exact lookup"] };
  if (type === "regattas" || type === "clubs" || type === "boats") return { level: "gust", reasons: [] };

  const tokens = t.split(/\s+/).filter(Boolean);
  if (tokens.length < 2) return { level: "gust", reasons: [] };
  const lower = tokens.map((w) => w.toLowerCase().replace(/[^a-z]/g, ""));
  const reasons: string[] = [];
  if (tokens.length >= 3) reasons.push("three or more names");
  if (t.replace(/\s+/g, "").length >= 20) reasons.push("a long name");
  if (ACCENTS.test(t)) reasons.push("accented letters");
  if (/[-'’]/.test(t)) reasons.push("a hyphen or apostrophe");
  if (lower.some((w) => PARTICLES.has(w))) reasons.push("a name particle (de, van, von…)");
  if (lower.some((w) => EAST_ASIAN_SURNAMES.has(w))) reasons.push("may be written surname first");
  const level: LevelId = reasons.length >= 2 ? "storm" : reasons.length === 1 ? "gale" : "gust";
  return { level, reasons };
}

/** The level a search runs at, given the picker's choice. */
export const resolveLevel = (choice: LevelChoice, q: string, type: SearchType = "all"): LevelId => (choice === "auto" ? assess(q, type).level : choice);
