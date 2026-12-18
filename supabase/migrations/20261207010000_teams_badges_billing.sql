-- probe: to_regclass('public.orgs') is not null
-- MySailingStats: team subscriptions, invites, the in-app inbox, verified
-- badges, profile views and billing. Run after 20261207000000_accounts_and_claims.sql.

-- ---------------------------------------------------------------------------
-- Plans (set by the Stripe webhook with the service key, never by users)
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column plan text not null default 'free'
    check (plan in ('free', 'boater', 'parent', 'platinum', 'coach', 'recruiter', 'team', 'teamplus', 'club')),
  add column plan_renews_at timestamptz,
  add column stripe_customer_id text;
-- (profiles only lets users update display_name, account_type, home_club, app_state.)

-- ---------------------------------------------------------------------------
-- Inbox
-- ---------------------------------------------------------------------------

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  title text not null check (char_length(title) <= 200),
  body text check (char_length(body) <= 1000),
  link text check (link ~ '^/'),
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;
create policy "inbox: read own" on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy "inbox: mark own read" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "inbox: delete own" on public.notifications for delete to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.notifications from anon, authenticated;
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create function public.notify(uid uuid, kind text, title text, body text default null, link text default null, data jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, title, body, link, data) values (uid, kind, left(title, 200), left(body, 1000), link, data)
$$;
revoke execute on function public.notify(uuid, text, text, text, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Teams and clubs (Team, TeamPlus and Club plans)
-- ---------------------------------------------------------------------------

create table public.orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  club_key text not null check (club_key ~ '^[a-z0-9 ]{2,120}$'),   -- canonical club name, as the app computes it
  clubspot_club_id text check (clubspot_club_id ~ '^[A-Za-z0-9]{1,20}$'),
  plan text not null check (plan in ('team', 'teamplus', 'club')),
  subscription_status text not null default 'incomplete' check (subscription_status in ('incomplete', 'active', 'past_due', 'canceled')),
  verified boolean not null default false,          -- a site admin confirmed the people running it represent the club
  verification_note text check (char_length(verification_note) <= 1000),
  stripe_customer_id text,
  stripe_subscription_id text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
-- One paying team per club, so verification requests have one place to go.
create unique index orgs_one_live_per_club on public.orgs (club_key) where subscription_status in ('active', 'past_due');

create table public.org_members (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  email text check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  sailor_name text check (char_length(sailor_name) between 2 and 80),
  role text not null default 'sailor' check (role in ('admin', 'coach', 'sailor', 'parent')),
  status text not null default 'active' check (status in ('invited', 'active', 'declined')),
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (user_id is not null or email is not null or sailor_name is not null),
  -- Someone added by email is only "invited" until they accept.
  check (status <> 'active' or user_id is not null or email is null)
);
create unique index org_members_user on public.org_members (org_id, user_id) where user_id is not null;
create unique index org_members_email on public.org_members (org_id, lower(email)) where email is not null;
create index org_members_org on public.org_members (org_id);

create function public.is_org_admin(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.org_members m
                  where m.org_id = org and m.user_id = auth.uid() and m.role = 'admin' and m.status = 'active')
$$;
create function public.is_org_member(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.org_members m
                  where m.org_id = org and m.user_id = auth.uid() and m.status = 'active')
$$;

alter table public.orgs enable row level security;
-- Team names are public (the claim form says where a request goes); billing ids are not.
create policy "orgs: anyone can read" on public.orgs for select to anon, authenticated using (true);
revoke all on public.orgs from anon, authenticated;
grant select (id, name, club_key, clubspot_club_id, plan, subscription_status, verified, created_at) on public.orgs to anon, authenticated;

alter table public.org_members enable row level security;
create policy "members: team sees team" on public.org_members for select to authenticated
  using (public.is_org_member(org_id) or user_id = (select auth.uid()) or public.is_admin());
create policy "members: admins add" on public.org_members for insert to authenticated
  with check (public.is_org_admin(org_id) and user_id is null);
create policy "members: admins edit" on public.org_members for update to authenticated
  using (public.is_org_admin(org_id)) with check (public.is_org_admin(org_id));
create policy "members: admins remove, anyone leaves" on public.org_members for delete to authenticated
  using (public.is_org_admin(org_id) or user_id = (select auth.uid()));
revoke insert, update, delete on public.org_members from anon, authenticated;
grant select, delete on public.org_members to authenticated;
grant insert (org_id, email, sailor_name, role, status) on public.org_members to authenticated;
grant update (sailor_name, role) on public.org_members to authenticated;

-- Accept or decline an invitation from the inbox.
create function public.respond_invite(member_id uuid, accept boolean)
returns public.org_members language plpgsql security definer set search_path = '' as $$
declare
  m public.org_members;
  me text := (select u.email from auth.users u where u.id = auth.uid());
  o public.orgs;
begin
  update public.org_members
     set status = case when accept then 'active' else 'declined' end, user_id = auth.uid()
   where id = member_id and status = 'invited'
     and (user_id = auth.uid() or (user_id is null and lower(email) = lower(me)))
  returning * into m;
  if m.id is null then raise exception 'Invitation not found' using errcode = 'P0002'; end if;
  select * into o from public.orgs where id = m.org_id;
  perform public.notify(a.user_id, 'member_joined',
           coalesce(m.sailor_name, me) || case when accept then ' joined ' else ' declined to join ' end || o.name,
           null, '/team', jsonb_build_object('org_id', o.id))
     from public.org_members a where a.org_id = m.org_id and a.role = 'admin' and a.status = 'active';
  return m;
end $$;
revoke execute on function public.respond_invite(uuid, boolean) from public, anon;
grant execute on function public.respond_invite(uuid, boolean) to authenticated;

-- Site admins confirm (or not) that a team really represents its club.
create function public.verify_org(org uuid, approve boolean, note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.orgs;
begin
  if not public.is_admin() then raise exception 'Only admins can verify teams' using errcode = '42501'; end if;
  update public.orgs set verified = approve, verification_note = left(note, 1000) where id = org returning * into o;
  if o.id is null then raise exception 'Team not found' using errcode = 'P0002'; end if;
  perform public.notify(a.user_id, 'org_verified',
           case when approve then o.name || ' is verified' else o.name || ' could not be verified' end,
           note, '/team', jsonb_build_object('org_id', o.id))
     from public.org_members a where a.org_id = o.id and a.role = 'admin' and a.status = 'active';
end $$;
revoke execute on function public.verify_org(uuid, boolean, text) from public, anon;
grant execute on function public.verify_org(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Verification: sail number and team are required; team subscriptions review their own
-- ---------------------------------------------------------------------------

alter table public.sailor_claims
  add column team_key text check (team_key ~ '^[a-z0-9 ]{2,120}$'),
  add column org_id uuid references public.orgs (id) on delete set null;
-- Sailors and parents verify with a sail number and a team; coaches with a team.
alter table public.sailor_claims
  add constraint sailor_claims_details check (
    relationship = 'coach' and home_club is not null
    or relationship in ('self', 'parent') and sail_number is not null and home_club is not null
  ) not valid;
create index sailor_claims_org on public.sailor_claims (org_id) where status = 'pending';

-- Claims now go through submit_claim (which routes them), not direct inserts.
drop policy "claims: submit own" on public.sailor_claims;
revoke insert on public.sailor_claims from authenticated;

drop policy "claims: read own, admins read all" on public.sailor_claims;
create policy "claims: read own, reviewers read theirs" on public.sailor_claims for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin() or (org_id is not null and public.is_org_admin(org_id)));

create function public.submit_claim(
  p_sailor_key text, p_sailor_name text, p_relationship text, p_sail_number text, p_team text,
  p_team_key text, p_techscore_slug text default null, p_evidence text default null
) returns public.sailor_claims language plpgsql security definer set search_path = '' as $$
declare
  c public.sailor_claims;
  o public.orgs;
  who text;
begin
  if auth.uid() is null then raise exception 'Sign in to verify a profile' using errcode = '42501'; end if;
  -- A club with a live team subscription reviews its own members.
  select * into o from public.orgs
   where club_key = p_team_key and subscription_status in ('active', 'past_due') limit 1;
  insert into public.sailor_claims (user_id, sailor_key, sailor_name, relationship, sail_number, home_club, team_key, techscore_slug, evidence, org_id)
  values (auth.uid(), p_sailor_key, p_sailor_name, p_relationship, nullif(trim(p_sail_number), ''), nullif(trim(p_team), ''),
          p_team_key, p_techscore_slug, p_evidence, o.id)
  returning * into c;
  select coalesce(p.display_name, u.email) into who from auth.users u left join public.profiles p on p.id = u.id where u.id = auth.uid();
  if o.id is not null then
    perform public.notify(a.user_id, 'claim_request',
             who || ' asked to verify ' || c.sailor_name || ' with ' || o.name,
             'Sail ' || coalesce(c.sail_number, '—') || ' · ' || case c.relationship when 'self' then 'the sailor' when 'parent' then 'a parent' else 'a coach' end,
             '/team?tab=requests', jsonb_build_object('claim_id', c.id, 'org_id', o.id))
       from public.org_members a where a.org_id = o.id and a.role = 'admin' and a.status = 'active';
  else
    perform public.notify(p.id, 'claim_request', who || ' asked to verify ' || c.sailor_name,
             'Sail ' || coalesce(c.sail_number, '—') || ' · ' || coalesce(c.home_club, ''), '/admin/claims', jsonb_build_object('claim_id', c.id))
       from public.profiles p where p.is_admin;
  end if;
  return c;
end $$;
revoke execute on function public.submit_claim(text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.submit_claim(text, text, text, text, text, text, text, text) to authenticated;

-- Reviewing now also allowed for the team the claim was sent to; approving adds the
-- sailor to that team and tells the claimant either way.
create or replace function public.review_claim(claim_id uuid, approve boolean, note text default null)
returns public.sailor_claims
language plpgsql security definer set search_path = '' as $$
declare
  c public.sailor_claims;
  o public.orgs;
begin
  select * into c from public.sailor_claims where id = claim_id;
  if c.id is null then raise exception 'Claim not found' using errcode = 'P0002'; end if;
  if not (public.is_admin() or (c.org_id is not null and public.is_org_admin(c.org_id))) then
    raise exception 'Only admins can review claims' using errcode = '42501';
  end if;
  update public.sailor_claims
     set status = case when approve then 'approved' else 'rejected' end,
         reviewer_note = left(note, 500), reviewed_by = auth.uid(), reviewed_at = now()
   where id = claim_id
  returning * into c;
  if approve then
    insert into public.claimed_sailors (sailor_key, display_name, home_club, sail_number)
    values (c.sailor_key, c.sailor_name, c.home_club, c.sail_number)
    on conflict (sailor_key) do nothing;
    if c.org_id is not null then
      insert into public.org_members (org_id, user_id, sailor_name, role, status)
      values (c.org_id, c.user_id, c.sailor_name, case c.relationship when 'parent' then 'parent' when 'coach' then 'coach' else 'sailor' end, 'active')
      on conflict (org_id, user_id) where user_id is not null do update set status = 'active', sailor_name = excluded.sailor_name;
    end if;
  else
    delete from public.claimed_sailors s
     where s.sailor_key = c.sailor_key
       and not exists (select 1 from public.sailor_claims x where x.sailor_key = c.sailor_key and x.status = 'approved');
  end if;
  select * into o from public.orgs where id = c.org_id;
  perform public.notify(c.user_id, 'claim_result',
           case when approve then c.sailor_name || ' is verified' else 'We couldn''t verify ' || c.sailor_name end,
           coalesce(note, case when approve and o.id is not null then 'You''re now a member of ' || o.name || '.' end),
           '/account', jsonb_build_object('claim_id', c.id));
  return c;
end $$;

-- ---------------------------------------------------------------------------
-- Invitations: people invited by email before they had an account
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, display_name, account_type, home_club)
  values (
    new.id,
    new.email,
    left(coalesce(new.raw_user_meta_data ->> 'display_name', new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)), 80),
    case when new.raw_user_meta_data ->> 'account_type' in ('sailor', 'parent', 'coach', 'club')
         then new.raw_user_meta_data ->> 'account_type' else 'sailor' end,
    nullif(left(trim(new.raw_user_meta_data ->> 'home_club'), 120), '')
  );
  -- (A sailor's sail number and team from sign-up become a verification request
  -- the first time they sign in; see lib/account.ts.)
  -- Link pending team invitations sent to this email, and put them in the inbox.
  with linked as (
    update public.org_members m set user_id = new.id
     where m.user_id is null and m.status = 'invited' and lower(m.email) = lower(new.email)
    returning m.id, m.org_id
  )
  insert into public.notifications (user_id, kind, title, link, data)
  select new.id, 'org_invite', 'You''re invited to join ' || o.name, '/inbox', jsonb_build_object('member_id', l.id, 'org_id', o.id)
    from linked l join public.orgs o on o.id = l.org_id;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Profile views and badges
-- ---------------------------------------------------------------------------

create table public.sailor_views (
  sailor_key text primary key check (sailor_key ~ '^[a-z0-9 ]{2,80}$'),
  views bigint not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.sailor_views enable row level security;
create policy "views: anyone can read" on public.sailor_views for select to anon, authenticated using (true);
revoke insert, update, delete on public.sailor_views from anon, authenticated;
grant select on public.sailor_views to anon, authenticated;

create function public.record_sailor_view(key text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare n bigint;
begin
  if key !~ '^[a-z0-9 ]{2,80}$' then return null; end if;
  insert into public.sailor_views as v (sailor_key, views) values (key, 1)
  on conflict (sailor_key) do update set views = v.views + 1, updated_at = now()
  returning views into n;
  return n;
end $$;
revoke execute on function public.record_sailor_view(text) from public;
grant execute on function public.record_sailor_view(text) to anon, authenticated;

-- What the site shows next to a name: blue check for a verified sailor, gold
-- when the person who verified it is on a paid plan or on a paying team.
create view public.sailor_badges as
select s.sailor_key, s.display_name, s.bio, s.home_club, s.sail_number, s.class_year, s.boats, s.instagram, s.verified_at,
       coalesce(v.views, 0) as views,
       exists (
         select 1 from public.sailor_claims c join public.profiles p on p.id = c.user_id
          where c.sailor_key = s.sailor_key and c.status = 'approved' and c.relationship in ('self', 'parent')
            and (p.plan <> 'free' or exists (
              select 1 from public.org_members m join public.orgs o on o.id = m.org_id
               where m.user_id = c.user_id and m.status = 'active' and o.subscription_status in ('active', 'past_due')))
       ) as gold
  from public.claimed_sailors s
  left join public.sailor_views v on v.sailor_key = s.sailor_key;
grant select on public.sailor_badges to anon, authenticated;
