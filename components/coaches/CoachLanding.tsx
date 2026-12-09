"use client";

// /coaches: what a club team gets on sailingstats.com, with hands-on demos
// (sample data, nothing is saved) and the way into team setup.

import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Check,
  ChevronRight,
  Gauge,
  Inbox,
  Mail,
  Medal,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Trophy,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { parseInvites } from "@/components/team/TeamSetup";
import { PLANS } from "@/lib/plans";

// ---------- sample team (made-up sailors) ----------

type Demo = {
  name: string;
  fleet: "Champ" | "White" | "Blue" | "Green";
  speed: number; // fleet-strength rating, 0–100
  prior: number; // rating six months ago
  podiums: number;
  champ: number; // championship-level regattas sailed
  best: string;
  age: number;
};
const TEAM: Demo[] = [
  { name: "Ava Marston", fleet: "Champ", speed: 91, prior: 86, podiums: 6, champ: 9, best: "3rd, Midwinters", age: 14 },
  { name: "Leo Hartwell", fleet: "Champ", speed: 88, prior: 89, podiums: 4, champ: 8, best: "5th, Atlantic Coasts", age: 15 },
  { name: "Maya Okafor", fleet: "Champ", speed: 84, prior: 71, podiums: 3, champ: 5, best: "2nd, New Englands", age: 13 },
  { name: "Theo Lindqvist", fleet: "White", speed: 79, prior: 74, podiums: 5, champ: 2, best: "1st, Fall Frostbite", age: 12 },
  { name: "Sofia Reyes", fleet: "Champ", speed: 77, prior: 79, podiums: 1, champ: 6, best: "11th, Nationals", age: 15 },
  { name: "Jack Penrose", fleet: "White", speed: 72, prior: 60, podiums: 2, champ: 1, best: "2nd, Halloween Howl", age: 12 },
  { name: "Nora Castellanos", fleet: "Blue", speed: 66, prior: 52, podiums: 4, champ: 0, best: "1st, Summer Series", age: 11 },
  { name: "Owen Brightwater", fleet: "Blue", speed: 61, prior: 58, podiums: 1, champ: 0, best: "4th, Harbor Cup", age: 11 },
  { name: "Ella Fitzgerald-Moore", fleet: "Green", speed: 48, prior: 31, podiums: 3, champ: 0, best: "1st, Green Fleet Day", age: 9 },
  { name: "Sam Whitlock", fleet: "Green", speed: 42, prior: 39, podiums: 0, champ: 0, best: "6th, Green Fleet Day", age: 10 },
];
const FLEET_COLOR: Record<Demo["fleet"], string> = { Champ: "var(--series-1)", White: "#8a93a0", Blue: "#2a5bd6", Green: "var(--series-3)" };
const initials = (n: string) => n.split(/[\s-]+/).map((w) => w[0]).slice(0, 2).join("");

function Avatar({ name }: { name: string }) {
  return (
    <span className="cl-av" aria-hidden>
      {initials(name)}
    </span>
  );
}

function DemoFrame({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="cl-demo">
      <div className="cl-demo-bar">
        <span className="dots" aria-hidden>
          <i />
          <i />
          <i />
        </span>
        <b>{title}</b>
        <span className="tag">Try it</span>
      </div>
      <div className="cl-demo-body">{children}</div>
      {note && <p className="cl-demo-note">{note}</p>}
    </div>
  );
}

function Feature({ id, icon, kicker, title, children, demo, flip }: { id: string; icon: React.ReactNode; kicker: string; title: string; children: React.ReactNode; demo: React.ReactNode; flip?: boolean }) {
  return (
    <section id={id} className={`cl-feature${flip ? " flip" : ""}`}>
      <div className="cl-copy">
        <span className="cl-kicker">
          {icon}
          {kicker}
        </span>
        <h2>{title}</h2>
        {children}
      </div>
      {demo}
    </section>
  );
}

// ---------- demos ----------

