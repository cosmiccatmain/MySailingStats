// The boat classes people race, and how to tell which one a fleet is from the
// names clubs give their fleets ("C420 Gold", "Opti Green Fleet", "ILCA 6
// (Radial)", "Melges 15", "PHRF A"…). The list covers the 66 one-design classes
// that show up most on US regatta entry lists (well past the top 50), plus a
// handicap bucket for PHRF/ORC fleets and school sailing from Techscore.
//
// Pure, no imports: used by the browser, the server and the tests.

export type ClassCategory = "youth" | "dinghy" | "skiff" | "board" | "multihull" | "keelboat" | "handicap" | "school";

export type BoatClass = {
  id: string;
  name: string;
  category: ClassCategory;
  /** Matches the class in a fleet name. */
  re: RegExp;
  /** Also trust a match in a regatta's name when the fleet name doesn't say (off for common words like "Star"). */
  inRegattaName?: boolean;
};

const c = (id: string, name: string, category: ClassCategory, re: RegExp, inRegattaName = true): BoatClass => ({ id, name, category, re, inRegattaName });

/** Order matters: the first class that matches wins, so specific names come before general ones. */
export const CLASSES: BoatClass[] = [
  // School sailing scored on Techscore (boats rotate between C420s, FJs and Z420s). Fleet names come from us.
  c("high-school", "High school", "school", /^high school sailing\b/i, false),
  c("college", "College", "school", /^college sailing\b/i, false),
  // Youth and junior trainers
  c("optimist", "Optimist", "youth", /\b(opti|optis|optimists?|0ptimist|iodai?|usoda)\b/i),
  c("420", "420", "youth", /\b(c|i|club|int'?l|international)?[ -]?420s?\b|\bz ?420\b/i),
  c("29er", "29er", "skiff", /\b29 ?er\b/i),
  c("ilca", "ILCA (Laser)", "dinghy", /\b(ilca|laser|radial|4\.7)\b/i),
  c("feva", "RS Feva", "youth", /\bfeva\b/i),
  c("rs-tera", "RS Tera", "youth", /\btera\b/i),
  c("opens-skiff", "O'pen Skiff", "youth", /\bo'?\s?pen ?(skiff|bic)\b|\bopen skiff\b/i),
  c("sabot", "Sabot", "youth", /\b(naples )?sabots?\b/i),
  c("el-toro", "El Toro", "youth", /\bel ?toro\b/i),
  c("sunfish", "Sunfish", "dinghy", /\bsunfish\b/i),
  c("fj", "FJ", "dinghy", /\b(c?fj|flying junior|collegiate fj)\b/i),
  c("techno", "Techno 293", "board", /\btechno\b|\bbic\b/i),
  c("iqfoil", "iQFoil", "board", /\biq ?foil\b/i),
  c("wingfoil", "Wing foil", "board", /\bwing ?foil|\bparawing\b/i),
  c("windsurfer", "Windsurfer", "board", /\bwindsurf(er|ing)?\b/i),
  c("waszp", "WASZP", "skiff", /\bwaszp\b/i),
  c("rs-aero", "RS Aero", "dinghy", /\b(rs )?aero\b/i),
  c("rs-zest", "RS Zest", "youth", /\bzest\b/i),
  c("rs21", "RS21", "keelboat", /\brs ?21\b/i),
  c("melges-15", "Melges 15", "dinghy", /\b(melges ?15|m ?-?15)\b/i),
  c("melges-24", "Melges 24", "keelboat", /\bmelges ?24\b/i),
  c("melges-19", "Melges 19", "keelboat", /\bmelges ?19\b/i),
  // Scows
  c("mc-scow", "MC Scow", "dinghy", /\bmc(\b|[ -]?scow)/i),
  c("e-scow", "E Scow", "keelboat", /\be[ -]?scow\b/i),
  c("c-scow", "C Scow", "dinghy", /\bc[ -]?scow\b/i),
  c("a-scow", "A Scow", "keelboat", /\ba[ -]?scow\b/i),
  c("x-boat", "X Boat", "youth", /\bx[ -]?boats?\b/i),
  // Classic dinghies
  c("snipe", "Snipe", "dinghy", /\bsnipes?\b/i),
  c("lightning", "Lightning", "dinghy", /\blightnings?\b/i, false),
  c("thistle", "Thistle", "dinghy", /\bthistles?\b/i, false),
  c("flying-scot", "Flying Scot", "dinghy", /\b(flying )?scots?\b/i),
  c("lido-14", "Lido 14", "dinghy", /\blido\b/i),
  c("vanguard-15", "Vanguard 15", "dinghy", /\b(vanguard|v) ?15\b/i),
  c("day-sailer", "Day Sailer", "dinghy", /\bday ?sailer\b/i),
  c("butterfly", "Butterfly", "dinghy", /\bbutterfl(y|ies)\b/i, false),
  c("y-flyer", "Y Flyer", "dinghy", /\by[ -]?flyer\b/i),
  c("finn", "Finn", "dinghy", /\bfinns?\b/i, false),
  c("505", "505", "skiff", /\b(505|5o5)\b/i),
  c("470", "470", "dinghy", /\b470\b/i),
  c("int-14", "International 14", "skiff", /\b(international|int'?l) ?14\b|\bi-?14\b/i),
  // Multihulls
  c("hobie", "Hobie Cat", "multihull", /\bhobie\b/i),
  c("nacra", "Nacra", "multihull", /\bnacra\b/i),
  c("f18", "Formula 18", "multihull", /\b(f ?18|formula ?18)\b/i),
  c("a-cat", "A-Class Cat", "multihull", /\ba[ -]?cats?\b/i),
  // Keelboats
  c("j70", "J/70", "keelboat", /\bj ?[/-]? ?70s?\b/i),
  c("j24", "J/24", "keelboat", /\bj ?[/-]? ?24s?\b/i),
  c("j22", "J/22", "keelboat", /\bj ?[/-]? ?22s?\b/i),
  c("j80", "J/80", "keelboat", /\bj ?[/-]? ?80s?\b/i),
  c("j105", "J/105", "keelboat", /\bj ?[/-]? ?105s?\b/i),
  c("vx-one", "VX One", "keelboat", /\bvx ?one\b/i),
  c("viper-640", "Viper 640", "keelboat", /\bviper\b/i),
  c("etchells", "Etchells", "keelboat", /\betchells\b/i),
  c("star", "Star", "keelboat", /^\s*stars?\b|\bstar (class|boat)/i, false),
  c("sonar", "Sonar", "keelboat", /\bsonars?\b/i, false),
  c("ensign", "Ensign", "keelboat", /\bensigns?\b/i, false),
  c("rhodes-19", "Rhodes 19", "keelboat", /\brhodes ?19\b/i),
  c("shields", "Shields", "keelboat", /\bshields\b/i, false),
  c("harbor-20", "Harbor 20", "keelboat", /\bharbor ?20\b/i),
  c("ideal-18", "Ideal 18", "keelboat", /\bideal ?18\b/i),
  c("2.4mr", "2.4mR", "keelboat", /\b2\.4 ?(m|mr|metre|meter)?\b/i),
  c("dragon", "Dragon", "keelboat", /\bdragons?\b/i, false),
  c("ido", "International One Design", "keelboat", /\b(international one design|iod)\b/i),
  c("santana-22", "Santana 22", "keelboat", /\bsantana ?22\b/i),
  c("ultimate-20", "Ultimate 20", "keelboat", /\bultimate ?20\b/i),
  c("cal-20", "Cal 20", "keelboat", /\bcal ?20\b/i),
  c("shark-24", "Shark 24", "keelboat", /\bshark( ?24)?\b/i, false),
  // Handicap racing: not one class, but a lot of racing happens there.
  c("handicap", "Handicap (PHRF/ORC)", "handicap", /\b(phrf|orc|portsmouth|jam|cruising|non[ -]?spin(naker)?|spinnaker|csa|mwphrf|sghf|irc)\b/i, false),
];

export const CLASS_BY_ID: Record<string, BoatClass> = Object.fromEntries(CLASSES.map((x) => [x.id, x]));
export const OTHER = "other";
export const className = (id: string) => CLASS_BY_ID[id]?.name ?? "Other boats";

/** Opti-style colour fleets ("Red/White/Blue", "Green") mean an Optimist regatta when no class is named. */
const OPTI_FLEET_WORDS = /\b(rwb|red|white|blue|green|super green|champ(ionship)?)\b/i;
const NOT_RACING = /\b(coach|coaches|spectator|support|instructor|rc|race committee|withdraw|withdrawn|withdrew|test|volunteer|chase boat|mark boat)\b/i;

/** Coach, spectator and withdrawn "classes" that aren't racing. */
export const isNotRacing = (fleet: string) => NOT_RACING.test(fleet);

/**
 * Which class a fleet is. The fleet's own name decides when it names a class;
 * otherwise the regatta name ("Club 420 Midwinters"); otherwise Opti colour
 * fleets mean Optimist. Returns "other" when nothing says.
 */
export function classOf(fleet: string, regatta = ""): string {
  const f = fleet.trim();
  for (const k of CLASSES) if (k.re.test(f)) return k.id;
  if (regatta) for (const k of CLASSES) if (k.inRegattaName && k.re.test(regatta)) return k.id;
  if (OPTI_FLEET_WORDS.test(f)) return "optimist";
  return OTHER;
}

/** Classes in the order to show them: most regattas first. */
export function classesSailed(items: { fleet: string; name?: string; regatta?: string; cls?: string }[]): { id: string; name: string; count: number }[] {
  const n = new Map<string, number>();
  for (const it of items) {
    const id = it.cls ?? classOf(it.fleet, it.name ?? it.regatta ?? "");
    n.set(id, (n.get(id) ?? 0) + 1);
  }
  return [...n.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] === OTHER ? 1 : b[0] === OTHER ? -1 : 0))
    .map(([id, count]) => ({ id, name: className(id), count }));
}
