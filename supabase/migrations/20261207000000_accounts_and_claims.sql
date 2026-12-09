-- probe: to_regclass('public.sailor_claims') is not null
-- MySailingStats: accounts, profile claiming and popular searches.
-- Run once: Supabase dashboard → SQL Editor → paste this file → Run
-- (or `supabase db push` with the Supabase CLI).

-- ---------------------------------------------------------------------------
-- Accounts
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text check (char_length(display_name) <= 80),
  account_type text not null default 'sailor' check (account_type in ('sailor', 'parent', 'coach', 'club')),
  home_club text check (char_length(home_club) <= 120),
  is_admin boolean not null default false,
  -- Plan, credits, saved sailor and recruiting board, synced from the browser.
  app_state jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false)
$$;

alter table public.profiles enable row level security;
create policy "profiles: read own, admins read all" on public.profiles
  for select to authenticated using (id = (select auth.uid()) or public.is_admin());
create policy "profiles: update own" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Nobody can make themselves an admin: only these columns are writable by users.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, account_type, home_club, app_state) on public.profiles to authenticated;

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- Every new sign-up gets a profile row.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, display_name, account_type)
  values (
    new.id,
    new.email,
    left(coalesce(new.raw_user_meta_data ->> 'display_name', new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)), 80),
    case when new.raw_user_meta_data ->> 'account_type' in ('sailor', 'parent', 'coach', 'club')
         then new.raw_user_meta_data ->> 'account_type' else 'sailor' end
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Profile claiming
-- ---------------------------------------------------------------------------

-- A request to manage a sailor's profile. Reviewed by an admin.
create table public.sailor_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  sailor_key text not null check (sailor_key ~ '^[a-z0-9 ]{2,80}$'),   -- normalized name, as the app uses
  sailor_name text not null check (char_length(sailor_name) between 2 and 80),
  relationship text not null check (relationship in ('self', 'parent', 'coach')),
  sail_number text check (char_length(sail_number) <= 20),
  home_club text check (char_length(home_club) <= 120),
  techscore_slug text check (techscore_slug ~ '^[a-z0-9-]{1,80}$'),
  evidence text check (char_length(evidence) <= 1000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewer_note text check (char_length(reviewer_note) <= 500),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, sailor_key)
);

create index sailor_claims_status on public.sailor_claims (status, created_at);
create index sailor_claims_key on public.sailor_claims (sailor_key);
-- A sailor can be claimed as "this is me" by one account only.
create unique index sailor_claims_one_self on public.sailor_claims (sailor_key)
  where status = 'approved' and relationship = 'self';

alter table public.sailor_claims enable row level security;
create policy "claims: read own, admins read all" on public.sailor_claims
  for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());
create policy "claims: submit own" on public.sailor_claims
  for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending' and reviewed_by is null and reviewed_at is null and reviewer_note is null);
create policy "claims: withdraw own pending" on public.sailor_claims
  for delete to authenticated using (user_id = (select auth.uid()) and status = 'pending');

revoke insert, update, delete on public.sailor_claims from anon, authenticated;
grant select, delete on public.sailor_claims to authenticated;
grant insert (sailor_key, sailor_name, relationship, sail_number, home_club, techscore_slug, evidence) on public.sailor_claims to authenticated;

-- The public card of a claimed sailor: shown as "Verified" across the site.
create table public.claimed_sailors (
  sailor_key text primary key,
  display_name text not null check (char_length(display_name) between 2 and 80),
  bio text check (char_length(bio) <= 600),
  home_club text check (char_length(home_club) <= 120),
  sail_number text check (char_length(sail_number) <= 20),
  class_year int check (class_year between 1990 and 2100),
  boats text check (char_length(boats) <= 200),
  instagram text check (instagram ~ '^[A-Za-z0-9._]{1,30}$'),
  verified_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger claimed_sailors_touch before update on public.claimed_sailors
  for each row execute function public.touch_updated_at();

alter table public.claimed_sailors enable row level security;
create policy "claimed: anyone can read" on public.claimed_sailors
  for select to anon, authenticated using (true);
-- The sailor (or a parent) with an approved claim edits the card.
create policy "claimed: owners edit" on public.claimed_sailors
  for update to authenticated
  using (exists (
    select 1 from public.sailor_claims c
    where c.sailor_key = claimed_sailors.sailor_key and c.user_id = (select auth.uid())
      and c.status = 'approved' and c.relationship in ('self', 'parent')))
  with check (exists (
    select 1 from public.sailor_claims c
    where c.sailor_key = claimed_sailors.sailor_key and c.user_id = (select auth.uid())
      and c.status = 'approved' and c.relationship in ('self', 'parent')));

revoke insert, update, delete on public.claimed_sailors from anon, authenticated;
grant select on public.claimed_sailors to anon, authenticated;
grant update (bio, home_club, sail_number, class_year, boats, instagram) on public.claimed_sailors to authenticated;

-- Admins approve or reject a claim. Approving creates the public card;
-- rejecting the last approved claim for a sailor removes it.
create function public.review_claim(claim_id uuid, approve boolean, note text default null)
returns public.sailor_claims
language plpgsql security definer set search_path = '' as $$
declare
  c public.sailor_claims;
begin
  if not public.is_admin() then
    raise exception 'Only admins can review claims' using errcode = '42501';
  end if;
  update public.sailor_claims
     set status = case when approve then 'approved' else 'rejected' end,
         reviewer_note = left(note, 500),
         reviewed_by = auth.uid(),
         reviewed_at = now()
   where id = claim_id
  returning * into c;
  if c.id is null then
    raise exception 'Claim not found' using errcode = 'P0002';
  end if;
  if approve then
    insert into public.claimed_sailors (sailor_key, display_name, home_club, sail_number)
    values (c.sailor_key, c.sailor_name, c.home_club, c.sail_number)
    on conflict (sailor_key) do nothing;
  else
    delete from public.claimed_sailors s
     where s.sailor_key = c.sailor_key
       and not exists (select 1 from public.sailor_claims x where x.sailor_key = c.sailor_key and x.status = 'approved');
  end if;
  return c;
end $$;

revoke execute on function public.review_claim(uuid, boolean, text) from public, anon;
grant execute on function public.review_claim(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Popular searches
-- ---------------------------------------------------------------------------

-- Written by the server with the service key; no one else can read it.
create table public.search_events (
  id bigint generated always as identity primary key,
  q text not null check (char_length(q) between 2 and 120),
  q_norm text not null,
  kind text not null default 'all',
  results int not null default 0,
  created_at timestamptz not null default now()
);

create index search_events_recent on public.search_events (created_at);
alter table public.search_events enable row level security;
revoke all on public.search_events from anon, authenticated;

-- The most searched terms lately. A term needs several searches to show, so a
-- one-off search for a child's name never appears on the home page.
create function public.popular_searches(days int default 14, min_count int default 3, lim int default 8)
returns table (q text, kind text, searches bigint)
language sql stable security definer set search_path = '' as $$
  select (array_agg(e.q order by e.created_at desc))[1], e.kind, count(*)
    from public.search_events e
   where e.created_at > now() - make_interval(days => days) and e.results > 0
   group by e.q_norm, e.kind
  having count(*) >= min_count
   order by count(*) desc
   limit lim
$$;

revoke execute on function public.popular_searches(int, int, int) from public, anon, authenticated;
grant execute on function public.popular_searches(int, int, int) to service_role;
