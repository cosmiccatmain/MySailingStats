-- Free plans given by site admins on the Admin page: who gave it and when.
-- Only the server (service key) writes these; users can't edit them.

alter table public.profiles add column if not exists granted_by uuid references auth.users (id) on delete set null;
alter table public.profiles add column if not exists granted_at timestamptz;
