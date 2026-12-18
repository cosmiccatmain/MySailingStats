// Applies every migration to an in-memory Postgres (PGlite) with stand-ins for
// Supabase's auth schema and roles, then checks the security rules. `npm run test:db`
import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { migrate } from '../../scripts/migrate.mjs';
const db = new PGlite();
const ok = (m) => console.log('  ok  ', m);
const bad = (m) => { console.log('  FAIL', m); process.exitCode = 1; };
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}', email_confirmed_at timestamptz);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  -- Supabase's default privileges on public tables
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`);
// Through the same runner the production build uses (scripts/migrate.mjs).
const adapter = (d) => ({ exec: (sql) => d.exec(sql), query: (sql, params) => d.query(sql, params) });
const quiet = () => {};
const first = await migrate(adapter(db), { log: quiet });
first.length === readdirSync(new URL('../migrations/', import.meta.url)).filter((f) => f.endsWith('.sql')).length ? ok(`runner applied ${first.length} migrations`) : bad('runner: ' + first.join());
(await migrate(adapter(db), { log: quiet })).length === 0 ? ok('runner is idempotent (second run applies nothing)') : bad('runner re-applied');
// Pasted into the SQL editor by hand, then the runner: recorded, not run twice.
{
  const hand = new PGlite();
  await hand.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;`).catch(() => {});
  await hand.exec(`create schema auth; create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}', email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;`);
  const dir = new URL('../migrations/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files.slice(0, 2)) await hand.exec(readFileSync(new URL(f, dir), 'utf8'));
  const logs = [];
  const ran = await migrate(adapter(hand), { log: (m) => logs.push(m) });
  ran.length === files.length - 2 && logs.filter((l) => l.includes('already in the database')).length === 2
    ? ok('hand-applied migrations are recorded, newer ones run')
    : bad('probe: ' + JSON.stringify({ ran, logs }));
}
const A = '11111111-1111-1111-1111-111111111111', B = '22222222-2222-2222-2222-222222222222', C = '33333333-3333-3333-3333-333333333333';
await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1,'a@x.com','{"display_name":"Alex","account_type":"parent"}'),($2,'b@x.com','{"account_type":"hacker"}'),($3,'c@x.com','{}')`, [A, B, C]);
const p = await db.query(`select id, display_name, account_type, email from public.profiles order by id`);
p.rows.length === 3 && p.rows[0].display_name === 'Alex' && p.rows[1].display_name === 'b' && p.rows[0].account_type === 'parent' && p.rows[1].account_type === 'sailor' && p.rows[0].email === 'a@x.com' ? ok('profiles created by trigger (type from sign-up, junk types ignored)') : bad(JSON.stringify(p.rows));
const as = async (uid, role, sql, params = []) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false); set role ${role};`);
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); }
};
const expectErr = async (label, f) => { try { await f(); bad(label + ' (no error)'); } catch (e) { ok(label + ' → ' + e.message.split('\n')[0]); } };
// profiles
const u1 = await as(A, 'authenticated', `update public.profiles set display_name='Alexander', app_state='{"x":1}' where id=$1 returning display_name`, [A]);
u1.rows[0]?.display_name === 'Alexander' ? ok('user edits own profile') : bad('own profile edit');
await expectErr('user cannot make self admin', () => as(A, 'authenticated', `update public.profiles set is_admin=true where id=$1`, [A]));
const peek = await as(A, 'authenticated', `select id from public.profiles`);
peek.rows.length === 1 ? ok('user sees only own profile') : bad('profile visibility ' + peek.rows.length);
const other = await as(A, 'authenticated', `update public.profiles set display_name='hack' where id=$1`, [B]);
other.affectedRows === 0 ? ok('user cannot edit others') : bad('edited other profile');
// claims (through submit_claim, which routes them)
const submit = (uid, name, rel, sail, team, teamKey) => as(uid, 'authenticated', `select * from public.submit_claim($1,$2,$3,$4,$5,$6)`, [name.toLowerCase(), name, rel, sail, team, teamKey]);
const c1 = await submit(A, 'Margot McGeagh', 'self', '22179', 'Annapolis Yacht Club', 'annapolis yacht club');
c1.rows[0].status === 'pending' && c1.rows[0].user_id === A && c1.rows[0].org_id === null ? ok('claim submitted as pending, owned by caller') : bad(JSON.stringify(c1.rows));
await expectErr('verification needs a sail number', () => submit(C, 'Some Sailor', 'self', '', 'Annapolis Yacht Club', 'annapolis yacht club'));
await expectErr('verification needs a team', () => submit(C, 'Some Sailor', 'parent', '123', '', null));
await expectErr('direct inserts are closed', () => as(C, 'authenticated', `insert into public.sailor_claims (sailor_key, sailor_name, relationship, sail_number, home_club) values ('x y','X Y','self','1','T')`));
await expectErr('anon cannot submit', () => as(null, 'anon', `select * from public.submit_claim('x y','X Y','self','1','T','t')`));
await expectErr('bad sailor key rejected', () => submit(C, 'Bad Key!', 'self', '1', 'Team', 'team'));
await expectErr('user cannot update claim status', () => as(A, 'authenticated', `update public.sailor_claims set status='approved'`));
const cs = await as(C, 'authenticated', `select * from public.sailor_claims`);
cs.rows.length === 0 ? ok("users can't see others' claims") : bad('claim leak');
await expectErr('non-admin cannot review', () => as(A, 'authenticated', `select * from public.review_claim($1, true)`, [c1.rows[0].id]));
await expectErr('anon cannot review', () => as(null, 'anon', `select * from public.review_claim($1, true)`, [c1.rows[0].id]));
await db.query(`update public.profiles set is_admin=true where id=$1`, [B]);
// claims made before B was admin don't notify; a new one does
const all = await as(B, 'authenticated', `select id from public.sailor_claims`);
all.rows.length === 1 ? ok('admin sees all claims') : bad('admin visibility');
const r = await as(B, 'authenticated', `select status, reviewed_by from public.review_claim($1, true, 'Sail number matches')`, [c1.rows[0].id]);
r.rows[0].status === 'approved' && r.rows[0].reviewed_by === B ? ok('admin approves claim') : bad(JSON.stringify(r.rows));
const inboxA = await as(A, 'authenticated', `select kind, title from public.notifications`);
inboxA.rows.some((n) => n.kind === 'claim_result' && /verified/.test(n.title)) ? ok('claimant gets an inbox message') : bad(JSON.stringify(inboxA.rows));
const pub = await as(null, 'anon', `select display_name, sail_number, gold, views from public.sailor_badges`);
pub.rows[0]?.display_name === 'Margot McGeagh' && pub.rows[0].sail_number === '22179' && pub.rows[0].gold === false ? ok('verified sailor shows a blue check (free plan)') : bad(JSON.stringify(pub.rows));
await db.query(`update public.profiles set plan='parent' where id=$1`, [A]);
const gold = await as(null, 'anon', `select gold from public.sailor_badges`);
gold.rows[0].gold === true ? ok('paid plan turns the check gold') : bad('gold');
await db.query(`update public.profiles set plan='platinum', trial_ends_at=now() + interval '3 days' where id=$1`, [A]);
const tOn = await as(null, 'anon', `select gold from public.sailor_badges`);
await db.query(`update public.profiles set trial_ends_at=now() - interval '1 minute' where id=$1`, [A]);
const tOff = await as(null, 'anon', `select gold from public.sailor_badges`);
tOn.rows[0].gold === true && tOff.rows[0].gold === false ? ok('a Platinum trial is gold only until it ends') : bad('trial gold ' + JSON.stringify([tOn.rows, tOff.rows]));
await db.query(`update public.profiles set plan='parent' where id=$1`, [A]);
const cleared = await db.query(`select trial_ends_at from public.profiles where id=$1`, [A]);
cleared.rows[0].trial_ends_at === null ? ok('choosing another plan ends the trial') : bad('trial not cleared');
await expectErr('users cannot start their own trial', () => as(A, 'authenticated', `update public.profiles set trial_ends_at=now() + interval '30 days' where id=$1`, [A]));
await expectErr('users cannot give themselves a paid plan', () => as(A, 'authenticated', `update public.profiles set plan='platinum' where id=$1`, [A]));
const ed = await as(A, 'authenticated', `update public.claimed_sailors set bio='Opti sailor from Annapolis', class_year=2029 where sailor_key='margot mcgeagh' returning bio`);
ed.rows.length === 1 ? ok('owner edits public card') : bad('owner edit');
const ed2 = await as(C, 'authenticated', `update public.claimed_sailors set bio='hacked' where sailor_key='margot mcgeagh'`);
ed2.affectedRows === 0 ? ok('stranger cannot edit public card') : bad('stranger edited');
const q = await as(A, 'authenticated', `update public.claimed_sailors set qualifications='2027 Optimist Team Trials' where sailor_key='margot mcgeagh' returning qualifications`);
const qb = await as(C, 'anon', `select qualifications from public.sailor_badges where sailor_key='margot mcgeagh'`);
q.rows.length === 1 && qb.rows[0]?.qualifications === '2027 Optimist Team Trials' ? ok('owner adds qualifications; anyone sees them on the badge') : bad('qualifications ' + JSON.stringify(qb.rows));
await expectErr('qualifications are capped at 300 characters', () => as(A, 'authenticated', `update public.claimed_sailors set qualifications=repeat('x', 301) where sailor_key='margot mcgeagh'`));
await expectErr('owner cannot change verified name', () => as(A, 'authenticated', `update public.claimed_sailors set display_name='Someone Else'`));
const c2 = await submit(C, 'Margot McGeagh', 'self', '22179', 'Annapolis Yacht Club', 'annapolis yacht club');
const inboxB = await as(B, 'authenticated', `select kind, link from public.notifications`);
inboxB.rows.some((n) => n.kind === 'claim_request' && n.link === '/admin/claims') ? ok('site admins are told about claims without a team') : bad(JSON.stringify(inboxB.rows));
await expectErr('only one approved "this is me" per sailor', () => as(B, 'authenticated', `select * from public.review_claim($1, true)`, [c2.rows[0].id]));
const del = await as(C, 'authenticated', `delete from public.sailor_claims where id=$1`, [c2.rows[0].id]);
del.affectedRows === 1 ? ok('user withdraws own pending claim') : bad('withdraw');
// views
const v1 = await as(null, 'anon', `select public.record_sailor_view('margot mcgeagh') n`);
const v2 = await as(null, 'anon', `select public.record_sailor_view('margot mcgeagh') n`);
Number(v2.rows[0].n) === Number(v1.rows[0].n) + 1 ? ok('profile views count up for anyone') : bad('views');
const bad1 = await as(null, 'anon', `select public.record_sailor_view('DROP TABLE') n`);
bad1.rows[0].n === null ? ok('junk view keys are ignored') : bad('view key');
await expectErr('views cannot be set directly', () => as(null, 'anon', `update public.sailor_views set views = 1000000`));
// revoke: reject the approved claim removes the card
await as(B, 'authenticated', `select * from public.review_claim($1, false, 'Revoked')`, [c1.rows[0].id]);
const gone = await db.query(`select count(*)::int n from public.claimed_sailors`);
gone.rows[0].n === 0 ? ok('rejecting last approved claim removes the card') : bad('card remains');

