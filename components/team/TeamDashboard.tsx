"use client";

import { ArrowDownRight, ArrowUpRight, BadgeCheck, Trash2, Trophy, TrendingUp, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { VerifiedBadge } from "@/components/auth/Badge";
import { ClaimRow, type ReviewClaim } from "@/components/auth/AdminClaims";
import { useAccount } from "@/lib/account";
import { ordinal } from "@/lib/format";
import { supabase } from "@/lib/supabase/client";
import { supabaseReady } from "@/lib/supabase/config";
import { improvingQuickest, pickReasons, rankBySpeed, topPicks, type MemberStats } from "@/lib/team-metrics";
import { InviteStep } from "./TeamSetup";
import { Select } from "@/components/ui/Select";

type Org = { id: string; name: string; plan: "team" | "teamplus" | "club"; subscription_status: string; verified: boolean; clubspot_club_id: string | null };
type Member = { id: string; user_id: string | null; email: string | null; sailor_name: string | null; role: "admin" | "coach" | "sailor" | "parent"; status: "invited" | "active" | "declined"; created_at: string };
type Tab = "overview" | "rankings" | "members" | "requests";

const PLAN_NAME = { team: "Team", teamplus: "TeamPlus", club: "Club" } as const;
const ROLE_NAME = { admin: "Membership admin", coach: "Coach", sailor: "Sailor", parent: "Parent" } as const;
const dash = (name: string) => `/dashboard?${new URLSearchParams({ name })}`;
const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—");

export function TeamDashboard() {
  const account = useAccount();
  const router = useRouter();
  const params = useSearchParams();
  const [orgs, setOrgs] = useState<(Org & { myRole: Member["role"] })[] | null>(null);
  const [orgId, setOrgId] = useState<string | null>(params.get("org"));

  useEffect(() => {
    // No account, or no team yet: the coaches page explains it all and leads into setup.
    if (account.ready && !account.user) router.replace("/coaches");
    const sb = supabase();
    if (!sb || !account.user) return;
    void sb
      .from("org_members")
      .select("role, orgs(id, name, plan, subscription_status, verified, clubspot_club_id)")
      .eq("user_id", account.user.id)
      .eq("status", "active")
      .then(({ data }) => {
        const list = ((data ?? []) as unknown as { role: Member["role"]; orgs: Org | null }[]).filter((r) => r.orgs).map((r) => ({ ...r.orgs!, myRole: r.role }));
        setOrgs(list);
        setOrgId((cur) => cur ?? list[0]?.id ?? null);
      });
  }, [account.ready, account.user, router]);
  // Signed in but not on a team yet: the coaches page.
  useEffect(() => {
    if (orgs && !orgs.length) router.replace("/coaches");
  }, [orgs, router]);

  if (!supabaseReady)
    return (
      <section className="auth fx">
        <span className="auth-ico" aria-hidden>
          <Users />
        </span>
        <h1>Team dashboards are almost here</h1>
        <p className="muted">Rankings from slowest to fastest, top picks, who&rsquo;s improving quickest and member management switch on with accounts.</p>
        <Link className="btn btn-secondary" href="/pricing?for=enterprise">
          See team plans
        </Link>
      </section>
    );
  if (!orgs) return <div className="skel" style={{ height: 320, marginTop: 40 }} />;
  if (!orgs.length)
    return (
      <section className="auth fx">
        <span className="auth-ico" aria-hidden>
          <Users />
        </span>
        <h1>Team dashboards</h1>
        <p className="muted">
          See your whole team from slowest to fastest, your top picks for selection and who&rsquo;s improving quickest. Coaches and program directors
          start with Team or TeamPlus.
        </p>
        <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
          <Link className="btn btn-primary btn-lg" href="/team/setup">
            Set up your team
          </Link>
          <Link className="btn btn-ghost btn-lg" href="/pricing?for=enterprise">
            Compare team plans
          </Link>
        </div>
        <p className="small muted">Sailing for a team that already subscribes? Verify your profile with the team&rsquo;s name and its admins will add you.</p>
      </section>
    );
  const org = orgs.find((o) => o.id === orgId) ?? orgs[0];
  return <OrgView key={org.id} org={org} isAdmin={org.myRole === "admin"} all={orgs} onSwitch={setOrgId} initialTab={(params.get("tab") as Tab) || "overview"} />;
}

function OrgView({ org, isAdmin, all, onSwitch, initialTab }: { org: Org; isAdmin: boolean; all: Org[]; onSwitch: (id: string) => void; initialTab: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [members, setMembers] = useState<Member[] | null>(null);
  const [requests, setRequests] = useState<ReviewClaim[]>([]);
  const [stats, setStats] = useState<Record<string, MemberStats>>({});
  const [loading, setLoading] = useState(0);
  const [inviteOpen, setInviteOpen] = useState(false);

  const load = useCallback(async () => {
    const sb = supabase();
    if (!sb) return;
    const { data } = await sb.from("org_members").select("id, user_id, email, sailor_name, role, status, created_at").eq("org_id", org.id).order("created_at");
    setMembers((data ?? []) as Member[]);
    if (isAdmin) {
      const { data: reqs } = await sb.from("sailor_claims").select("*").eq("org_id", org.id).eq("status", "pending").order("created_at");
      setRequests((reqs ?? []) as ReviewClaim[]);
    }
  }, [org.id, isAdmin]);
  useEffect(() => {
    void load();
  }, [load]);

  // Results for every sailor on the roster, a dozen names per request.
  const sailors = useMemo(() => [...new Set((members ?? []).filter((m) => m.sailor_name && m.status !== "declined" && (m.role === "sailor" || m.role === "parent")).map((m) => m.sailor_name!))], [members]);
  useEffect(() => {
    const todo = sailors.filter((n) => !stats[n]);
    if (!todo.length) return;
    let live = true;
    const batches: string[][] = [];
    for (let i = 0; i < todo.length; i += 12) batches.push(todo.slice(i, i + 12));
    setLoading(todo.length);
    void (async () => {
      for (let i = 0; i < batches.length; i += 3) {
        const got = await Promise.all(
          batches.slice(i, i + 3).map((names) =>
            fetch("/api/team/stats", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ names }) })
              .then((r) => (r.ok ? (r.json() as Promise<{ members: MemberStats[] }>) : { members: [] }))
              .catch(() => ({ members: [] as MemberStats[] })),
          ),
        );
        if (!live) return;
        setStats((s) => ({ ...s, ...Object.fromEntries(got.flatMap((g) => g.members).map((m) => [m.name, m])) }));
        setLoading((n) => Math.max(0, n - got.reduce((k, g) => k + g.members.length, 0)));
      }
      setLoading(0);
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sailors]);

  const list = sailors.map((n) => stats[n]).filter(Boolean);
  const active = (members ?? []).filter((m) => m.status === "active");
  const tabs: [Tab, string][] = [
    ["overview", "Overview"],
    ["rankings", "Slowest to fastest"],
    ["members", `Members${members ? ` (${active.length})` : ""}`],
    ...(isAdmin ? ([["requests", `Requests${requests.length ? ` (${requests.length})` : ""}`]] as [Tab, string][]) : []),
  ];

  return (
    <div className="tm team">
      <header className="dash-head">
        <div className="dash-id">
          <span className="avatar" aria-hidden>
            {org.name
              .split(/\s+/)
              .filter((w) => !/^(the|of|and)$/i.test(w))
              .map((w) => w[0])
              .slice(0, 3)
              .join("")}
          </span>
          <div>
            <h1>
              {org.name}
              {org.verified && (
                <span className="vbadge" title="Verified team" style={{ width: 28, height: 28 }}>
                  <BadgeCheck aria-hidden />
                </span>
              )}
            </h1>
            <div className="sub">
              <span>{PLAN_NAME[org.plan]}</span>
              <span>{active.length} members</span>
              {org.subscription_status !== "active" && <span className="team-warn">Subscription {org.subscription_status.replace("_", " ")}</span>}
              {!org.verified && <span>Club verification pending</span>}
            </div>
          </div>
        </div>
        <div className="row" style={{ flexWrap: "wrap" }}>
          {all.length > 1 && (
            <Select size="sm" label="Team" value={org.id} onChange={onSwitch} options={all.map((o) => ({ value: o.id, label: o.name }))} />
          )}
          {isAdmin && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => (setInviteOpen(true), setTab("members"))}>
              <UserPlus aria-hidden /> Invite members
            </button>
          )}
        </div>
      </header>

      {isAdmin && !org.verified && (
        <p className="claim-note">
          <BadgeCheck aria-hidden /> Verify that you represent {org.name} to show the verified check.{" "}
          <Link href={`/team/setup?org=${org.id}&step=verify`}>Finish verification</Link>
        </p>
      )}

      <nav className="tabs" role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </nav>

      {loading > 0 && (tab === "overview" || tab === "rankings") && (
        <div className="tm-loading" role="status">
          <div className="loadbar indeterminate">
            <span />
          </div>
          <p className="muted small">Reading race results for {loading} sailor{loading === 1 ? "" : "s"}…</p>
        </div>
      )}

      {tab === "overview" && <Overview list={list} members={members} onRankings={() => setTab("rankings")} />}
      {tab === "rankings" && <Rankings list={list} />}
      {tab === "members" && <Members org={org} members={members} isAdmin={isAdmin} inviteOpen={inviteOpen} setInviteOpen={setInviteOpen} reload={load} stats={stats} />}
      {tab === "requests" && isAdmin && (
        <section className="card acct-card">
          <div className="card-head">
            <div>
              <h3>Verification requests</h3>
              <p>Sailors and parents who verified with {org.name}. Approving verifies their profile and adds them to the team.</p>
            </div>
          </div>
          {!requests.length ? (
            <p className="muted">No requests waiting.</p>
          ) : (
            <ul className="acct-claims">
              {requests.map((c) => (
                <ClaimRow key={c.id} c={c} onDone={load} />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function Overview({ list, members, onRankings }: { list: MemberStats[]; members: Member[] | null; onRankings: () => void }) {
  const picks = topPicks(list);
  const risers = improvingQuickest(list);
  const withSpeed = list.filter((m) => m.speed != null);
  const avg = withSpeed.length ? Math.round(withSpeed.reduce((s, m) => s + m.speed!, 0) / withSpeed.length) : null;
  const recent = list.filter((m) => m.lastDate && Date.now() - Date.parse(m.lastDate) < 45 * 864e5).length;
  if (members && !list.length && !members.some((m) => m.sailor_name))
    return <p className="tm-empty">Add sailors to the roster to see rankings, top picks and who&rsquo;s improving.</p>;
  return (
    <div className="tab-panel">
      <section className="kpis">
        <div className="card kpi">
          <div className="k">Sailors ranked</div>
          <div className="v">{withSpeed.length}</div>
          <div className="s">with scored results on Clubspot</div>
        </div>
        <div className="card kpi">
          <div className="k">Team speed</div>
          <div className="v">{avg ?? "—"}</div>
          <div className="s">Share of boats beaten, fleet-weighted</div>
        </div>
        <div className="card kpi">
          <div className="k">Improving</div>
          <div className="v">{list.filter((m) => (m.improvement ?? 0) > 0).length}</div>
          <div className="s">faster than six months ago</div>
        </div>
        <div className="card kpi">
          <div className="k">Raced lately</div>
          <div className="v">{recent}</div>
          <div className="s">in the last 45 days</div>
        </div>
      </section>
      <div className="team-cols">
        <section className="card">
          <div className="card-head">
            <div>
              <h3>
                <Trophy aria-hidden className="h-ico" /> Top picks
              </h3>
              <p>For selection: recent form first, then overall speed and championship experience.</p>
            </div>
          </div>
          {!picks.length ? (
            <p className="muted">Needs two scored regattas per sailor.</p>
          ) : (
            <ol className="team-picks">
              {picks.map((m, i) => (
                <li key={m.name}>
                  <span className="n">{i + 1}</span>
                  <div className="who">
                    <Link href={dash(m.name)}>
                      {m.name}
                      <VerifiedBadge name={m.name} size={16} />
                    </Link>
                    <span className="muted small">{pickReasons(m).join(" · ") || `Speed ${m.speed}`}</span>
                  </div>
                  <b className="score">{Math.round(m.pick!)}</b>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section className="card">
          <div className="card-head">
            <div>
              <h3>
                <TrendingUp aria-hidden className="h-ico" /> Improving quickest
              </h3>
              <p>Speed over the last six months against the six months before.</p>
            </div>
          </div>
          {!risers.length ? (
            <p className="muted">Needs results from both periods.</p>
          ) : (
            <ul className="team-risers">
              {risers.map((m) => (
                <li key={m.name}>
                  <Link href={dash(m.name)}>{m.name}</Link>
                  <span className="bar" aria-hidden>
                    <span style={{ width: `${Math.min(100, (m.improvement! / Math.max(...risers.map((x) => x.improvement!))) * 100)}%` }} />
                  </span>
                  <b className="up">
                    <ArrowUpRight aria-hidden />+{Math.round(m.improvement!)}
                  </b>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <button type="button" className="btn btn-secondary" style={{ alignSelf: "flex-start" }} onClick={onRankings}>
        See the whole team, slowest to fastest
      </button>
    </div>
  );
}

function Rankings({ list }: { list: MemberStats[] }) {
  const [order, setOrder] = useState<"fastest" | "slowest">("slowest");
  const ranked = rankBySpeed(list, order);
  const max = Math.max(1, ...list.map((m) => m.speed ?? 0));
  return (
    <div className="tab-panel">
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div className="seg" role="radiogroup" aria-label="Order">
          <button type="button" role="radio" aria-checked={order === "slowest"} onClick={() => setOrder("slowest")}>
            Slowest to fastest
          </button>
          <button type="button" role="radio" aria-checked={order === "fastest"} onClick={() => setOrder("fastest")}>
            Fastest to slowest
          </button>
        </div>
        <span className="muted small">Speed = share of the fleet beaten, weighted by fleet level (novice fleets count less than Championship).</span>
      </div>
      <div className="table-wrap tm-table">
        <table>
          <thead>
            <tr>
              <th className="num">#</th>
              <th>Sailor</th>
              <th className="num">Speed</th>
              <th className="num hide-sm">Last 6 mo</th>
              <th className="num hide-sm">Change</th>
              <th className="hide-md">Best result</th>
              <th className="num hide-sm">Regattas</th>
              <th className="hide-md">Last raced</th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((m, i) => (
              <tr key={m.name}>
                <td className="num muted">{m.speed == null ? "–" : i + 1}</td>
                <td>
                  <Link className="tm-who" href={dash(m.name)}>
                    <b>
                      {m.name}
                      <VerifiedBadge name={m.name} size={15} />
                    </b>
                    <span>{m.scored ? `${m.scored} scored` : "No scored results yet"}</span>
                  </Link>
                </td>
                <td className="num">
                  <span className="tm-score">
                    <b>{m.speed ?? "—"}</b>
                  </span>
                  {m.speed != null && (
                    <span className="meter tm-meter" aria-hidden>
                      <span style={{ width: `${(m.speed / max) * 100}%` }} />
                    </span>
                  )}
                </td>
                <td className="num hide-sm">{m.recent ?? "—"}</td>
                <td className="num hide-sm">
                  {m.improvement == null ? (
                    "—"
                  ) : (
                    <span className={`tm-trend ${m.improvement >= 0 ? "up" : "down"}`}>
                      {m.improvement >= 0 ? <ArrowUpRight aria-hidden /> : <ArrowDownRight aria-hidden />}
                      {Math.abs(Math.round(m.improvement))}
                    </span>
                  )}
                </td>
                <td className="hide-md">{m.best ? `${ordinal(m.best.place)}/${m.best.entrants} · ${m.best.regatta}` : "—"}</td>
                <td className="num hide-sm">{m.regattas}</td>
                <td className="hide-md muted">{fmtDate(m.lastDate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!ranked.length && <p className="tm-empty">No sailors on the roster yet.</p>}
      </div>
    </div>
  );
}

function Members({
  org,
  members,
  isAdmin,
  inviteOpen,
  setInviteOpen,
  reload,
  stats,
}: {
  org: Org;
  members: Member[] | null;
  isAdmin: boolean;
  inviteOpen: boolean;
  setInviteOpen: (v: boolean) => void;
  reload: () => void;
  stats: Record<string, MemberStats>;
}) {
  const [err, setErr] = useState("");
  const update = async (m: Member, role: Member["role"]) => {
    const { error } = (await supabase()?.from("org_members").update({ role }).eq("id", m.id)) ?? { error: null };
    if (error) setErr(error.message);
    reload();
  };
  const remove = async (m: Member) => {
    if (!confirm(`Remove ${m.sailor_name ?? m.email ?? "this member"} from ${org.name}?`)) return;
    const { error } = (await supabase()?.from("org_members").delete().eq("id", m.id)) ?? { error: null };
    if (error) setErr(error.message);
    reload();
  };
  const groups: [string, Member[]][] = [
    ["Admins and coaches", (members ?? []).filter((m) => m.status === "active" && (m.role === "admin" || m.role === "coach"))],
    ["Sailors and parents", (members ?? []).filter((m) => m.status === "active" && (m.role === "sailor" || m.role === "parent"))],
    ["Invited", (members ?? []).filter((m) => m.status === "invited")],
  ];
  return (
    <div className="tab-panel">
      {isAdmin && (
        <section className="card">
          <div className="card-head">
            <div>
              <h3>Add members</h3>
              <p>Invite by email (or to their inbox if they have an account), or add sailors to the roster by name.</p>
            </div>
            {!inviteOpen && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setInviteOpen(true)}>
                <UserPlus aria-hidden /> Invite
              </button>
            )}
          </div>
          {inviteOpen && <InviteStep orgId={org.id} compact onDone={() => (setInviteOpen(false), reload())} />}
        </section>
      )}
      {err && <p className="auth-error">{err}</p>}
      {groups.map(([title, list]) =>
        list.length ? (
          <section key={title} className="card pad-0">
            <div className="card-head" style={{ padding: "18px 22px 0" }}>
              <h3>
                {title} <span className="muted">{list.length}</span>
              </h3>
            </div>
            <div className="table-wrap">
              <table>
                <tbody>
                  {list.map((m) => {
                    const s = m.sailor_name ? stats[m.sailor_name] : null;
                    return (
                      <tr key={m.id}>
                        <td>
                          {m.sailor_name ? (
                            <Link className="tm-who" href={dash(m.sailor_name)}>
                              <b>
                                {m.sailor_name}
                                <VerifiedBadge name={m.sailor_name} size={15} />
                              </b>
                              <span>{m.email ?? (m.user_id ? "Has an account" : "Roster only")}</span>
                            </Link>
                          ) : (
                            <span className="tm-who">
                              <b>{m.email ?? "Member"}</b>
                            </span>
                          )}
                        </td>
                        <td className="hide-sm muted">{s?.speed != null ? `Speed ${s.speed}` : ""}</td>
                        <td>
                          {isAdmin && m.status === "active" ? (
                            <Select
                              size="sm"
                              label="Role"
                              value={m.role}
                              onChange={(v) => update(m, v)}
                              options={(Object.keys(ROLE_NAME) as Member["role"][]).map((k) => ({ value: k, label: ROLE_NAME[k] }))}
                            />
                          ) : (
                            <span className="muted">{m.status === "invited" ? `Invited ${fmtDate(m.created_at)}` : ROLE_NAME[m.role]}</span>
                          )}
                        </td>
                        <td style={{ textAlign: "right" }}>
                          {isAdmin && (
                            <button type="button" className="link" onClick={() => remove(m)}>
                              {m.status === "invited" ? "Cancel" : "Remove"}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ) : null,
      )}
      {isAdmin && <DeleteTeam org={org} />}
    </div>
  );
}

/** Danger zone: delete the team after typing its name. Cancels a paid subscription first. */
function DeleteTeam({ org }: { org: Org }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const match = typed.trim().toLowerCase() === org.name.trim().toLowerCase();
  const paid = org.subscription_status === "active" || org.subscription_status === "past_due";
  const del = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!match || busy) return;
    setBusy(true);
    setErr("");
    const res = await fetch("/api/team/org", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orgId: org.id }) });
    if (res.ok) {
      window.location.assign("/team");
      return;
    }
    setErr(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `Couldn't delete the team (HTTP ${res.status}).`);
    setBusy(false);
  };
  return (
    <section className="card danger-zone">
      <div className="card-head">
        <div>
          <h3>Delete team</h3>
          <p>
            Removes {org.name}, its member list, invites and team dashboard for everyone.
            {paid ? " The team subscription is cancelled right away and won't renew." : ""} Sailors keep their own profiles and results.
          </p>
        </div>
        {!open && (
          <button type="button" className="btn btn-danger btn-sm" onClick={() => setOpen(true)}>
            <Trash2 aria-hidden /> Delete team
          </button>
        )}
      </div>
      {open && (
        <form className="stack" style={{ gap: 10 }} onSubmit={del}>
          <label className="small">
            Type <b>{org.name}</b> to confirm
            <input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Team name" autoComplete="off" />
          </label>
          {err && <p className="auth-error">{err}</p>}
          <div className="row">
            <button type="submit" className="btn btn-danger btn-sm" disabled={!match || busy}>
              {busy ? "Deleting…" : "Delete this team for good"}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => (setOpen(false), setTyped(""), setErr(""))}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
