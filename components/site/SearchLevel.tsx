"use client";

// The search-level picker in the search bar: Fast (lightning bolt) on the
// left, the level in the middle, reset on the right, and a slider from Auto up
// to Storm. Prices update live for what's typed.

import { ChevronDown, ChevronRight, RotateCcw, Zap } from "lucide-react";
import { useRef, useState, type CSSProperties } from "react";
import { Popover } from "@/components/ui/Popover";
import { assess, costOf, FAST_RATE, LEVEL_ORDER, LEVELS, type LevelChoice } from "@/lib/search-levels";
import { DEFAULT_PREF, setSearchPref, useSearchPref } from "@/lib/search-pref";
import type { SearchType } from "@/lib/search-types";

const STOPS: LevelChoice[] = ["auto", ...LEVEL_ORDER];
const stopName = (s: LevelChoice) => (s === "auto" ? "Auto" : LEVELS[s].name);

export function SearchLevel({ q, type, variant = "ghost" }: { q: string; type: SearchType; variant?: "ghost" | "outline" }) {
  const pref = useSearchPref();
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const typed = q.trim().length >= 2;
  const a = assess(q, type);
  const level = pref.level === "auto" ? a.level : pref.level;
  const cost = costOf(level, pref.fast);
  const idx = Math.max(0, STOPS.indexOf(pref.level));
  const title = stopName(pref.level);
  const sub =
    pref.level === "auto" ? (typed ? `${LEVELS[level].name} for this search` : "Picks a level for each search") : `${LEVELS[pref.level].effort} search`;

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`lvl-chip ${variant}${open ? " open" : ""}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Search level: ${title}${pref.level === "auto" && typed ? ` (${LEVELS[level].name})` : ""}, ${cost} credits${pref.fast ? ", Fast on" : ""}`}
        title="Search level and speed"
        onClick={() => setOpen(!open)}
      >
        {pref.fast && <Zap className="bolt" aria-hidden />}
        <span>{title}</span>
        <span className="cost">{cost}</span>
        <ChevronDown className="chev" aria-hidden />
      </button>
      <Popover open={open} anchor={btn} panel={panel} onClose={() => setOpen(false)} align="end" label="Search level" className="lvl-pop">
        <div className="lvl" style={{ "--p": idx / (STOPS.length - 1) } as CSSProperties}>
          <div className="lvl-head">
            <button
              type="button"
              className={`lvl-icon lvl-fast${pref.fast ? " on" : ""}`}
              aria-pressed={pref.fast}
              aria-label="Fast"
              title={`Fast: every lookup runs at once. ${FAST_RATE}× credits.`}
              onClick={() => setSearchPref({ fast: !pref.fast })}
            >
              <Zap aria-hidden />
            </button>
            <div className="lvl-title">
              <b>{title}</b>
              <button type="button" className="lvl-sub" aria-expanded={more} onClick={() => setMore(!more)}>
                {sub}
                <ChevronRight aria-hidden />
              </button>
            </div>
            <button
              type="button"
              className="lvl-icon lvl-reset"
              aria-label="Reset to Auto at normal speed"
              title="Reset to Auto, normal speed"
              disabled={pref.level === DEFAULT_PREF.level && pref.fast === DEFAULT_PREF.fast}
              onClick={() => setSearchPref(DEFAULT_PREF)}
            >
              <RotateCcw aria-hidden />
            </button>
          </div>

          <div className="lvl-slider">
            <div className="lvl-track" aria-hidden>
              <span className="lvl-fill" />
              {STOPS.map((s, i) => (
                <i key={s} className={`lvl-dot${i <= idx ? " in" : ""}`} style={{ "--i": i / (STOPS.length - 1) } as CSSProperties} />
              ))}
            </div>
            <input
              className="lvl-range"
              type="range"
              min={0}
              max={STOPS.length - 1}
              step={1}
              value={idx}
              aria-label="Search level"
              aria-valuetext={stopName(STOPS[idx])}
              onChange={(e) => setSearchPref({ level: STOPS[Number(e.target.value)] })}
            />
          </div>
          <div className="lvl-stops">
            {STOPS.map((s, i) => (
              <button
                key={s}
                type="button"
                className={i === idx ? "on" : ""}
                style={{ "--i": i / (STOPS.length - 1) } as CSSProperties}
                onClick={() => setSearchPref({ level: s })}
                tabIndex={-1}
              >
                {stopName(s)}
              </button>
            ))}
          </div>

          <div className="lvl-price">
            <span>{typed ? "This search" : "Each search"}</span>
            <b>
              {cost.toLocaleString("en-US")} credits
              {pref.fast && <small> with Fast</small>}
            </b>
          </div>
          {pref.level === "auto" && typed && a.reasons.length > 0 && (
            <p className="lvl-why">
              Auto picked {LEVELS[level].name}: {a.reasons.join(", ")}.
            </p>
          )}

          {more && (
            <div className="lvl-more">
              <dl>
                <div>
                  <dt>
                    Auto <span>picks for you</span>
                  </dt>
                  <dd>
                    Breeze for sail numbers, Gust for most names, Gale or Storm for long, surname-first, accented or Chinese names. If a name
                    finds nobody, Auto looks once more a level up.
                  </dd>
                </div>
                {LEVEL_ORDER.map((id) => (
                  <div key={id} className={id === level ? "cur" : ""}>
                    <dt>
                      {LEVELS[id].name} <span>{LEVELS[id].effort}</span>
                      <em>
                        {LEVELS[id].credits}
                        <small> · {costOf(id, true)} Fast</small>
                      </em>
                    </dt>
                    <dd>{LEVELS[id].blurb}</dd>
                  </div>
                ))}
                <div>
                  <dt>
                    <Zap aria-hidden className="bolt" /> Fast <span>{FAST_RATE}× credits</span>
                  </dt>
                  <dd>Every lookup runs at once instead of one after another, and slow sources get less time. Answers come back sooner.</dd>
                </div>
              </dl>
            </div>
          )}
        </div>
      </Popover>
    </>
  );
}