function RankingDemo() {
  const [order, setOrder] = useState<"fastest" | "slowest">("fastest");
  const [fleet, setFleet] = useState<"all" | Demo["fleet"]>("all");
  const rows = TEAM.filter((s) => fleet === "all" || s.fleet === fleet).sort((a, b) => (order === "fastest" ? b.speed - a.speed : a.speed - b.speed));
  return (
    <DemoFrame title="Team · Slowest to fastest" note="Speed is each sailor's fleet-strength rating: beating a strong championship fleet counts for more than winning a small one.">
      <div className="cl-tools">
        <div className="seg" role="radiogroup" aria-label="Order">
          {(["fastest", "slowest"] as const).map((o) => (
            <button key={o} type="button" role="radio" aria-checked={order === o} onClick={() => setOrder(o)}>
              {o === "fastest" ? "Fastest first" : "Slowest first"}
            </button>
          ))}
        </div>
        <Select
          size="sm"
          label="Fleet"
          value={fleet}
          onChange={setFleet}
          options={[{ value: "all", label: "All fleets" }, ...(["Champ", "White", "Blue", "Green"] as const).map((f) => ({ value: f, label: `${f} fleet` }))]}
        />
      </div>
      <ol className="cl-rank">
        {rows.map((s, i) => (
          <li key={s.name} style={{ animationDelay: `${i * 30}ms` }}>
            <span className="pos">{i + 1}</span>
            <Avatar name={s.name} />
            <span className="who">
              <b>{s.name}</b>
              <small>
                <i style={{ background: FLEET_COLOR[s.fleet] }} /> {s.fleet} · {s.best}
              </small>
            </span>
            <span className="bar" aria-hidden>
              <span style={{ width: `${s.speed}%` }} />
            </span>
            <span className="num">{s.speed}</span>
          </li>
        ))}
      </ol>
    </DemoFrame>
  );
}

function pickReasons(s: Demo): string[] {
  const r: string[] = [];
  if (s.speed >= 85) r.push("Top-3 speed on the team");
  if (s.podiums >= 3) r.push(`${s.podiums} podiums this season`);
  if (s.champ >= 5) r.push(`${s.champ} championship regattas`);
  if (s.speed - s.prior >= 8) r.push(`Up ${s.speed - s.prior} points in six months`);
  if (!r.length) r.push("Consistent results");
  return r.slice(0, 2);
}

