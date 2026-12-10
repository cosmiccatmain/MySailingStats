// Events you have to qualify for (or be selected for) to enter. Being
// registered for one, or having raced it, means the sailor qualified, so these
// show on their profile: "Qualified · 2027 Optimist Team Trials".
//
// Pure, no imports: used by the dashboard, the search card and the tests.

export type QualEvent = {
  id: string;
  label: string;
  /** Matches the regatta's name. */
  re: RegExp;
};

/** Clinics, training camps, expense sign-ups and qualifier events themselves aren't the event. */
const NOT_THE_EVENT = /\b(clinic|training|camp|odp\d?|expenses?|qualif\w*|pre-?qual\w*|selection series|canceled|cancelled|practice|tune[- ]?up|warm[- ]?up|team trials series)\b|\*canceled\*/i;

export const QUAL_EVENTS: QualEvent[] = [
  { id: "opti-trials", label: "Optimist Team Trials", re: /\b(opti(mist)?|usoda)\b.*\bteam trials\b|\bteam trials\b.*\bopti(mist)?\b/i },
  { id: "olympic-trials", label: "US Olympic Team Trials", re: /\bolympic (team )?trials\b/i },
  { id: "pan-am-trials", label: "Pan Am Games Trials", re: /\bpan[- ]?am(erican)?( games)? trials\b/i },
  { id: "youth-worlds-trials", label: "Youth Worlds Trials", re: /\byouth worlds? (team )?trials\b/i },
  { id: "us-youth", label: "US Youth Championship", re: /\b(us|u\.s\.|usa)( sailing)? youth (sailing )?champ(ionship)?s?\b/i },
  { id: "bemis", label: "Bemis Trophy (US Junior Doublehanded)", re: /\bbemis\b/i },
  { id: "smythe", label: "Smythe Trophy (US Junior Singlehanded)", re: /\bsmythe\b/i },
  { id: "sears", label: "Sears Cup (US Junior Triplehanded)", re: /\bsears cup\b/i },
  { id: "us-junior", label: "US Junior Championships", re: /\b(chubb )?(us|u\.s\.) junior (sailing )?champ(ionship)?s\b/i },
  { id: "mallory", label: "Mallory Trophy (ISSA Fleet Racing Nationals)", re: /\bmallory\b/i },
  { id: "baker", label: "Baker Trophy (ISSA Team Racing Nationals)", re: /\bbaker (trophy|team rac)/i },
  { id: "cressy", label: "Cressy Trophy (ISSA Singlehanded Nationals)", re: /\bcressy\b/i },
  { id: "great-oaks", label: "Great Oaks (ISSA Women's Nationals)", re: /\bgreat oaks\b/i },
  { id: "icsa-nationals", label: "ICSA College Nationals", re: /\b(icsa|college) .*national champ|\bnational champ.*\b(icsa|college)\b/i },
  { id: "opti-worlds", label: "Optimist World Championship", re: /\bopti(mist)? worlds?\b|\b(iodai?|optimist) world champ/i },
  { id: "opti-europeans", label: "Optimist European Championship", re: /\bopti(mist)? europeans?\b|\boptimist european champ/i },
  { id: "opti-na", label: "Optimist North Americans", re: /\bopti(mist)? north american/i },
  { id: "opti-sa", label: "Optimist South Americans", re: /\bopti(mist)? (south american|sudamericano)/i },
  { id: "420-worlds", label: "420 World Championship", re: /\b420 worlds?\b|\b420 world champ/i },
  { id: "29er-worlds", label: "29er World Championship", re: /\b29er worlds?\b|\b29er world champ/i },
  { id: "ilca-youth-worlds", label: "ILCA Youth Worlds", re: /\b(ilca|laser) (u\d\d |youth )worlds?\b|\b(ilca|laser) (u\d\d |youth )world champ/i },
  { id: "youth-worlds", label: "Youth Sailing World Championships", re: /\b(world sailing |sailing )?youth (sailing )?world champ(ionship)?s\b/i },
];

export type QualSource = { regatta: string; date: string; url?: string; place?: number; entrants?: number };

export type Qualification = {
  event: string; // id
  label: string;
  year: number;
  regatta: string;
  date: string;
  url?: string;
  /** "qualified": registered for an event that hasn't happened yet; "raced": sailed it. */
  status: "qualified" | "raced";
  place?: number;
  entrants?: number;
};

export function qualEventOf(regatta: string): QualEvent | null {
  if (NOT_THE_EVENT.test(regatta)) return null;
  return QUAL_EVENTS.find((e) => e.re.test(regatta)) ?? null;
}

/**
 * A sailor's qualifications from the regattas they raced and the ones they're
 * registered for. One entry per event and year; upcoming first, then newest.
 */
export function qualificationsFrom(past: QualSource[], upcoming: QualSource[]): Qualification[] {
  const out = new Map<string, Qualification>();
  const add = (s: QualSource, status: Qualification["status"]) => {
    const ev = qualEventOf(s.regatta);
    if (!ev || !s.date) return;
    const year = new Date(s.date).getUTCFullYear();
    const key = `${ev.id}:${year}`;
    const prev = out.get(key);
    // A scored result beats a bare registration for the same event.
    if (prev && (prev.status === "raced" || status === "qualified")) {
      if (prev.place == null && s.place != null) out.set(key, { ...prev, place: s.place, entrants: s.entrants });
      return;
    }
    out.set(key, { event: ev.id, label: ev.label, year, regatta: s.regatta.trim(), date: s.date, url: s.url, status, place: s.place, entrants: s.entrants });
  };
  for (const s of past) add(s, "raced");
  for (const s of upcoming) add(s, "qualified");
  return [...out.values()].sort((a, b) => (a.status === b.status ? b.date.localeCompare(a.date) : a.status === "qualified" ? -1 : 1));
}

/** Short text for a chip: "Qualified · 2027 Optimist Team Trials" / "2025 Optimist Team Trials · 34th of 260". */
export function qualText(q: Qualification): string {
  return `${q.year} ${q.label}`;
}
