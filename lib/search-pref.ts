"use client";

// The search level and Fast setting picked in the search bar. Kept per browser
// and synced to the account (see lib/account.ts).

import { useSyncExternalStore } from "react";
import { isChoice, type LevelChoice } from "./search-levels";

export type SearchPref = { level: LevelChoice; fast: boolean };
const KEY = "mss:search";
const EVENT = "mss:search";
export const DEFAULT_PREF: SearchPref = { level: "auto", fast: false };

let cached: SearchPref | null = null;
function read(): SearchPref {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<SearchPref> | null;
    return { level: isChoice(v?.level) ? v.level : "auto", fast: v?.fast === true };
  } catch {
    return DEFAULT_PREF;
  }
}
const snapshot = () => (cached ??= read());

export function setSearchPref(p: Partial<SearchPref>) {
  cached = { ...snapshot(), ...p };
  try {
    localStorage.setItem(KEY, JSON.stringify(cached));
  } catch {
    /* storage blocked: keep it for this page view */
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  const reload = () => {
    cached = read();
    cb();
  };
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", reload);
  window.addEventListener("mss:search-sync", reload);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", reload);
    window.removeEventListener("mss:search-sync", reload);
  };
}

export function useSearchPref(): SearchPref {
  return useSyncExternalStore(subscribe, snapshot, () => DEFAULT_PREF);
}
