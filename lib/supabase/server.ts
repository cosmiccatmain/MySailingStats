import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { SUPABASE_KEY, SUPABASE_URL, supabaseReady } from "./config";

/** Supabase as the signed-in visitor (row-level security applies). Null until configured. */
export async function supabaseServer(): Promise<SupabaseClient | null> {
  if (!supabaseReady) return null;
  const store = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Called from a Server Component, where cookies are read-only; proxy.ts refreshes them.
        }
      },
    },
  });
}

const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY ?? "";

/** Supabase with the service key, for server-only jobs (search logging, account deletion). */
export function supabaseAdmin(): SupabaseClient | null {
  if (!SUPABASE_URL || !SERVICE_KEY) return null;
  return createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** The signed-in user on the server, or null. */
export async function currentUser() {
  const sb = await supabaseServer();
  if (!sb) return { sb: null, user: null } as const;
  const { data } = await sb.auth.getUser();
  return { sb, user: data.user } as const;
}
