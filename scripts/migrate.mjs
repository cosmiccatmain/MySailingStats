// Applies supabase/migrations/*.sql to the database, in name order, each in
// its own transaction, and records what ran in supabase_migrations.schema_migrations
// (the same table the Supabase CLI uses). Runs before `next build` on
// production deploys, so connecting Supabase to Vercel is all the setup the
// database needs.
//
// A migration can start with `-- probe: <sql expression>`: if it isn't recorded
// but the probe is true (it was pasted into the SQL editor by hand), it's
// recorded as applied instead of run again.
//
//   node scripts/migrate.mjs            (needs POSTGRES_URL_NON_POOLING or DATABASE_URL)
//   MIGRATE_PREVIEWS=1 on a preview build to run there too.

import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const DIR = new URL("../supabase/migrations/", import.meta.url);
const LOCK = 727_274_001;

/**
 * @param {{ exec: (sql: string) => Promise<unknown>, query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> }} db
 * @param {{ files?: string[], read?: (f: string) => string, log?: (m: string) => void, lock?: boolean }} [opts]
 */
export async function migrate(db, opts = {}) {
  const log = opts.log ?? console.log;
  const files = (opts.files ?? readdirSync(DIR).filter((f) => f.endsWith(".sql"))).sort();
  const read = opts.read ?? ((f) => readFileSync(new URL(f, DIR), "utf8"));
  await db.exec(`
    create schema if not exists supabase_migrations;
    create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);
  `);
  if (opts.lock !== false) await db.query("select pg_advisory_lock($1)", [LOCK]);
  const applied = [];
  try {
    const done = new Set((await db.query("select version from supabase_migrations.schema_migrations")).rows.map((r) => r.version));
    for (const file of files) {
      const [version, ...rest] = file.replace(/\.sql$/, "").split("_");
      const name = rest.join("_");
      if (done.has(version)) continue;
      const sql = read(file);
      const probe = sql.match(/^--\s*probe:\s*(.+)$/m)?.[1]?.trim();
      if (probe) {
        const r = await db.query(`select (${probe}) as applied`);
        if (r.rows[0]?.applied === true) {
          await db.query("insert into supabase_migrations.schema_migrations (version, name) values ($1, $2) on conflict do nothing", [version, name]);
          log(`  = ${file} (already in the database, recorded)`);
          continue;
        }
      }
      await db.exec("begin");
      try {
        await db.exec(sql);
        await db.query("insert into supabase_migrations.schema_migrations (version, name) values ($1, $2)", [version, name]);
        await db.exec("commit");
      } catch (e) {
        await db.exec("rollback").catch(() => {});
        throw new Error(`${file}: ${e.message}`);
      }
      applied.push(file);
      log(`  + ${file}`);
    }
  } finally {
    if (opts.lock !== false) await db.query("select pg_advisory_unlock($1)", [LOCK]).catch(() => {});
  }
  return applied;
}

/** The database URL from the Supabase ↔ Vercel integration (or one set by hand). */
function databaseUrl() {
  const e = process.env;
  return e.POSTGRES_URL_NON_POOLING || e.SUPABASE_DB_URL || e.DATABASE_URL || e.POSTGRES_URL || "";
}

async function main() {
  const tag = "[migrate]";
  const url = databaseUrl();
  if (!url) return console.log(`${tag} No database URL set: skipping (accounts stay off until Supabase is connected).`);
  if (process.env.VERCEL && process.env.VERCEL_ENV !== "production" && process.env.MIGRATE_PREVIEWS !== "1") {
    return console.log(`${tag} Preview build: migrations run on production deploys.`);
  }
  const { default: pg } = await import("pg");
  const u = new URL(url);
  const pooled = u.port === "6543"; // transaction pooler: no session advisory locks
  for (const k of ["sslmode", "supa", "pgbouncer", "connection_limit"]) u.searchParams.delete(k);
  const local = /^(localhost|127\.0\.0\.1)$/.test(u.hostname);
  const client = new pg.Client({ connectionString: u.toString(), ssl: local ? false : { rejectUnauthorized: false }, connectionTimeoutMillis: 15000 });
  try {
    await client.connect();
  } catch (e) {
    // A database we can't reach shouldn't take the whole site down: warn loudly and build anyway.
    console.warn(`${tag} WARNING: couldn't connect to the database (${e.message}). Migrations did not run.`);
    return;
  }
  try {
    const db = { exec: (sql) => client.query(sql), query: (sql, params) => client.query(sql, params) };
    console.log(`${tag} Applying migrations to ${u.hostname}…`);
    const applied = await migrate(db, { lock: !pooled });
    console.log(applied.length ? `${tag} Done: ${applied.length} applied.` : `${tag} Up to date.`);
    // Site admins named in ADMIN_EMAILS who already have an account (new sign-ups are promoted at /auth/callback).
    const admins = (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
    if (admins.length) {
      const r = await client.query(
        "update public.profiles p set is_admin = true from auth.users u where u.id = p.id and u.email_confirmed_at is not null and lower(u.email) = any($1) and not p.is_admin",
        [admins],
      );
      if (r.rowCount) console.log(`${tag} ${r.rowCount} admin account(s) switched on.`);
    }
  } finally {
    await client.end().catch(() => {});
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => {
    console.error(`[migrate] FAILED: ${e.message}`);
    process.exit(1);
  });
}
