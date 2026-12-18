// Name handling for the deeper search levels: the ways one sailor's name can be
// written (surname first, accents, hyphens, nicknames, Chinese characters, split
// given names) and when two spellings are the same person.

import { pinyin } from "pinyin-pro";
import { PARTICLES } from "./search-levels";
import { normalize } from "./standings";

/** Letters only, no spaces: "Ai-Xi" and "Ai Xi" and "Aixi" all become "aixi". */
export const compact = (s: string) => normalize(s).replace(/ /g, "");
/** German spellings without umlauts: "Mueller" and "Müller" (→ "muller") match. */
const deumlaut = (s: string) => compact(s).replace(/ue/g, "u").replace(/oe/g, "o").replace(/ae/g, "a");

export function sameSurname(a: string, b: string): boolean {
  const x = compact(a);
  const y = compact(b);
  return !!x && !!y && (x === y || deumlaut(a) === deumlaut(b));
}

const titleWord = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
const title = (s: string) => s.split(/([\s-]+)/).map((p) => (/^[\s-]+$/.test(p) ? p : titleWord(p))).join("");

// ---------- other scripts ----------

const COMPOUND_SURNAMES = ["欧阳", "司马", "上官", "诸葛", "东方", "皇甫", "尉迟", "公孙", "慕容", "令狐", "长孙", "宇文", "司徒", "夏侯", "轩辕", "端木", "独孤", "南宫", "西门"];
const HAN = /[㐀-鿿豈-﫿]/;

/** Chinese characters → { surname, given } in pinyin ("周艾希" → zhou / ai xi). */
export function hanName(q: string): { surname: string; given: string[] } | null {
  const chars = [...q.replace(/\s+/g, "")].filter((c) => HAN.test(c));
  if (chars.length < 2) return null;
  const s = chars.join("");
  const n = COMPOUND_SURNAMES.some((c) => s.startsWith(c)) ? 2 : 1;
  const sy = pinyin(s, { toneType: "none", type: "array", surname: "head" }) as string[];
  return { surname: sy.slice(0, n).join(""), given: sy.slice(n) };
}

const CYRILLIC: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p",
  р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "shch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
  і: "i", ї: "yi", є: "ye", ґ: "g",
};
const GREEK: Record<string, string> = {
  α: "a", β: "v", γ: "g", δ: "d", ε: "e", ζ: "z", η: "i", θ: "th", ι: "i", κ: "k", λ: "l", μ: "m", ν: "n", ξ: "x", ο: "o", π: "p", ρ: "r",
  σ: "s", ς: "s", τ: "t", υ: "y", φ: "f", χ: "ch", ψ: "ps", ω: "o",
};
export function transliterate(q: string): string {
  return [...q.normalize("NFD").replace(/[̀-ͯ]/g, "")]
    .map((c) => {
      const l = c.toLowerCase();
      const m = CYRILLIC[l] ?? GREEK[l];
      if (m == null) return c;
      return c === l ? m : titleWord(m);
    })
    .join("");
}

// ---------- the ways to read a typed name ----------

export type Split = { first: string; last: string; why: "typed" | "surname first" | "last word" | "particle" | "characters" };

/**
 * Ways to split what was typed into a first and last name. "typed" is the plain
 * reading (first word, then the rest); the deeper levels add more.
 */
export function nameSplits(q: string, deep: boolean, max: boolean): { splits: Split[]; latin: string } {
  let latin = q.trim().replace(/\s+/g, " ");
  const splits: Split[] = [];
  if (max) {
    const han = hanName(latin);
    if (han) {
      const given = han.given.join(" ");
      latin = `${title(han.given.join(""))} ${title(han.surname)}`;
      splits.push({ first: given, last: han.surname, why: "characters" });
    } else if (/[Ͱ-ϿЀ-ӿ]/.test(latin)) {
      latin = transliterate(latin);
    }
  }
  const tokens = latin.split(" ").filter(Boolean);
  if (!tokens.length) return { splits, latin };
  if (tokens.length === 1) return { splits: [...splits, { first: "", last: tokens[0], why: "typed" }], latin };
  splits.push({ first: tokens[0], last: tokens.slice(1).join(" "), why: "typed" });
  if (deep) {
    // "Zhou Aixi": the surname written first.
    splits.push({ first: tokens.slice(1).join(" "), last: tokens[0], why: "surname first" });
    // "Juan Pablo Garcia": two given names.
    if (tokens.length >= 3) splits.push({ first: tokens.slice(0, -1).join(" "), last: tokens[tokens.length - 1], why: "last word" });
    // "Anna van der Berg": the surname starts at the particle.
    const p = tokens.findIndex((w, i) => i > 0 && PARTICLES.has(w.toLowerCase()));
    if (p > 0) splits.push({ first: tokens.slice(0, p).join(" "), last: tokens.slice(p).join(" "), why: "particle" });
  }
  const seen = new Set<string>();
  return { splits: splits.filter((s) => !seen.has(`${compact(s.first)}|${compact(s.last)}`) && !!seen.add(`${compact(s.first)}|${compact(s.last)}`)), latin };
}

