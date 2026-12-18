# sailingstats.com

**The global sailing search.** Search regattas, sailors, boats, coaches and clubs from one box, then open
any sailor's full dashboard: every regatta and race, fleet-strength ratings, Multi Compare and club team
results.

## Pages

| Route | What |
|---|---|
| `/` | Landing page + search box |
| `/search?q=&type=` | Results across sources (`lib/search.ts`, API `/api/search`) |
| `/dashboard?name=First+Last` | A sailor's dashboard (DashboardGo / DashboardPlus) |
| `/regatta/<id>`, `/club/<id>` | Clubspot regatta results and club pages |
| `/pricing` | Plans — Personal (Boater, Parent, Platinum) ⇄ Enterprise (Coach, Team/TeamPlus, Club) |

### Search sources

- **Clubspot** (includes every USODA event): regattas by keyword and clubs from Clubspot's index;
  sailors, coaches and boats (sail number or boat name) from our sailor index of public results, plus
  Clubspot's own registrations for events before 2021 (see "Sailor index" below).
- **Regatta Network**: the public event calendar (`lib/regattanetwork.ts`), linked out to the event page.

### Search behaviour

- A full name ("First Last") returns one **best match** with instant stats (`/api/quick`: registrations plus
  finishes from the 10 most recent regattas). A near-miss spelling is offered only when nobody matches
  exactly; other people with the same surname are collapsed.
- Club names fold spelled-out suffixes ("California YC" = "California Yacht Club", `lib/clubs.ts`). Bare
  initials ("CYC") are never trusted on their own: in search they're listed as possible matches, and in team
  results an abbreviation joins a full name only when it's the only club in the data with those initials.

### Credits and plans

Every search costs 100 credits; loading a sailor's history costs 100 the first time each month. Everyone
starts with 500 free credits. Plans (`lib/plans.ts`) set the monthly allowance and unlock features:
Club Search and CSV export (Boater+), Multi Compare (Parent: 3 sailors, Platinum: 6, enterprise more),
DashboardPlus — ratings, insights, Rival Radar (Platinum and enterprise).

**Billing is not connected.** The wallet (`lib/wallet.ts`) lives in the browser's localStorage and
choosing a plan activates it immediately — it's a demo of the product, not real enforcement. Hook up a
payment provider (e.g. Stripe Checkout + a server-side wallet) before charging anyone. The Club plan's
"Contact sales" composes an email to `NEXT_PUBLIC_SALES_EMAIL`.

## How it gets the data

usoda.org and most US yacht-club regatta sites run on Clubspot, whose pages render in the browser from a
public API. The app calls the same endpoints server-side (`lib/clubspot.ts`):

| What | Endpoint |
|---|---|
| Every regatta the sailor raced in, at any club | Our sailor index (`sailor_entries`, below), matched on last name then first name; plus Parse class `registrations` for events before 2021 |
| Scores for the class (fleet) they sailed | `results.theclubspot.com/clubspot-results-v3` (≤ 2024) / `-v5` (2025+) |

### Sailor index

Clubspot made its registrations private from 2021 on, so a name search there finds no current sailor.
Results are still public and name every boat's skipper and crew, so `lib/sailor-indexer.ts` copies them
into Supabase (`sailor_entries`, one row per sailor per regatta; migration `*_sailor_index.sql`), and
`lib/registrations.ts` searches there first. Upcoming regattas aren't in it: results start once racing does.

- **Daily job**: Vercel Cron calls `/api/cron/index-sailors` (`vercel.json`). It refreshes regattas from
  the last 10 days, retries failed ones, then works back through older seasons to 2019, four requests at
  a time, within about four minutes. Needs `CRON_SECRET` set in Vercel (any long random string; Vercel
  sends it to the route) and `SUPABASE_SERVICE_ROLE_KEY`.
- **First backfill, faster**: `vercel env pull .env.local`, then
  `npx tsx --env-file=.env.local scripts/index-sailors.ts --minutes 60`. It reads about six regattas a
  second; the backfill to 2019 takes roughly an hour. `--dry` reads into memory only and writes nothing.

The sailor's row is matched by registration id, so there's no guessing between same-named sailors in one
event. Clubspot returns raw race scores without placings, so `lib/standings.ts` ranks them the way
Clubspot's results pages do:

- events with qualifying + finals: every boat in a better finals tier places ahead of every boat in a
  worse one. Tiers are found from qualifying ranks, so parallel splits (e.g. "Silver A/B/C" at the 2025
  Nationals) are merged and scored together;
- within a tier, by net points, ties broken with RRS A8 (best scores excluding discards, then last race);
- boats with no scored race are left out.

**Verified** boat-for-boat against Clubspot's rendered results (headless browser) for 7 events — 2024 and
2025 Nationals, 2024 Atlantic Coast Gold, Gibson Island RWB, AYC Junior Annual RWB, SSA Sandy MacVickar,
Wianno YC: 929 of 931 boats identical; the 2 others are all-DNC boats whose order is arbitrary.

## Features

- **Overview** — stat tiles, automatic insights, charts: results by fleet level (performance rating /
  % beaten / boats beaten), Championship vs Green, rating over time, every race, early vs late races,
  finish distribution, by season, and a fleet-level summary table.
- **Ratings** (`lib/rating.ts`) — multi-player Elo over every race of every fleet loaded: each race is a
  set of head-to-heads between boats in the same start. New sailors are seeded by fleet level
  (Championship 1500, RWB 1300, Open 1250, Green 1000), so a mid-fleet Championship result rates above a
  Green fleet win. A per-regatta performance rating = field strength ± 400 × (share of head-to-heads won − ½).
- **Regattas** — every regatta with race-by-race scores and the full leaderboard (you, club-mates, the
  boats around you), sortable by date, rating or finish.
- **Races** — every race you've sailed; CSV download.
- **Compare** — your most frequent rivals with win/loss records; compare with any sailor (their full
  Clubspot history is loaded): head-to-head regattas and same-start races, ratings over time, shared
  regattas with both boats highlighted.
- **Clubs** — search any club seen in your regattas: team score (sum of the best 3 places) and rank at
  each regatta, full club standings, club performance over time, and the club's sailors.
- Filters: season, Green fleet, other boats (420s etc.).

## Using it

Enter your name as it appears on registrations. Matches are kept in `localStorage`, and "Check for new
results" only re-checks regattas that aren't final yet. Share a view with `?name=First+Last`.
Set `NEXT_PUBLIC_DEFAULT_SAILOR` to pre-fill the sailor.

## Develop

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # scoring/matching unit tests
npm run typecheck
```

## Accounts and billing

Sign-in, profile verification (blue and gold checks), team dashboards, the inbox and Stripe billing are built in and switch on when their keys are set. See [docs/SETUP.md](docs/SETUP.md).
