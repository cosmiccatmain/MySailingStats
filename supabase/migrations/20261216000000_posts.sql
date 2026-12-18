-- probe: to_regclass('public.post_reports') is not null
-- Posts for the Feed (the iOS app now, the website later): short updates from
-- signed-in sailors, parents, coaches and clubs. Anyone can read visible posts;
-- you can write and delete only your own. The author's name and account type
-- come from their profile, never from the client. Anyone signed in can report a
-- post; three reports hide it until an admin looks.

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  author_name text not null default 'Sailor' check (char_length(author_name) between 1 and 80),
  author_type text not null default 'sailor' check (author_type in ('sailor', 'parent', 'coach', 'club')),
  body text not null check (char_length(btrim(body)) between 1 and 500),
  regatta_id text check (regatta_id ~ '^[A-Za-z0-9]{6,20}$'),
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);

create index posts_created_at on public.posts (created_at desc);
create index posts_user_created on public.posts (user_id, created_at desc);

alter table public.posts enable row level security;

create policy "posts: anyone reads visible" on public.posts
  for select to anon, authenticated using (not hidden or user_id = (select auth.uid()) or public.is_admin());
create policy "posts: write own" on public.posts
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "posts: delete own" on public.posts
  for delete to authenticated using (user_id = (select auth.uid()) or public.is_admin());
create policy "posts: admins moderate" on public.posts
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

revoke all on public.posts from anon, authenticated;
grant select on public.posts to anon, authenticated;
grant insert (body, regatta_id) on public.posts to authenticated;
grant delete on public.posts to authenticated;
grant update (hidden) on public.posts to authenticated;

-- Stamp the author from their profile, tidy the text, and slow down floods.
create function public.posts_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  who record;
  recent int;
  today int;
begin
  select coalesce(nullif(btrim(p.display_name), ''), 'Sailor') as name, p.account_type as kind
    into who from public.profiles p where p.id = new.user_id;
  new.author_name := left(coalesce(who.name, 'Sailor'), 80);
  new.author_type := coalesce(who.kind, 'sailor');
  new.body := btrim(regexp_replace(new.body, '\n{3,}', E'\n\n', 'g'));
  new.hidden := false;
  new.created_at := now();

  select count(*) filter (where created_at > now() - interval '10 minutes'),
         count(*) filter (where created_at > now() - interval '1 day')
    into recent, today
    from public.posts where user_id = new.user_id and created_at > now() - interval '1 day';
  if recent >= 5 or today >= 30 then
    raise exception 'You''re posting a lot. Try again in a little while.' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger posts_before_insert before insert on public.posts
  for each row execute function public.posts_before_insert();

-- Reports
create table public.post_reports (
  post_id uuid not null references public.posts (id) on delete cascade,
  reporter uuid not null default auth.uid() references auth.users (id) on delete cascade,
  reason text not null default 'other' check (reason in ('spam', 'abuse', 'inappropriate', 'other')),
  created_at timestamptz not null default now(),
  primary key (post_id, reporter)
);

alter table public.post_reports enable row level security;
create policy "post reports: file own" on public.post_reports
  for insert to authenticated with check (reporter = (select auth.uid()));
create policy "post reports: admins read" on public.post_reports
  for select to authenticated using (public.is_admin());

revoke all on public.post_reports from anon, authenticated;
grant insert (post_id, reason) on public.post_reports to authenticated;
grant select on public.post_reports to authenticated;

create function public.post_reports_after_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.posts set hidden = true
   where id = new.post_id and not hidden
     and (select count(*) from public.post_reports r where r.post_id = new.post_id) >= 3;
  return null;
end $$;

create trigger post_reports_after_insert after insert on public.post_reports
  for each row execute function public.post_reports_after_insert();

revoke execute on function public.posts_before_insert() from public, anon, authenticated;
revoke execute on function public.post_reports_after_insert() from public, anon, authenticated;
