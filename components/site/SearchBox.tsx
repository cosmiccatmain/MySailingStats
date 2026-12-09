"use client";

import { ArrowRight, Mic, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SearchLevel } from "./SearchLevel";
import { Select } from "@/components/ui/Select";
import { useSearchPref } from "@/lib/search-pref";
import { assess } from "@/lib/search-levels";
import { SEARCH_TYPES, type SearchType } from "@/lib/search-types";

type Recognition = {
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: { 0: { transcript: string } }[] }) => void) | null;
  onend: (() => void) | null;
  lang: string;
  interimResults: boolean;
};
type SRWindow = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

const TYPE_OPTIONS = SEARCH_TYPES.map(([value, label]) => ({ value, label }));

export function SearchBox(props: { initialQuery?: string; initialType?: SearchType; autoFocus?: boolean; compact?: boolean }) {
  const router = useRouter();
  const pref = useSearchPref();
  const [q, setQ] = useState(props.initialQuery ?? "");
  const [type, setType] = useState<SearchType>(props.initialType ?? "all");
  const [listening, setListening] = useState(false);
  const [canVoice, setCanVoice] = useState(false);
  const rec = useRef<Recognition | null>(null);

  useEffect(() => {
    const w = window as unknown as SRWindow;
    setCanVoice(!!(w.SpeechRecognition || w.webkitSpeechRecognition));
  }, []);
  useEffect(() => setQ(props.initialQuery ?? ""), [props.initialQuery]);
  useEffect(() => setType(props.initialType ?? "all"), [props.initialType]);

  const go = (query = q) => {
    const v = query.trim();
    if (v.length < 2) return;
    const params = new URLSearchParams({ q: v, ...(type !== "all" ? { type } : {}), level: pref.level });
    if (pref.fast) params.set("fast", "1");
    router.push(`/search?${params}`);
  };

  const voice = () => {
    if (listening) return rec.current?.stop();
    const w = window as unknown as SRWindow;
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) return;
    const r = new SR();
    r.lang = "en-US";
    r.interimResults = false;
    r.onresult = (e) => {
      const text = e.results[0][0].transcript.replace(/[.?!]$/, "");
      setQ(text);
      go(text);
    };
    r.onend = () => setListening(false);
    rec.current = r;
    setListening(true);
    r.start();
  };

  // The type and level controls sit inside the bar on wide screens and under it on phones.
  const tools = (where: "in-pill" | "below") => (
    <div className={`search-tools ${where}`}>
      <Select
        variant={where === "below" ? "outline" : "ghost"}
        size={where === "below" ? "sm" : "md"}
        label="Search in"
        value={type}
        onChange={setType}
        options={TYPE_OPTIONS}
        align={where === "below" ? "start" : "end"}
      />
      <SearchLevel q={q} type={type} variant={where === "below" ? "outline" : "ghost"} />
    </div>
  );

  // Storm lights the bar up in rainbow colours; Fast in yellow, orange and red.
  const level = pref.level === "auto" ? assess(q, type).level : pref.level;
  const glow = pref.fast ? " glow glow-fast" : level === "storm" ? " glow glow-storm" : "";

  return (
    <div className={`search${props.compact ? " compact" : ""}${glow}`}>
      <form
        className="search-pill"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          go();
        }}
      >
        <Search className="lead" aria-hidden />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={props.compact ? "Search again" : "Search a sailor, regatta, sail number or club"}
          aria-label="Search regattas, sailors, boats, coaches and clubs"
          autoFocus={props.autoFocus}
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
        />
        {tools("in-pill")}
        {canVoice && (
          <button type="button" className={`icon-btn${listening ? " listening" : ""}`} onClick={voice} aria-label={listening ? "Stop listening" : "Search by voice"}>
            <Mic aria-hidden />
          </button>
        )}
        <button className="search-go" type="submit" aria-label="Search">
          <ArrowRight aria-hidden />
        </button>
      </form>
      {tools("below")}
    </div>
  );
}
