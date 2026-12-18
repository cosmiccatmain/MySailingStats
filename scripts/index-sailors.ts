// Runs the sailor indexer (lib/sailor-indexer.ts) from a terminal, e.g. to do the
// first backfill faster than the daily cron.
//
//   npx tsx --env-file=.env.local scripts/index-sailors.ts --minutes 30
//       (needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY; `vercel env pull .env.local` fetches them)
//   npx tsx scripts/index-sailors.ts --dry --minutes 1 --find "Mason Lim"
//       (reads Clubspot into memory only, writes nothing, then looks the names up)
//   npx tsx scripts/index-sailors.ts --dry --regatta KePgji9kmE --find "Sofia Fantarella"

import { createClient } from "@supabase/supabase-js";
import { indexRegatta, memoryStore, regattasById, runIndexer, type IndexStore } from "../lib/sailor-indexer";
import { supabaseIndexStore } from "../lib/sailor-index-store";
import { normalize } from "../lib/standings";

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const dry = args.includes("--dry");
const minutes = Number(opt("minutes") ?? 5);
const regatta = opt("regatta");
const finds = args.flatMap((a, i) => (args[i - 1] === "--find" ? [a] : []));

async function main() {
  let store: IndexStore;
  const mem = memoryStore();
  if (dry) {
    store = mem;
  } else {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
    if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or pass --dry).");
    store = supabaseIndexStore(createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }));
  }
  const log = (m: string) => console.log(m);
  if (regatta) {
    const [r] = await regattasById([regatta]);
    if (!r) throw new Error(`No regatta ${regatta}`);
    const out = await indexRegatta(r, store);
    log(`${out.outcome} ${out.entries}  ${r.start.slice(0, 10)}  ${r.name}`);
  } else {
    const stats = await runIndexer(store, { budgetMs: minutes * 60_000, log });
    console.log(JSON.stringify(stats, null, 2));
  }
  if (dry) {
    console.log(`\n${mem.entries.size} sailors in ${mem.regattas.size} regattas`);
    for (const name of finds) {
      const want = normalize(name);
      const hits = [...mem.entries.values()].filter((e) => normalize(`${e.first_name} ${e.last_name}`) === want);
      console.log(`\n"${name}": ${hits.length}`);
      for (const h of hits) console.log(`  ${h.regatta_start.slice(0, 10)}  ${h.regatta_name} · ${h.class_name} · sail ${h.sail} · ${h.sailor_club} (${h.role})`);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