/** Spellings of a surname to look up (Clubspot matches the stored text exactly). */
export function surnameVariants(last: string, deep: boolean): string[] {
  const base = last.trim();
  const out = new Set<string>([base, title(base), base.toLowerCase(), base.toUpperCase()]);
  if (deep) {
    const plain = base.normalize("NFD").replace(/[̀-ͯ]/g, "");
    const umlaut = base.replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/Ä/g, "Ae").replace(/Ö/g, "Oe").replace(/Ü/g, "Ue").replace(/ß/g, "ss");
    for (const v of [plain, umlaut, base.replace(/-/g, " "), base.replace(/\s+/g, "-"), base.split(/[\s-]/)[0]]) {
      if (v.length < 2) continue;
      out.add(v);
      out.add(title(v));
      out.add(v.toUpperCase());
    }
  }
  return [...out].filter(Boolean).slice(0, 24);
}

// ---------- nicknames ----------

const NICKNAME_GROUPS = [
  "william will bill billy liam willy", "robert rob bob bobby robbie", "richard rich rick ricky dick", "james jim jimmy jamie",
  "john jack johnny jon", "jonathan jon jonny", "michael mike mikey mick", "christopher chris kit", "christian chris", "nicholas nick nicky nico",
  "alexander alex xander sasha", "alexandra alex lexi sasha", "andrew andy drew", "anthony tony", "benjamin ben benji", "daniel dan danny",
  "david dave davey", "edward ed eddie ted ned", "elizabeth liz lizzie beth betsy eliza libby ellie", "katherine kate katie kathy kat cate",
  "catherine kate katie cathy cate", "margaret maggie meg peggy greta", "matthew matt matty", "nathaniel nate nat", "nathan nate",
  "patrick pat paddy", "peter pete", "samuel sam sammy", "samantha sam sammie", "stephen steve stevie", "steven steve stevie",
  "theodore theo ted teddy", "thomas tom tommy", "timothy tim timmy", "victoria vicky tori", "abigail abby abbie", "charlotte charlie lottie",
  "charles charlie chuck", "henry hank harry hal", "harrison harry", "isabella bella izzy isabel", "isabel izzy bella", "josephine josie jo",
  "joseph joe joey", "joshua josh", "lawrence larry laurie", "madeline maddie maddy", "madison maddie maddy", "olivia liv livvy",
  "rebecca becky becca", "susan sue suzy", "zachary zach zack", "gabriel gabe", "gabriella gabby ella", "frederick fred freddie",
  "alexis lexi alex", "sophia sophie", "jacob jake", "maximilian max", "maxwell max", "evelyn evie", "eleanor ellie nora",
  "penelope penny", "dominic dom", "spencer spence", "beatrice bea", "cameron cam", "christina chrissy tina", "jennifer jen jenny",
];
const NICK = new Map<string, Set<string>>();
for (const g of NICKNAME_GROUPS) {
  const names = g.split(" ");
  for (const n of names) {
    const set = NICK.get(n) ?? new Set<string>();
    for (const m of names) set.add(m);
    NICK.set(n, set);
  }
}
export const nicknameOf = (a: string, b: string) => {
  const x = compact(a);
  const y = compact(b);
  return x !== y && !!NICK.get(x)?.has(y);
};

// ---------- one person, many spellings ----------

/** Edit distance, counting a swapped pair of letters as one slip ("Zhou" / "Zhuo", "Margo" / "Margot"). */
export function distance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** The two halves of a name, order ignored: "Zhou / Aixi" and "Ai Xi / Zhou" share "aixi|zhou". */
export const identityKey = (first: string, last: string) => [compact(first), compact(last)].filter(Boolean).sort().join("|");

/**
 * Whether two registrations under one sail number are the same sailor written
 * differently (not a sibling who raced the same boat). Needs a shared surname
 * and a matching given name, or the same name in another order or spelling.
 */
export function sameSailorBySail(a: { first: string; last: string }, b: { first: string; last: string }): boolean {
  if (identityKey(a.first, a.last) === identityKey(b.first, b.last)) return true;
  const af = compact(a.first), bf = compact(b.first);
  const firstOk = !!af && !!bf && (af === bf || af.startsWith(bf) || bf.startsWith(af) || nicknameOf(af, bf) || (Math.min(af.length, bf.length) >= 4 && distance(af, bf) <= 1));
  if (sameSurname(a.last, b.last)) return firstOk;
  // Surname mis-typed on one entry ("Zhou" / "Zhuo"), with the same given name.
  const al = compact(a.last), bl = compact(b.last);
  return af === bf && af.length >= 3 && Math.min(al.length, bl.length) >= 4 && distance(al, bl) <= 1;
}
