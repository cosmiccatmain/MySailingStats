-- probe: to_regclass('public.sailor_entries') is not null
-- Sailor-name index. Clubspot stopped letting anyone search its registrations
-- (everything from 2021 on is private), but every regatta's results are still
-- public and list each boat's sailors. A scheduled job (/api/cron/index-sailors)
-- copies those names here so sailor search can find people again. Only the
-- server (service role) reads or writes these tables.

create table if not exists public.sailor_entries (
  id text primary key,                     -- Clubspot registration id, plus ":n" for crew
  registration_id text not null,           -- the registration (matches the results' standings)
  role text not null default 'skipper',    -- skipper | crew
  first_name text not null default '',
  last_name text not null default '',
  first_lc text generated always as (lower(btrim(first_name))) stored,
  last_lc text generated always as (lower(btrim(last_name))) stored,
  sail text not null default '',
  sail_uc text generated always as (upper(regexp_replace(sail, '\s+', '', 'g'))) stored,
  boat_name text not null default '',
  boat_lc text generated always as (lower(btrim(boat_name))) stored,
  sailor_club text not null default '',
  regatta_id text not null,
  regatta_name text not null default '',
  regatta_start timestamptz not null,
  host_club text not null default '',
  class_id text not null,
  class_name text not null default '',
  scoring_method text,
  indexed_at timestamptz not null default now()
);
-- text_pattern_ops serves both "last name in (...)" and "last name starts with".
create index if not exists sailor_entries_last on public.sailor_entries (last_lc text_pattern_ops);
create index if not exists sailor_entries_sail on public.sailor_entries (sail_uc) where sail_uc <> '';
create index if not exists sailor_entries_boat on public.sailor_entries (boat_lc) where boat_lc <> '';
create index if not exists sailor_entries_regatta on public.sailor_entries (regatta_id);

-- Which regattas have been read, so the job knows what is left and what to refresh.
create table if not exists public.sailor_index_regattas (
  regatta_id text primary key,
  regatta_name text not null default '',
  start_date timestamptz,
  status text not null,                    -- indexed | empty | skipped | failed
  entries integer not null default 0,
  indexed_at timestamptz not null default now()
);
create index if not exists sailor_index_regattas_start on public.sailor_index_regattas (start_date);

-- Small key/value store for the job (the backfill cursor).
create table if not exists public.sailor_index_state (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table public.sailor_entries enable row level security;
alter table public.sailor_index_regattas enable row level security;
alter table public.sailor_index_state enable row level security;
revoke all on table public.sailor_entries, public.sailor_index_regattas, public.sailor_index_state from anon, authenticated;

-- Replace one regatta's entries in a single transaction and record that it was read.
create or replace function public.replace_sailor_regatta(p_regatta jsonb, p_rows jsonb)
returns integer
language plpgsql
set search_path = public
as $$
declare
  rid text := p_regatta->>'regatta_id';
  n integer := 0;
begin
  if rid is null or rid = '' then
    raise exception 'regatta_id required';
  end if;
  delete from public.sailor_entries where regatta_id = rid;
  insert into public.sailor_entries (
    id, registration_id, role, first_name, last_name, sail, boat_name, sailor_club,
    regatta_id, regatta_name, regatta_start, host_club, class_id, class_name, scoring_method, indexed_at
  )
  select r.id, r.registration_id, coalesce(r.role, 'skipper'), coalesce(r.first_name, ''), coalesce(r.last_name, ''),
         coalesce(r.sail, ''), coalesce(r.boat_name, ''), coalesce(r.sailor_club, ''),
         rid, coalesce(r.regatta_name, ''), r.regatta_start, coalesce(r.host_club, ''),
         r.class_id, coalesce(r.class_name, ''), r.scoring_method, now()
  from jsonb_to_recordset(coalesce(p_rows, '[]'::jsonb)) as r(
    id text, registration_id text, role text, first_name text, last_name text, sail text, boat_name text,
    sailor_club text, regatta_name text, regatta_start timestamptz, host_club text, class_id text,
    class_name text, scoring_method text
  )
  where r.id is not null and r.registration_id is not null and r.class_id is not null and r.regatta_start is not null
  on conflict (id) do update set
    registration_id = excluded.registration_id, role = excluded.role,
    first_name = excluded.first_name, last_name = excluded.last_name, sail = excluded.sail,
    boat_name = excluded.boat_name, sailor_club = excluded.sailor_club, regatta_id = excluded.regatta_id,
    regatta_name = excluded.regatta_name, regatta_start = excluded.regatta_start, host_club = excluded.host_club,
    class_id = excluded.class_id, class_name = excluded.class_name, scoring_method = excluded.scoring_method,
    indexed_at = excluded.indexed_at;
  get diagnostics n = row_count;

  insert into public.sailor_index_regattas (regatta_id, regatta_name, start_date, status, entries, indexed_at)
  values (rid, coalesce(p_regatta->>'regatta_name', ''), (p_regatta->>'start_date')::timestamptz,
          coalesce(p_regatta->>'status', case when n > 0 then 'indexed' else 'empty' end), n, now())
  on conflict (regatta_id) do update set
    regatta_name = excluded.regatta_name, start_date = excluded.start_date,
    status = excluded.status, entries = excluded.entries, indexed_at = excluded.indexed_at;
  return n;
end
$$;

revoke all on function public.replace_sailor_regatta(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.replace_sailor_regatta(jsonb, jsonb) to service_role;
