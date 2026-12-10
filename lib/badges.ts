"use client";

// Verified badges and profile views, looked up in batches and cached for the visit.

import { useEffect, useState } from "react";
import { normalize } from "./standings";
import { supabase } from "./supabase/client";
import { supabaseReady } from "./supabase/config";

export type Badge = {
  sailor_key: string;
  display_name: string;
  bio: string | null;
  home_club: string | null;
  sail_number: string | null;
  class_year: number | null;
  boats: string | null;
  instagram: string | null;
  qualifications?: string | null;
  views: number;
  gold: boolean;
};

/** null = looked up and not verified; undefined = not known yet. */
const cache = new Map<string, Badge | null>();
const waiting = new Map<string, ((b: Badge | null) => void)[]>();
let queue = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush() {
  timer = null;
  const keys = [...queue];
  queue = new Set();
  const sb = supabase();
  let rows: Badge[] = [];
  if (sb && keys.length) {
    const { data } = await sb.from("sailor_badges").select("*").in("sailor_key", keys);
    rows = (data ?? []) as Badge[];
  }
  const found = new Map(rows.map((r) => [r.sailor_key, r]));
  for (const k of keys) {
    const b = found.get(k) ?? null;
    cache.set(k, b);
    for (const cb of waiting.get(k) ?? []) cb(b);
    waiting.delete(k);
  }
}

function lookup(key: string): Promise<Badge | null> {
  if (cache.has(key)) return Promise.resolve(cache.get(key)!);
  return new Promise((resolve) => {
    waiting.set(key, [...(waiting.get(key) ?? []), resolve]);
    queue.add(key);
    timer ??= setTimeout(flush, 30);
  });
}

/** The verified badge for a sailor name: undefined while loading, null if unverified. */
export function useBadge(name: string | null | undefined): Badge | null | undefined {
  const key = name ? normalize(name) : "";
  const [b, setB] = useState<Badge | null | undefined>(() => (key && cache.has(key) ? cache.get(key) : undefined));
  useEffect(() => {
    if (!supabaseReady || !key) return;
    let live = true;
    void lookup(key).then((x) => live && setB(x));
    return () => {
      live = false;
    };
  }, [key]);
  return supabaseReady ? b : undefined;
}

/** Count a view of a sailor's profile (once per visit) and return the total. */
export function useProfileViews(name: string | null | undefined): number | null {
  const key = name ? normalize(name) : "";
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    const sb = supabase();
    if (!sb || !/^[a-z0-9 ]{2,80}$/.test(key)) return;
    let live = true;
    const seenKey = `mss:viewed:${key}`;
    let seen = false;
    try {
      seen = sessionStorage.getItem(seenKey) === "1";
      sessionStorage.setItem(seenKey, "1");
    } catch {
      /* storage blocked */
    }
    const req = seen
      ? sb.from("sailor_views").select("views").eq("sailor_key", key).maybeSingle().then(({ data }) => Number(data?.views ?? 0))
      : sb.rpc("record_sailor_view", { key }).then(({ data }) => Number(data ?? 0));
    void req.then((v) => live && setN(v));
    return () => {
      live = false;
    };
  }, [key]);
  return n;
}
