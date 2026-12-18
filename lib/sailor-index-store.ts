// The sailor index's tables in Supabase (see supabase/migrations/*_sailor_index.sql),
// as an IndexStore for the indexer. Needs a service-role client: the tables are
// closed to visitors.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { IndexedState, IndexStore } from "./sailor-indexer";

const check = <T,>({ data, error }: { data: T; error: { message: string } | null }): T => {
  if (error) throw new Error(`[sailor index] ${error.message}`);
  return data;
};

export function supabaseIndexStore(sb: SupabaseClient): IndexStore {
  return {
    async replaceRegatta(meta, rows) {
      return check(await sb.rpc("replace_sailor_regatta", { p_regatta: meta, p_rows: rows })) as number;
    },
    async markFailed(meta) {
      check(
        await sb
          .from("sailor_index_regattas")
          .upsert({ regatta_id: meta.regatta_id, regatta_name: meta.regatta_name, start_date: meta.start_date, status: "failed", indexed_at: new Date().toISOString() }),
      );
    },
    async indexed(ids) {
      if (!ids.length) return new Map();
      const rows = check(await sb.from("sailor_index_regattas").select("regatta_id,indexed_at,status").in("regatta_id", ids)) as
        | { regatta_id: string; indexed_at: string; status: string }[]
        | null;
      // Postgres hands back "+00:00" timestamps; compare them as the indexer's ISO strings.
      return new Map<string, IndexedState>((rows ?? []).map((r) => [r.regatta_id, { at: new Date(r.indexed_at).toISOString(), status: r.status }]));
    },
    async failed(before, limit) {
      const rows = check(
        await sb.from("sailor_index_regattas").select("regatta_id").eq("status", "failed").lt("indexed_at", before).order("indexed_at").limit(limit),
      ) as { regatta_id: string }[] | null;
      return (rows ?? []).map((r) => r.regatta_id);
    },
    async getState(key) {
      const rows = check(await sb.from("sailor_index_state").select("value").eq("key", key).limit(1)) as { value: string }[] | null;
      return rows?.[0]?.value ?? null;
    },
    async setState(key, value) {
      check(await sb.from("sailor_index_state").upsert({ key, value, updated_at: new Date().toISOString() }));
    },
  };
}
