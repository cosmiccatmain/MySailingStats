-- Tries at the admin password (/admin), so guessing it gets locked out.
-- Only the server (service key) reads or writes this table.

create table if not exists public.admin_unlock_attempts (
  id bigserial primary key,
  user_id uuid references auth.users (id) on delete cascade,
  ip text,
  ok boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists admin_unlock_attempts_recent on public.admin_unlock_attempts (created_at);
alter table public.admin_unlock_attempts enable row level security;
revoke all on public.admin_unlock_attempts from anon, authenticated;
revoke all on sequence public.admin_unlock_attempts_id_seq from anon, authenticated;
