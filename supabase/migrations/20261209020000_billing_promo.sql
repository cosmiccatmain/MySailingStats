-- Promo codes that make a plan free, and the Stripe settings the server sets up
-- for itself (webhook signing secret, billing portal), kept out of reach of users.

alter table public.profiles add column if not exists promo_code text;
alter table public.orgs add column if not exists promo_code text;

-- Wrong promo-code tries share the lockout table with the admin password.
alter table public.admin_unlock_attempts add column if not exists kind text not null default 'admin';

create table if not exists public.billing_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
alter table public.billing_settings enable row level security;
revoke all on public.billing_settings from anon, authenticated;
