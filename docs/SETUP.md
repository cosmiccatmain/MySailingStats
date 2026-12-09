# Turning on accounts (Supabase) and billing (Stripe)

The site is live at **www.sailingstats.com** (sailingstats.com forwards there).
Accounts switch on as soon as Supabase is connected; until then the site works
without them (demo billing, no sign-in).

## 1. Supabase (accounts, verification, teams, inbox, views)

1. **Connect Supabase to Vercel.** In Supabase: **Project Settings → Integrations
   → Vercel → Add new project connection**, then pick your Supabase project and
   the Vercel project **sailingstats.com**. That copies the database address and
   keys into Vercel (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY`, `POSTGRES_URL_NON_POOLING`, …).

   No SQL to run: every production deploy applies anything new in
   `supabase/migrations/` before building (and skips files you already pasted
   into the SQL editor by hand).

2. **Authentication → URL Configuration** in Supabase:
   - Site URL: `https://www.sailingstats.com`
   - Redirect URLs: `https://www.sailingstats.com/**`, `https://sailingstats.com/**`
     and, for preview deploys, `https://*-jerky-boys.vercel.app/**`

   Without this, confirmation emails link to the wrong place.

3. **Make yourself an admin.** Sign in on the site, go to
   **www.sailingstats.com/admin** and enter the admin password (the
   `ADMIN_PASSWORD` setting in Vercel → sailingstats.com → Settings →
   Environment Variables). Your account stays an admin from then on. Five wrong
   tries lock that account out for 15 minutes. (Alternatively, list admin emails
   in `ADMIN_EMAILS`.) Admins review verification requests and teams there.

4. **Redeploy** (Vercel → Deployments → ⋯ → Redeploy on the latest production
   deploy). The build log shows `[migrate] Done: 3 applied.`

5. **Email sender (before inviting whole teams).** Supabase → Authentication →
   SMTP Settings. The built-in sender only sends a few emails an hour; Resend,
   Postmark or SendGrid all work.

Optional: Google sign-in. Turn on the Google provider in Supabase (needs a
Google Cloud OAuth client), then set `NEXT_PUBLIC_AUTH_GOOGLE=1` in Vercel.

### What switches on
- **Sign in / create account** (email + password, sign-in links, password reset).
  Sign-up asks sailors and parents for the sailor's name, **sail number and team**
  and turns them into a verification request.
- **Verify** buttons next to every unverified sailor. Verified sailors get a
  **blue check**; sailors on a paid plan (or on a paying team) get a **gold check**.
- Requests for clubs with a **Team/TeamPlus** subscription go to that club's
  membership admins (in their inbox and under Team → Requests); others come to
  site admins.
- **Team dashboards** (`/team`): slowest to fastest, top picks, improving
  quickest, members, requests. **Team setup** (`/team/setup`) walks through the
  club, subscribing, club verification and inviting members (email for new people,
  in-app inbox for people with an account).
- **Profile views** on every sailor dashboard.
- The plan, saved sailor and search level follow the account to any device.
- **Popular searches** start ranking what people actually search (a term needs
  3+ searches in two weeks to appear).

## 2. Stripe (real billing)

1. In Stripe: **Developers → API keys → Secret key** (start with the test key,
   `sk_test_…`). When Stripe asks how you'll use it, pick "Building your own
   integration".
2. In Vercel → sailingstats.com → Settings → Environment Variables, add
   `STRIPE_SECRET_KEY` (mark it Sensitive), then redeploy.

That's all. Each production deploy then:
- creates a product and monthly price for every plan in Stripe (once),
- registers the webhook `https://www.sailingstats.com/api/billing/webhook` and
  saves its signing secret in the database,
- sets up the billing portal (change card, invoices, cancel),
- switches the site from demo billing to Stripe Checkout.

The build log shows `[stripe] Set up (test mode): …` the first time and
`[stripe] Up to date` after. Try it with the test card 4242 4242 4242 4242, then
swap in the live key (`sk_live_…`) and redeploy: live mode is set up separately.

### Promo codes
`PROMO_CODES` in Vercel lists the codes, comma-separated (case doesn't matter):
`code` makes any plan free with no end date; `code:60` takes 60% off every
month, through Stripe checkout. Today: `adminunlock,cycteam:60`. People enter
them on the pricing page ("Have a promo code?") or in team setup. Ten wrong
tries lock an account out for 15 minutes. Remove a code to stop new uses;
accounts already on it keep their plan or discount.

### Free subscriptions from the Admin page
On **www.sailingstats.com/admin**, "Free subscriptions" gives any signed-up
account a plan at no cost (no end date), lists everyone who has one, and takes
it back. A free Team or TeamPlus lets that person set up their team without
paying.

## Search levels and credits

| Level | Credits | With Fast ⚡ | What it adds |
|---|---|---|---|
| Breeze | 50 | 75 | Exact names, sail numbers, Clubspot only |
| Gust | 100 | 150 | Close spellings, short first names, Regatta Network, club initials |
| Gale | 200 | 300 | Surname-first names, accents, hyphens, nicknames; merges one sailor's spellings |
| Storm | 400 | 600 | Chinese characters and Cyrillic, split given names, sail-number check for other spellings |

**Auto** picks the level from the query (a sail number → Breeze, an ordinary
name → Gust, a surname-first, accented or long name → Gale or Storm) and, if a
name finds nobody, looks once more a level up when the credits cover it.
**Fast** runs every lookup at once and gives slow sources less time. The
prices live in `lib/search-levels.ts`.

## Checking it
- `npm test`: app logic, including search levels and name matching.
- `npm run test:db`: runs the migrations through the same runner the build uses,
  in an in-memory Postgres, and checks the security rules (60+ checks: nobody can
  make themselves admin, approve their own claim, give themselves a paid plan,
  see other people's claims, and so on).
- `npm run db:migrate`: apply migrations by hand (needs `POSTGRES_URL_NON_POOLING`
  or `DATABASE_URL`).
