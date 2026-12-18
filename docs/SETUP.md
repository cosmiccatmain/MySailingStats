# Turning on accounts (Supabase) and billing (Stripe)

Everything is built and deployed. It stays switched off until these keys are
added; until then the site works exactly as before (demo billing, no accounts).

## 1. Supabase (accounts, verification, teams, inbox, views)

1. Create a project at supabase.com. Pick the **East US (North Virginia)** region
   (closest to the site's servers).
2. **SQL Editor → New query**: paste and run each file in `supabase/migrations/`,
   in name order:
   1. `20261207000000_accounts_and_claims.sql`
   2. `20261207010000_teams_badges_billing.sql`
3. **Authentication → URL Configuration**
   - Site URL: `https://mysailingstats.vercel.app`
   - Redirect URLs: add `https://mysailingstats.vercel.app/auth/callback` and
     `http://localhost:3000/auth/callback`
4. **Authentication → Sign In / Providers**: Email is on by default. Keep
   "Confirm email" on.
   - Optional, Google: turn on the Google provider (needs a Google Cloud OAuth
     client), then set `NEXT_PUBLIC_AUTH_GOOGLE=1` in Vercel.
5. **Authentication → SMTP Settings**: Supabase's built-in email only sends a few
   messages an hour, which isn't enough for team invitations. Connect a sender
   (Resend, Postmark or SendGrid all work) before inviting a whole team.
6. **Project Settings → API Keys**: copy the project URL, the publishable key and
   the secret key (it may be called `service_role`).
7. In **Vercel → mysailingstats → Settings → Environment Variables**, add:

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | the project URL |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | the publishable (anon) key |
   | `SUPABASE_SERVICE_ROLE_KEY` | the secret key. **Server only, never share it** |
   | `NEXT_PUBLIC_SITE_URL` | `https://mysailingstats.vercel.app` |

   Then redeploy (Deployments → ⋯ → Redeploy).
8. Sign up on the site, then make yourself an admin (SQL Editor):

   ```sql
   update public.profiles set is_admin = true where email = 'you@example.com';
   ```

   Admins review verification requests and teams at `/admin/claims` (and get
   them in their inbox).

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
- The plan, saved sailor and Recruiter board are saved to the account.
- **Popular searches** start ranking what people actually search (a term needs
  3+ searches in two weeks to appear).

## 2. Stripe (real billing)

1. In Stripe, create a **Product** for each plan with a **monthly recurring
   price**: Boater $7.99, Parent $14.99, Platinum $39.99, Coach $59,
   Recruiter $99, Team $149, TeamPlus $299.
2. **Developers → Webhooks → Add endpoint**:
   `https://mysailingstats.vercel.app/api/billing/webhook` with events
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

## Checking it
- `npm test`: app logic.
- `npm run test:db`: runs both migrations in an in-memory Postgres and checks the
  security rules (60+ checks: nobody can make themselves admin, approve their own
  claim, give themselves a paid plan, see other people's claims, and so on).