function PicksDemo() {
  const [size, setSize] = useState<"3" | "5" | "8">("5");
  const [weight, setWeight] = useState<"speed" | "form">("speed");
  const picks = [...TEAM]
    .sort((a, b) => (weight === "speed" ? b.speed + b.champ - (a.speed + a.champ) : b.speed - b.prior + b.podiums - (a.speed - a.prior + a.podiums)))
    .slice(0, Number(size));
  return (
    <DemoFrame title="Team · Top picks" note="Picks blend speed, podiums, championship experience and recent form, and say why each sailor made it.">
      <div className="cl-tools">
        <div className="seg" role="radiogroup" aria-label="Lineup size">
          {(["3", "5", "8"] as const).map((n) => (
            <button key={n} type="button" role="radio" aria-checked={size === n} onClick={() => setSize(n)}>
              Top {n}
            </button>
          ))}
        </div>
        <div className="seg" role="radiogroup" aria-label="Weigh">
          <button type="button" role="radio" aria-checked={weight === "speed"} onClick={() => setWeight("speed")}>
            Proven speed
          </button>
          <button type="button" role="radio" aria-checked={weight === "form"} onClick={() => setWeight("form")}>
            Current form
          </button>
        </div>
      </div>
      <div className="cl-picks">
        {picks.map((s, i) => (
          <div key={s.name} className="cl-pick" style={{ animationDelay: `${i * 40}ms` }}>
            <span className="rank">{i + 1}</span>
            <Avatar name={s.name} />
            <div>
              <b>{s.name}</b>
              <ul>
                {pickReasons(s).map((r) => (
                  <li key={r}>
                    <Check aria-hidden /> {r}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ))}
      </div>
    </DemoFrame>
  );
}

function ImprovingDemo() {
  const [window, setWindow] = useState<"6m" | "season">("6m");
  const rows = [...TEAM]
    .map((s) => ({ ...s, delta: window === "6m" ? s.speed - s.prior : Math.round((s.speed - s.prior) * 1.4) }))
    .sort((a, b) => b.delta - a.delta);
  const max = Math.max(...rows.map((r) => Math.abs(r.delta)));
  return (
    <DemoFrame title="Team · Improving quickest" note="Who is climbing fastest, and who has stalled, so you know where coaching time is paying off.">
      <div className="cl-tools">
        <div className="seg" role="radiogroup" aria-label="Period">
          <button type="button" role="radio" aria-checked={window === "6m"} onClick={() => setWindow("6m")}>
            Last 6 months
          </button>
          <button type="button" role="radio" aria-checked={window === "season"} onClick={() => setWindow("season")}>
            This season
          </button>
        </div>
      </div>
      <ul className="cl-improve">
        {rows.map((s) => (
          <li key={s.name}>
            <span className="who">{s.name}</span>
            <span className="track" aria-hidden>
              <span className={s.delta >= 0 ? "up" : "down"} style={{ width: `${(Math.abs(s.delta) / max) * 100}%` }} />
            </span>
            <span className={`delta ${s.delta >= 0 ? "up" : "down"}`}>
              {s.delta >= 0 ? <ArrowUpRight aria-hidden /> : <ArrowDownRight aria-hidden />}
              {s.delta >= 0 ? "+" : ""}
              {s.delta}
            </span>
          </li>
        ))}
      </ul>
    </DemoFrame>
  );
}

// People in this sample who already have an account: they're invited in the in-app inbox.
const HAS_ACCOUNT = new Set(["maya.okafor@example.com", "coach.dana@example.com"]);

function InviteDemo() {
  const [text, setText] = useState("Maya Okafor <maya.okafor@example.com>\nparent.reyes@example.com\nCoach Dana, coach.dana@example.com");
  const [role, setRole] = useState<"sailor" | "parent" | "coach" | "admin">("sailor");
  const [sent, setSent] = useState(false);
  const invites = useMemo(() => parseInvites(text), [text]);
  return (
    <DemoFrame title="Team · Invite members" note="Paste a roster straight from a spreadsheet or email. Nothing is sent from this demo.">
      <label className="cl-field">
        Emails, one per line
        <textarea rows={4} value={text} onChange={(e) => (setText(e.target.value), setSent(false))} />
      </label>
      <div className="cl-tools">
        <Select
          size="sm"
          label="Invite as"
          value={role}
          onChange={setRole}
          options={[
            { value: "sailor", label: "Sailors" },
            { value: "parent", label: "Parents" },
            { value: "coach", label: "Coaches" },
            { value: "admin", label: "Membership admins" },
          ]}
        />
        <button type="button" className="btn btn-primary btn-sm" disabled={!invites.length} onClick={() => setSent(true)}>
          <UserPlus aria-hidden /> Send {invites.length} invitation{invites.length === 1 ? "" : "s"}
        </button>
      </div>
      <ul className="cl-invites">
        {invites.map((i) => {
          const inApp = HAS_ACCOUNT.has(i.email);
          return (
            <li key={i.email} className={sent ? "sent" : ""}>
              {inApp ? <Inbox aria-hidden /> : <Mail aria-hidden />}
              <span>
                <b>{i.name ?? i.email}</b>
                <small>
                  {i.name ? `${i.email} · ` : ""}
                  {inApp ? "has an account: goes to their inbox" : "new: gets an email with a join link"}
                </small>
              </span>
              <em>{sent ? "Invited" : role === "admin" ? "Admin" : role[0].toUpperCase() + role.slice(1)}</em>
            </li>
          );
        })}
        {!invites.length && <li className="empty">Type an email address to see how it would be invited.</li>}
      </ul>
    </DemoFrame>
  );
}

function VerifyDemo() {
  const [state, setState] = useState<"pending" | "approved" | "rejected">("pending");
  return (
    <DemoFrame title="Team · Requests" note="When a sailor verifies with your club, the request comes to your membership admins, with the checks already done.">
      <div className={`cl-claim ${state}`}>
        <div className="top">
          <Avatar name="Jack Penrose" />
          <span>
            <b>
              Jack Penrose
              {state === "approved" && (
                <span className="vbadge gold" style={{ width: 20, height: 20 }} aria-label="Verified · team member">
                  <BadgeCheck aria-hidden />
                </span>
              )}
            </b>
            <small>Parent of the sailor · today</small>
          </span>
        </div>
        <dl>
          <div>
            <dt>Sail number</dt>
            <dd>
              <Check className="ok" aria-hidden /> 23418 <small>· results show 23418</small>
            </dd>
          </div>
          <div>
            <dt>Team</dt>
            <dd>
              <Check className="ok" aria-hidden /> Your club <small>· 11 of 12 regattas</small>
            </dd>
          </div>
          <div>
            <dt>Record</dt>
            <dd>12 regattas on Clubspot</dd>
          </div>
        </dl>
        {state === "pending" ? (
          <div className="acts">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setState("approved")}>
              <BadgeCheck aria-hidden /> Verify
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setState("rejected")}>
              Reject
            </button>
          </div>
        ) : (
          <div className="done">
            {state === "approved" ? (
              <>
                <Check aria-hidden /> Verified and added to your roster. Their checkmark turns gold as a member of a paying team.
              </>
            ) : (
              <>
                <X aria-hidden /> Rejected. They get a note in their inbox and can try again.
              </>
            )}
            <button type="button" className="link" onClick={() => setState("pending")}>
              Reset demo
            </button>
          </div>
        )}
      </div>
    </DemoFrame>
  );
}

const ROLE_NAME = { admin: "Membership admin", coach: "Coach", sailor: "Sailor", parent: "Parent" } as const;
type Role = keyof typeof ROLE_NAME;

function RolesDemo() {
  const [members, setMembers] = useState<{ name: string; role: Role; status: "active" | "invited" }[]>([
    { name: "Dana Whitcombe", role: "admin", status: "active" },
    { name: "Coach Ruiz", role: "coach", status: "active" },
    { name: "Ava Marston", role: "sailor", status: "active" },
    { name: "Priya Marston", role: "parent", status: "active" },
    { name: "Theo Lindqvist", role: "sailor", status: "invited" },
  ]);
  const counts = members.reduce<Record<string, number>>((m, x) => ((m[x.role] = (m[x.role] ?? 0) + 1), m), {});
  return (
    <DemoFrame title="Team · Members" note="Admins manage the roster and approve requests; coaches see everything; sailors and parents see the team.">
      <div className="cl-counts">
        {(Object.keys(ROLE_NAME) as Role[]).map((r) => (
          <span key={r}>
            <b>{counts[r] ?? 0}</b> {ROLE_NAME[r]}
            {(counts[r] ?? 0) === 1 ? "" : "s"}
          </span>
        ))}
      </div>
      <ul className="cl-members">
        {members.map((m, i) => (
          <li key={m.name}>
            <Avatar name={m.name} />
            <span className="who">
              <b>{m.name}</b>
              <small>{m.status === "invited" ? "Invited, not joined yet" : "Active"}</small>
            </span>
            <Select
              size="sm"
              label={`Role for ${m.name}`}
              value={m.role}
              align="end"
              onChange={(role) => setMembers((list) => list.map((x, k) => (k === i ? { ...x, role } : x)))}
              options={(Object.keys(ROLE_NAME) as Role[]).map((k) => ({ value: k, label: ROLE_NAME[k] }))}
            />
          </li>
        ))}
      </ul>
    </DemoFrame>
  );
}

const REGATTA = [
  { name: "Ava Marston", fleet: "Champ", place: 3, of: 142 },
  { name: "Leo Hartwell", fleet: "Champ", place: 9, of: 142 },
  { name: "Maya Okafor", fleet: "Champ", place: 14, of: 142 },
  { name: "Sofia Reyes", fleet: "Champ", place: 31, of: 142 },
  { name: "Theo Lindqvist", fleet: "White", place: 2, of: 48 },
  { name: "Jack Penrose", fleet: "White", place: 7, of: 48 },
  { name: "Nora Castellanos", fleet: "Blue", place: 1, of: 36 },
  { name: "Owen Brightwater", fleet: "Blue", place: 12, of: 36 },
  { name: "Ella Fitzgerald-Moore", fleet: "Green", place: 2, of: 22 },
];

function RegattaDemo() {
  const [fleet, setFleet] = useState<"all" | "Champ" | "White" | "Blue" | "Green">("all");
  const rows = REGATTA.filter((r) => fleet === "all" || r.fleet === fleet);
  const avg = Math.round(rows.reduce((s, r) => s + (1 - (r.place - 1) / r.of) * 100, 0) / Math.max(1, rows.length));
  return (
    <DemoFrame title="Team results · Sample Midwinter Regatta" note="Every regatta your sailors race shows up on its own: the whole team on one page, fleet by fleet.">
      <div className="cl-tools">
        <Select
          size="sm"
          label="Fleet"
          value={fleet}
          onChange={setFleet}
          options={[{ value: "all", label: "All fleets" }, ...(["Champ", "White", "Blue", "Green"] as const).map((f) => ({ value: f, label: `${f} fleet` }))]}
        />
        <span className="cl-stat">
          <b>{rows.length}</b> sailors · team beat <b>{avg}%</b> of their fleets · <b>{rows.filter((r) => r.place <= 3).length}</b> podiums
        </span>
      </div>
      <table className="cl-table">
        <thead>
          <tr>
            <th>Sailor</th>
            <th>Fleet</th>
            <th className="num">Place</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name}>
              <td>{r.name}</td>
              <td>{r.fleet}</td>
              <td className="num">
                {r.place <= 3 && <Medal aria-hidden className={`medal m${r.place}`} />}
                {r.place}
                <small> / {r.of}</small>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </DemoFrame>
  );
}

