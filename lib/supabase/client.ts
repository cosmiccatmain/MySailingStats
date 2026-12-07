"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL, supabaseReady } from "./config";

let client: SupabaseClient | null = null;

/** The browser's Supabase client, or null until Supabase is configured. */
export function supabase(): SupabaseClient | null {
  if (!supabaseReady || typeof window === "undefined") return null;
  return (client ??= createBrowserClient(SUPABASE_URL, SUPABASE_KEY));
}
