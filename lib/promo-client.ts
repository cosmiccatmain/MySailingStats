"use client";

// A promo code applied on the pricing page (and how much it takes off),
// remembered for this browser tab so team setup can use it too. The server
// checks the code again every time it's used.

import { useSyncExternalStore } from "react";

export type AppliedPromo = { code: string; percent: number };
const KEY = "mss:promo";
const EVENT = "mss:promo";

let cached: { raw: string; value: AppliedPromo | null } = { raw: "", value: null };
const read = (): AppliedPromo | null => {
  let raw = "";
  try {
    raw = sessionStorage.getItem(KEY) ?? "";
  } catch {
    /* storage blocked */
  }
  if (raw === cached.raw) return cached.value;
  let value: AppliedPromo | null = null;
  try {
    const v = JSON.parse(raw) as Partial<AppliedPromo>;
    if (typeof v?.code === "string" && typeof v.percent === "number") value = { code: v.code, percent: v.percent };
  } catch {
    /* older plain-text value or nothing */
  }
  cached = { raw, value };
  return value;
};

export function setAppliedPromo(p: AppliedPromo | null) {
  try {
    if (p) sessionStorage.setItem(KEY, JSON.stringify(p));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* storage blocked */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function useAppliedPromo(): AppliedPromo | null {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener(EVENT, cb);
      return () => window.removeEventListener(EVENT, cb);
    },
    read,
    () => null,
  );
}