// ---------- page ----------

const STEPS: [string, string, string][] = [
  ["Find your club", "Search Clubspot for your club or team. We pull every regatta it has run or entered.", "1"],
  ["Choose Team or TeamPlus", "Pay monthly by card through Stripe. Cancel any time from your account.", "2"],
  ["Verify the club", "Tell us your role and how to confirm it. We check, usually within a day.", "3"],
  ["Invite your team", "Paste emails. People with an account get it in their inbox; everyone else gets an email.", "4"],
];

const FAQ: [string, string][] = [
  ["Where do the results come from?", "Clubspot (US Sailing's junior regattas and thousands of club events), Regatta Network and Techscore. Your sailors' results appear automatically: nobody types anything in."],
  ["Do sailors need an account?", "No. Sailors without an email can be added to the roster by name for rankings. Accounts let sailors and parents see the team, verify their profile and get a checkmark."],
  ["What does verifying the club involve?", "You tell us your role (head coach, program director, club staff) and how to confirm it: a club email address, a staff page or the club office. A site admin checks and you're told in your inbox."],
  ["What's the difference between Team and TeamPlus?", "Team covers up to 40 members. TeamPlus has no roster limit and is built for whole programs, with gold checks for every verified member."],
  ["Can I try it before paying?", "Every demo on this page works with sample data. Sign up free to search any sailor; if you have a promo code from us, enter it in team setup."],
  ["Who sees my team's rankings?", "Only members of your team. Admins and coaches see everything; outsiders can't see your roster."],
];

