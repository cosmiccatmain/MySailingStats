-- The deal: Platinum free for 3 days, once per account. Only the server starts
-- or ends a trial; users can't edit these columns.

alter table public.profiles add column if not exists trial_used_at timestamptz;
alter table public.profiles add column if not exists trial_ends_at timestamptz;

-- Any other change of plan (buying one, a promo code, an admin's gift) ends the trial.
create or replace function public.clear_trial_on_plan_change() returns trigger
language plpgsql as $$
begin
  if new.plan is distinct from old.plan and new.trial_ends_at is not distinct from old.trial_ends_at then
    new.trial_ends_at := null;
  end if;
  return new;
end $$;
drop trigger if exists profiles_clear_trial on public.profiles;
create trigger profiles_clear_trial before update on public.profiles
  for each row execute function public.clear_trial_on_plan_change();

-- Gold checks: a finished trial no longer counts as a paid plan.
create or replace view public.sailor_badges as
select s.sailor_key, s.display_name, s.bio, s.home_club, s.sail_number, s.class_year, s.boats, s.instagram, s.verified_at,
       coalesce(v.views, 0) as views,
       exists (
         select 1 from public.sailor_claims c join public.profiles p on p.id = c.user_id
          where c.sailor_key = s.sailor_key and c.status = 'approved' and c.relationship in ('self', 'parent')
            and ((p.plan <> 'free' and (p.trial_ends_at is null or p.trial_ends_at > now())) or exists (
              select 1 from public.org_members m join public.orgs o on o.id = m.org_id
               where m.user_id = c.user_id and m.status = 'active' and o.subscription_status in ('active', 'past_due')))
       ) as gold
  from public.claimed_sailors s
  left join public.sailor_views v on v.sailor_key = s.sailor_key;
grant select on public.sailor_badges to anon, authenticated;
