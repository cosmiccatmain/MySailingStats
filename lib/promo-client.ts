"use client";

// A promo code applied on the pricing page, remembered for this browser tab so
// team setup can use it too. The server checks the code again every time.

import { useSyncExternalStore } from "react";

const KEY = "mss:promo";
const EVENT = "mss:promo";

const read = () => {
  try {
    return sessionStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
};

export function setAppliedPromo(code: string | null) {
  try {
    if (code) sessionStorage.setItem(KEY, code);
    else sessionStorage.removeItem(KEY);
  } catch {
    /* storage blocked */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function useAppliedPromo(): string {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener(EVENT, cb);
      return () => window.removeEventListener(EVENT, cb);
    },
    read,
    () => "",
  );
}