// teams: a club with a live team subscription reviews its own members
const D = '44444444-4444-4444-4444-444444444444', E = '55555555-5555-5555-5555-555555555555';
await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1,'coach@ayc.org','{"home_club":"Annapolis Yacht Club","account_type":"coach"}'),($2,'kid@x.com','{}')`, [D, E]);
const pd = await db.query(`select home_club, account_type from public.profiles where id=$1`, [D]);
pd.rows[0].home_club === 'Annapolis Yacht Club' && pd.rows[0].account_type === 'coach' ? ok('team from sign-up is saved on the profile') : bad(JSON.stringify(pd.rows));
const org = await db.query(`insert into public.orgs (name, club_key, plan, subscription_status, created_by) values ('Annapolis Yacht Club','annapolis yacht club','teamplus','active',$1) returning id`, [D]);
const O = org.rows[0].id;
await db.query(`insert into public.org_members (org_id, user_id, role, status) values ($1,$2,'admin','active')`, [O, D]);
await expectErr('a second live team for the same club is refused', () => db.query(`insert into public.orgs (name, club_key, plan, subscription_status) values ('AYC','annapolis yacht club','team','active')`));
const anonOrg = await as(null, 'anon', `select name, verified from public.orgs`);
anonOrg.rows.length === 1 ? ok('team names are public') : bad('orgs read');
await expectErr('billing ids are private', () => as(null, 'anon', `select stripe_customer_id from public.orgs`));
const ce = await submit(E, 'Kid Sailor', 'self', '30001', 'Annapolis YC', 'annapolis yacht club');
ce.rows[0].org_id === O ? ok('claim with that club goes to the team') : bad('routing ' + JSON.stringify(ce.rows));
const inboxD = await as(D, 'authenticated', `select kind, link from public.notifications`);
inboxD.rows.some((n) => n.kind === 'claim_request' && n.link.startsWith('/team')) ? ok("the team's membership admins get the request") : bad(JSON.stringify(inboxD.rows));
const seeD = await as(D, 'authenticated', `select id from public.sailor_claims`);
seeD.rows.length === 1 ? ok('team admins see only their requests') : bad('org admin visibility ' + seeD.rows.length);
await expectErr('team admins cannot review other claims', () => as(D, 'authenticated', `select * from public.review_claim($1, true)`, [c1.rows[0].id]));
const okE = await as(D, 'authenticated', `select status from public.review_claim($1, true, null)`, [ce.rows[0].id]);
okE.rows[0].status === 'approved' ? ok('team admin approves the member') : bad('org approve');
const mem = await as(E, 'authenticated', `select role, status from public.org_members where user_id=$1`, [E]);
mem.rows[0]?.status === 'active' && mem.rows[0].role === 'sailor' ? ok('approved sailor joins the team') : bad(JSON.stringify(mem.rows));
const kidBadge = await as(null, 'anon', `select gold from public.sailor_badges where sailor_key='kid sailor'`);
kidBadge.rows[0]?.gold === true ? ok("a paying team's verified sailors get gold checks") : bad(JSON.stringify(kidBadge.rows));
// roster and invitations
const roster = await as(D, 'authenticated', `insert into public.org_members (org_id, sailor_name, role, status) values ($1,'Roster Only','sailor','active') returning id`, [O]);
roster.rows.length === 1 ? ok('team admins add roster members') : bad('roster');
await expectErr('nobody else can add members', () => as(E, 'authenticated', `insert into public.org_members (org_id, sailor_name) values ($1,'Sneaky')`, [O]));
await expectErr('email members start as invited', () => as(D, 'authenticated', `insert into public.org_members (org_id, email, role, status) values ($1,'new@x.com','sailor','active')`, [O]));
const promo = await as(E, 'authenticated', `update public.org_members set role='admin' where user_id=$1`, [E]);
const roleE = await db.query(`select role from public.org_members where user_id=$1`, [E]);
promo.affectedRows === 0 && roleE.rows[0].role === 'sailor' ? ok('members cannot promote themselves') : bad('self-promotion');
const inv = await as(D, 'authenticated', `insert into public.org_members (org_id, email, sailor_name, role, status) values ($1,'new@x.com','New Kid','sailor','invited') returning id`, [O]);
const F = '66666666-6666-6666-6666-666666666666';
await db.query(`insert into auth.users (id, email) values ($1,'NEW@x.com')`, [F]);
const inboxF = await as(F, 'authenticated', `select kind, data from public.notifications`);
inboxF.rows[0]?.kind === 'org_invite' ? ok('signing up links the email invitation and puts it in the inbox') : bad(JSON.stringify(inboxF.rows));
const acc = await as(F, 'authenticated', `select status from public.respond_invite($1, true)`, [inv.rows[0].id]);
acc.rows[0].status === 'active' ? ok('invitee accepts from the inbox') : bad('accept');
const joined = await as(D, 'authenticated', `select title from public.notifications where kind='member_joined'`);
joined.rows.length === 1 ? ok('admins hear that they joined') : bad('joined notice');
await expectErr('strangers cannot accept invitations', () => as(C, 'authenticated', `select * from public.respond_invite($1, true)`, [inv.rows[0].id]));
const seeTeam = await as(C, 'authenticated', `select id from public.org_members`);
seeTeam.rows.length === 0 ? ok("outsiders can't see the roster") : bad('roster leak');
await expectErr('team admins cannot verify their own club', () => as(D, 'authenticated', `select public.verify_org($1, true)`, [O]));
await as(B, 'authenticated', `select public.verify_org($1, true, 'Checked with the club office')`, [O]);
const ver = await db.query(`select verified from public.orgs where id=$1`, [O]);
ver.rows[0].verified ? ok('site admin verifies the club') : bad('verify org');
const rd = await as(D, 'authenticated', `update public.notifications set read_at=now() where user_id=$1`, [D]);
rd.affectedRows > 0 ? ok('inbox items can be marked read') : bad('read');
await expectErr('inbox items cannot be rewritten', () => as(D, 'authenticated', `update public.notifications set title='x'`));

// search events
await expectErr('signed-in users cannot read admin password tries', () => as(A, 'authenticated', `select * from public.admin_unlock_attempts`));
await expectErr('signed-in users cannot add admin password tries', () => as(A, 'authenticated', `insert into public.admin_unlock_attempts (user_id, ok) values ($1, true)`, [A]));
await expectErr('signed-in users cannot read billing settings', () => as(A, 'authenticated', `select * from public.billing_settings`));
await expectErr('users cannot give themselves a promo code', () => as(A, 'authenticated', `update public.profiles set promo_code='adminunlock' where id=$1`, [A]));
await expectErr('users cannot give themselves a free plan', () => as(A, 'authenticated', `update public.profiles set granted_by=$1 where id=$1`, [A]));
await expectErr('anon cannot read search log', () => as(null, 'anon', `select * from public.search_events`));
await expectErr('anon cannot call popular_searches', () => as(null, 'anon', `select * from public.popular_searches()`));
for (const [q, n] of [['Orange Bowl', 4], ['orange  bowl', 1], ['Margot McGeagh', 1], ['22179', 3]]) for (let i = 0; i < n; i++) await db.query(`insert into public.search_events (q, q_norm, kind, results) values ($1, lower(regexp_replace($1,'\\s+',' ','g')), 'all', 5)`, [q]);
const pop = await as(null, 'service_role', `select * from public.popular_searches(14, 3, 8)`);
JSON.stringify(pop.rows.map((x) => [x.q, Number(x.searches)])) === JSON.stringify([['orange  bowl', 5], ['22179', 3]]) ? ok('popular_searches groups terms and hides rare ones: ' + JSON.stringify(pop.rows.map((x) => [x.q, Number(x.searches)]))) : bad(JSON.stringify(pop.rows));
// posts
{
  const mine = await as(A, 'authenticated', `insert into public.posts (body) values ($1) returning id, author_name, author_type, user_id, hidden`, ['  Great racing today!  ']);
  const row = mine.rows[0];
  row?.author_name === 'Alexander' && row.author_type === 'parent' && row.user_id === A && !row.hidden ? ok('post is stamped with the author from their profile') : bad(JSON.stringify(mine.rows));
  const body = await db.query(`select body from public.posts where id=$1`, [row.id]);
  body.rows[0].body === 'Great racing today!' ? ok('post text is trimmed') : bad(JSON.stringify(body.rows));
  await expectErr('users cannot pick their own author name', () => as(A, 'authenticated', `insert into public.posts (body, author_name) values ('hi', 'USODA')`));
  await expectErr('users cannot post as someone else', () => as(A, 'authenticated', `insert into public.posts (body, user_id) values ('hi', $1)`, [C]));
  await expectErr('anon cannot post', () => as(null, 'anon', `insert into public.posts (body) values ('hi')`));
  await expectErr('empty posts are refused', () => as(A, 'authenticated', `insert into public.posts (body) values ('   ')`));
  await expectErr('posts over 500 characters are refused', () => as(A, 'authenticated', `insert into public.posts (body) values ($1)`, ['x'.repeat(501)]));
  const seen = await as(null, 'anon', `select id from public.posts`);
  seen.rows.length === 1 ? ok('anyone can read visible posts') : bad('anon read ' + seen.rows.length);
  const del = await as(C, 'authenticated', `delete from public.posts where id=$1`, [row.id]);
  del.affectedRows === 0 ? ok("users cannot delete others' posts") : bad('deleted other post');
  const hide = await as(C, 'authenticated', `update public.posts set hidden=true where id=$1`, [row.id]);
  hide.affectedRows === 0 ? ok('non-admins cannot hide posts') : bad('non-admin hid post');
  for (let i = 0; i < 4; i++) await as(A, 'authenticated', `insert into public.posts (body) values ($1)`, ['post ' + i]);
  await expectErr('a sixth post within 10 minutes is refused', () => as(A, 'authenticated', `insert into public.posts (body) values ('one more')`));
  // reports: three hide a post; the reporter list is private
  await as(C, 'authenticated', `insert into public.post_reports (post_id, reason) values ($1, 'spam')`, [row.id]);
  await expectErr('a user reports a post only once', () => as(C, 'authenticated', `insert into public.post_reports (post_id) values ($1)`, [row.id]));
  await expectErr('users cannot read reports', () => as(C, 'authenticated', `select * from public.post_reports`).then((r) => { if (r.rows.length === 0) throw new Error('no rows visible'); }));
  await as(B, 'authenticated', `insert into public.post_reports (post_id) values ($1)`, [row.id]);
  const still = await db.query(`select hidden from public.posts where id=$1`, [row.id]);
  !still.rows[0].hidden ? ok('two reports leave a post up') : bad('hid after two');
  await as(A, 'authenticated', `insert into public.post_reports (post_id) values ($1)`, [row.id]);
  const gone = await as(null, 'anon', `select id from public.posts where id=$1`, [row.id]);
  gone.rows.length === 0 ? ok('three reports hide a post from everyone else') : bad('still visible');
  const own = await as(A, 'authenticated', `select id from public.posts where id=$1`, [row.id]);
  own.rows.length === 1 ? ok('the author still sees their hidden post') : bad('author lost post');
  const back = await as(B, 'authenticated', `update public.posts set hidden=false where id=$1`, [row.id]);
  back.affectedRows === 1 ? ok('admins can restore a post') : bad('admin restore');
  const mineDel = await as(A, 'authenticated', `delete from public.posts where id=$1`, [row.id]);
  mineDel.affectedRows === 1 ? ok('users delete their own posts') : bad('own delete');
}
// sailor index
{
  const reg = { regatta_id: 'RG1', regatta_name: 'Sugar Bowl', start_date: '2026-11-26T05:00:00Z' };
  const row = (id, first, last, extra = {}) => ({ id, registration_id: id.split(':')[0], first_name: first, last_name: last, sail: 'usa 22853', regatta_name: 'Sugar Bowl', regatta_start: '2026-11-26T05:00:00Z', host_club: 'USODA', class_id: 'C1', class_name: 'Opti Championship', scoring_method: 'low_point', ...extra });
  await expectErr('signed-in users cannot write the sailor index', () => as(A, 'authenticated', `select public.replace_sailor_regatta($1, $2)`, [reg, JSON.stringify([row('R1', 'X', 'Y')])]));
  const n1 = await as(null, 'service_role', `select public.replace_sailor_regatta($1, $2) n`, [reg, JSON.stringify([row('R1', 'Sofia ', 'Fantarella'), row('R2', 'Mason', 'Lim'), row('R2:1', 'Ann', 'Lim', { role: 'crew' })])]);
  n1.rows[0].n === 3 ? ok('service role indexes a regatta') : bad('index rows ' + JSON.stringify(n1.rows));
  const found = await db.query(`select id, first_lc, last_lc, sail_uc from public.sailor_entries where last_lc in ('fantarella') or last_lc like 'li%' order by id`);
  JSON.stringify(found.rows.map((r) => [r.id, r.first_lc, r.sail_uc])) === JSON.stringify([['R1', 'sofia', 'USA22853'], ['R2', 'mason', 'USA22853'], ['R2:1', 'ann', 'USA22853']]) ? ok('names and sail numbers are searchable in lower/upper case') : bad(JSON.stringify(found.rows));
  await as(null, 'service_role', `select public.replace_sailor_regatta($1, $2)`, [reg, JSON.stringify([row('R1', 'Sofia', 'Fantarella')])]);
  const after = await db.query(`select (select count(*)::int from public.sailor_entries where regatta_id='RG1') n, (select entries from public.sailor_index_regattas where regatta_id='RG1') e, (select status from public.sailor_index_regattas where regatta_id='RG1') s`);
  after.rows[0].n === 1 && after.rows[0].e === 1 && after.rows[0].s === 'indexed' ? ok('re-indexing a regatta replaces its entries') : bad(JSON.stringify(after.rows));
  await as(null, 'service_role', `select public.replace_sailor_regatta($1, '[]')`, [{ ...reg, regatta_id: 'RG2', status: 'skipped' }]);
  const sk = await db.query(`select status, entries from public.sailor_index_regattas where regatta_id='RG2'`);
  sk.rows[0]?.status === 'skipped' && sk.rows[0].entries === 0 ? ok('skipped regattas are recorded') : bad(JSON.stringify(sk.rows));
  await expectErr('anon cannot read the sailor index', () => as(null, 'anon', `select * from public.sailor_entries`));
  await expectErr('signed-in users cannot read the sailor index', () => as(A, 'authenticated', `select * from public.sailor_entries`));
  await expectErr('signed-in users cannot move the backfill cursor', () => as(A, 'authenticated', `insert into public.sailor_index_state (key, value) values ('x', 'y')`));
}
// cascade
await db.query(`delete from auth.users where id=$1`, [A]);
const left = await db.query(`select (select count(*) from public.profiles where id=$1)::int p, (select count(*) from public.sailor_claims where user_id=$1)::int c`, [A]);
left.rows[0].p === 0 && left.rows[0].c === 0 ? ok('deleting an account removes its profile and claims') : bad('cascade');
const adm = await as(B, 'authenticated', `select count(*)::int n from public.profiles`);
adm.rows[0].n >= 3 ? ok('admin can see claimants (profiles)') : bad('admin profiles ' + adm.rows[0].n);
await expectErr('user cannot change own email column', () => as(C, 'authenticated', `update public.profiles set email='x@y.z' where id=$1`, [C]));
