"use client";

import { BadgeCheck, Medal, Trophy } from "lucide-react";
import { useBadge } from "@/lib/badges";
import { ordinal } from "@/lib/format";
import { qualText, type Qualification } from "@/lib/qualifications";

/**
 * What a sailor has qualified for: events they're registered for that need
 * qualifying (gold), ones they've raced (plain), and ones a verified sailor
 * added to their own profile (dashed).
 */
export function Qualifications({ name, quals, max = 6 }: { name: string; quals: Qualification[]; max?: number }) {
  const badge = useBadge(name);
  const found = new Set(quals.map((q) => qualText(q).toLowerCase()));
  const added = (badge?.qualifications ?? "")
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3 && !found.has(s.toLowerCase()))
    .slice(0, 6);
  if (!quals.length && !added.length) return null;
  const shown = quals.slice(0, max);
  return (
    <div className="quals" aria-label="Qualifications">
      {shown.map((q) => (
        <a
          key={`${q.event}-${q.year}`}
          className={`qual${q.status === "raced" ? " past" : ""}`}
          href={q.url}
          target={q.url?.startsWith("http") ? "_blank" : undefined}
          rel="noreferrer"
          title={q.status === "qualified" ? `Registered for ${q.regatta}` : `Raced ${q.regatta}`}
          style={{ textDecoration: "none" }}
        >
          {q.status === "qualified" ? <Trophy aria-hidden /> : <Medal aria-hidden />}
          {q.status === "qualified" ? "Qualified · " : ""}
          {qualText(q)}
          {q.status === "raced" && q.place != null && q.entrants ? (
            <small>
              · {ordinal(q.place)} of {q.entrants}
            </small>
          ) : null}
        </a>
      ))}
      {added.map((s) => (
        <span key={s} className="qual self" title="Added by the sailor on their verified profile">
          <BadgeCheck aria-hidden />
          Qualified · {s}
        </span>
      ))}
    </div>
  );
}
