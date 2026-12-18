-- sailingstats.com: search levels, and the retired Recruiter plan.

-- The Recruiter plan was retired; anyone on it moves to Coach.
update public.profiles set plan = 'coach' where plan = 'recruiter';

-- Which search level answered and whether Fast was on (for pricing and tuning the levels).
alter table public.search_events add column if not exists level text;
alter table public.search_events add column if not exists fast boolean not null default false;
