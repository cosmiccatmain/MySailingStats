-- probe: exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'claimed_sailors' and column_name = 'qualifications')
-- What a verified sailor says they've qualified for ("2027 Optimist Team Trials,
-- US Youth Champs"). Shown on their profile next to the qualifications found in
-- their results, marked as added by the sailor.

alter table public.claimed_sailors add column if not exists qualifications text
  check (char_length(qualifications) <= 300);

grant update (bio, home_club, sail_number, class_year, boats, instagram, qualifications) on public.claimed_sailors to authenticated;

create or replace view public.sailor_badges as
select s.sailor_key, s.display_name, s.bio, s.home_club, s.sail_number, s.class_year, s.boats, s.instagram, s.verified_at,
       coalesce(v.views, 0) as views,
       exists (
         select 1 from public.sailor_claims c join public.profiles p on p.id = c.user_id
          where c.sailor_key = s.sailor_key and c.status = 'approved' and c.relationship in ('self', 'parent')
            and ((p.plan <> 'free' and (p.trial_ends_at is null or p.trial_ends_at > now())) or exists (
              select 1 from public.org_members m join public.orgs o on o.id = m.org_id
               where m.user_id = c.user_id and m.status = 'active' and o.subscription_status in ('active', 'past_due')))
       ) as gold,
       s.qualifications
  from public.claimed_sailors s
  left join public.sailor_views v on v.sailor_key = s.sailor_key;
grant select on public.sailor_badges to anon, authenticated;