export function CoachLanding() {
  const team = PLANS.team;
  const plus = PLANS.teamplus;
  return (
    <div className="cl">
      <section className="cl-hero fx">
        <span className="cl-eyebrow">
          <Users aria-hidden /> For coaches and club programs
        </span>
        <h1>Your whole race team, ranked and organized.</h1>
        <p>
          sailingstats.com gathers every result your sailors race, ranks them from slowest to fastest against the strength of each fleet, picks your
          strongest lineup and shows who is improving quickest. You run the roster: invitations, roles and verification requests in one place.
        </p>
        <div className="cl-cta">
          <Link className="btn btn-primary btn-lg" href="/team/setup">
            Set up your team <ArrowRight aria-hidden />
          </Link>
          <a className="btn btn-secondary btn-lg" href="#rankings">
            Try the demos
          </a>
        </div>
        <ul className="cl-proof">
          <li>
            <b>Every regatta</b> from Clubspot, Regatta Network and Techscore
          </li>
          <li>
            <b>Fleet-strength ratings</b>, not just finishing places
          </li>
          <li>
            <b>From ${team.price}/month</b>, cancel any time
          </li>
        </ul>
      </section>

      <nav className="cl-toc" aria-label="On this page">
        {[
          ["rankings", "Slowest to fastest"],
          ["picks", "Top picks"],
          ["improving", "Improving quickest"],
          ["results", "Team results"],
          ["invites", "Invitations"],
          ["requests", "Verification"],
          ["members", "Roles"],
          ["setup", "Setup"],
          ["plans", "Plans"],
        ].map(([id, label]) => (
          <a key={id} href={`#${id}`}>
            {label}
          </a>
        ))}
      </nav>

      <Feature id="rankings" icon={<Gauge aria-hidden />} kicker="Rankings" title="Slowest to fastest, on a fair scale" demo={<RankingDemo />}>
        <p>
          A win in a 20-boat Green fleet and a top-ten at a 150-boat championship aren&rsquo;t the same. Every sailor gets a rating that weighs how
          strong each fleet was, so you can compare a Blue-fleet sailor with a Champ-fleet one honestly.
        </p>
        <ul className="cl-points">
          <li>Flip between fastest-first and slowest-first</li>
          <li>Filter by fleet, see each sailor&rsquo;s best finish</li>
          <li>Open any sailor for every race they&rsquo;ve sailed</li>
        </ul>
      </Feature>

      <Feature id="picks" icon={<Trophy aria-hidden />} kicker="Selection" title="Top picks for your lineup, with reasons" demo={<PicksDemo />} flip>
        <p>
          Choosing a team-race squad or who to send to a championship? Top picks blends speed, podiums, championship experience and recent form, and
          tells you why each sailor made the list, so the choice is easy to explain to parents.
        </p>
        <ul className="cl-points">
          <li>Pick a lineup of any size</li>
          <li>Weigh proven speed or current form</li>
          <li>Plain-English reasons for every pick</li>
        </ul>
      </Feature>

      <Feature id="improving" icon={<TrendingUp aria-hidden />} kicker="Progress" title="See who is improving quickest" demo={<ImprovingDemo />}>
        <p>
          Ratings move after every regatta. Improving quickest ranks your sailors by how far they&rsquo;ve climbed, and shows who has stalled, so
          you know where your coaching time is paying off and who needs attention.
        </p>
        <ul className="cl-points">
          <li>Last six months or the whole season</li>
          <li>Spot breakout sailors before the results say so</li>
        </ul>
      </Feature>

      <Feature id="results" icon={<Medal aria-hidden />} kicker="Regattas" title="The whole team at every regatta" demo={<RegattaDemo />} flip>
        <p>
          Whenever your sailors race, the results land on your team automatically: every fleet on one page, with podiums and how much of each fleet
          the team beat. No spreadsheets, no copying results by hand.
        </p>
        <ul className="cl-points">
          <li>Results from Clubspot, Regatta Network and Techscore</li>
          <li>Team scoring by fleet</li>
        </ul>
      </Feature>

      <Feature id="invites" icon={<UserPlus aria-hidden />} kicker="Roster" title="Invite the whole team in a minute" demo={<InviteDemo />}>
        <p>
          Paste a list of emails from your roster. People who already have an account get the invitation in their sailingstats.com inbox and join
          with one tap; everyone else gets an email with a link. Sailors without an email can be added by name.
        </p>
        <ul className="cl-points">
          <li>Invite as sailors, parents, coaches or admins</li>
          <li>See who has joined and who hasn&rsquo;t</li>
        </ul>
      </Feature>

      <Feature id="requests" icon={<ShieldCheck aria-hidden />} kicker="Verification" title="Your club's sailors verify through you" demo={<VerifyDemo />} flip>
        <p>
          Sailors and parents claim their profile with a sail number and team. When the team is yours, the request comes to your membership admins,
          with the sail number and club already checked against race results. Verified members get a checkmark across the site, gold on a paying
          team.
        </p>
        <ul className="cl-points">
          <li>
            <span className="vbadge" style={{ width: 18, height: 18, marginLeft: 0 }} aria-hidden>
              <BadgeCheck />
            </span>{" "}
            Blue check for verified sailors
          </li>
          <li>
            <span className="vbadge gold" style={{ width: 18, height: 18, marginLeft: 0 }} aria-hidden>
              <BadgeCheck />
            </span>{" "}
            Gold check for members of paying teams
          </li>
        </ul>
      </Feature>

      <Feature id="members" icon={<Users aria-hidden />} kicker="Members" title="Roles that match how your program works" demo={<RolesDemo />}>
        <p>
          Give assistant coaches and parents the access they need. Membership admins run the roster and approve requests, coaches see every
          ranking, and sailors and parents see their team.
        </p>
      </Feature>

      <section id="setup" className="cl-steps">
        <h2>Set up in four steps</h2>
        <p className="cl-sub">About five minutes. You&rsquo;ll be the team&rsquo;s first admin.</p>
        <ol>
          {STEPS.map(([title, body, n]) => (
            <li key={n}>
              <span className="n">{n}</span>
              <b>{title}</b>
              <p>{body}</p>
            </li>
          ))}
        </ol>
        <Link className="btn btn-primary btn-lg" href="/team/setup">
          Start setup <ArrowRight aria-hidden />
        </Link>
      </section>

      <section id="plans" className="cl-plans">
        <h2>Plans for teams</h2>
        <div className="cl-plan-grid">
          {[team, plus].map((p) => (
            <div key={p.id} className={`cl-plan${p.id === "teamplus" ? " hl" : ""}`}>
              {p.id === "teamplus" && <span className="ribbon">For whole programs</span>}
              <h3>{p.name}</h3>
              <div className="price">
                ${p.price}
                <small> / month</small>
              </div>
              <p className="muted">{p.blurb}</p>
              <ul>
                {p.perks.map((x) => (
                  <li key={x.text}>
                    <Check aria-hidden /> {x.text}
                    {x.soon && <span className="p-soon">Soon</span>}
                  </li>
                ))}
              </ul>
              <Link className={`btn btn-block btn-lg ${p.id === "teamplus" ? "btn-primary" : "btn-secondary"}`} href={`/team/setup?plan=${p.id}`}>
                Start with {p.name}
              </Link>
            </div>
          ))}
        </div>
        <p className="cl-sub">
          Coaching a small practice group instead? The{" "}
          <Link href="/pricing?for=enterprise">
            Coach plan <ChevronRight aria-hidden style={{ width: 14, height: 14, verticalAlign: -2 }} />
          </Link>{" "}
          covers up to 15 sailors.
        </p>
      </section>

      <section className="cl-faq">
        <h2>Questions coaches ask</h2>
        <div>
          {FAQ.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="cl-final">
        <Sparkles aria-hidden />
        <h2>Ready to see your own team?</h2>
        <p>Set up takes about five minutes. Your sailors&rsquo; results are already on sailingstats.com, waiting to be put together.</p>
        <Link className="btn btn-primary btn-lg" href="/team/setup">
          Set up your team <ArrowRight aria-hidden />
        </Link>
      </section>
    </div>
  );
}
