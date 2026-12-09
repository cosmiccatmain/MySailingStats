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

1. In Stripe, create a **Product** for each plan with a **monthly recurring
   price**: Boater $7.99, Parent $14.99, Platinum $39.99, Coach $59, Team $149,
   TeamPlus $299.
2. **Developers → Webhooks → Add endpoint**:
   `https://www.sailingstats.com/api/billing/webhook` with events
   `checkout.session.completed`, `customer.subscription.updated`,
   `customer.subscription.deleted`. Copy its signing secret.
3. **Settings → Billing → Customer portal**: turn it on (lets people change card,
   switch plan or cancel).
4. Add to Vercel and redeploy:

   | Name | Value |
   |---|---|
   | `STRIPE_SECRET_KEY` | `sk_live_…` (or `sk_test_…` to try it first) |
   | `STRIPE_WEBHOOK_SECRET` | `whsec_…` |
   | `STRIPE_PRICE_BOATER` … `STRIPE_PRICE_TEAMPLUS` | each plan's `price_…` id (see `.env.example`) |
   | `NEXT_PUBLIC_BILLING` | `stripe` |

Supabase must be on first: checkout needs an account to attach the plan to.
Start with test keys and a test card (4242 4242 4242 4242) before going live.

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
