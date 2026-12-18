"use client";

import { BadgeCheck, Check, CircleHelp, KeyRound, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { refreshProfile, useAccount } from "@/lib/account";
import { supabaseReady } from "@/lib/supabase/config";
import { AdminGrants } from "./AdminGrants";
import { RELATIONSHIPS } from "@/lib/claims";
import { supabase } from "@/lib/supabase/client";

export type ReviewClaim = {
  id: string;
  sailor_name: string;
  relationship: "self" | "parent" | "coach";
  sail_number: string | null;
  home_club: string | null;
  techscore_slug: string | null;
  evidence: string | null;
  created_at: string;
  user_id: string;
  org_id: string | null;
};
type Checks = {
  clubspot: { regattas: number; sail: string; club: string; first: string | null; last: string | null } | null;
  match: { sail: boolean | null; club: boolean | null };
  techscore: { name: string; school: string; year: number | null; nameMatches: boolean } | null;
  others: { id: string; relationship: string; status: string }[];
};
type PendingOrg = { id: string; name: string; plan: string; created_at: string; verification_note: string | null; created_by_email: string | null };

const REL = Object.fromEntries(RELATIONSHIPS.map(([k, l]) => [k, l]));

/** Not an admin yet: sign in, then the admin password switches admin on for this account. */
function AdminUnlock({ signedIn }: { signedIn: boolean }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (!supabaseReady)
    return (
      <section className="auth">
        <h1>Admin</h1>
        <p className="muted">Accounts aren&rsquo;t connected yet. Connect Supabase to Vercel first (see docs/SETUP.md).</p>
      </section>
    );
  if (!signedIn)
    return (
      <section className="auth">
        <h1>Admin</h1>
        <p className="muted">Sign in to your account first, then enter the admin password.</p>
        <Link className="btn btn-primary" href={`/login?${new URLSearchParams({ next: "/admin/claims" })}`} style={{ alignSelf: "flex-start" }}>
          Sign in
        </Link>
      </section>
    );
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const r = await fetch("/api/admin/unlock", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password }) });
    const body = (await r.json().catch(() => ({}))) as { error?: string };
    if (r.ok) {
      setPassword("");
      await refreshProfile();
    } else setErr(body.error ?? "Something went wrong.");
    setBusy(false);
  };
  return (
    <section className="auth">
      <h1>Admin</h1>
      <p className="muted">Enter the admin password to review verification requests and teams. You only need to do this once on this account.</p>
      <form className="auth-form" onSubmit={submit}>
        <label>
          Admin password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" autoFocus required />
        </label>
        <button className="btn btn-primary btn-lg" type="submit" disabled={busy || !password}>
          <KeyRound aria-hidden /> {busy ? "Checking…" : "Open admin"}
        </button>
        {err && <p className="auth-error">{err}</p>}
      </form>
    </section>
  );
}

/** Site admins: claims that didn't go to a team, and teams waiting to be verified. */
export function AdminClaims() {
  const account = useAccount();
  const [claims, setClaims] = useState<ReviewClaim[] | null>(null);
  const [orgs, setOrgs] = useState<PendingOrg[]>([]);
  const load = useCallback(async () => {
    const sb = supabase();
    if (!sb) return;
    const { data } = await sb.from("sailor_claims").select("*").eq("status", "pending").is("org_id", null).order("created_at");
    setClaims((data ?? []) as ReviewClaim[]);
    const r = await fetch("/api/admin/orgs");
    if (r.ok) setOrgs(((await r.json()) as { orgs: PendingOrg[] }).orgs);
  }, []);
  useEffect(() => {
    if (account.profile?.is_admin) void load();
  }, [account.profile?.is_admin, load]);

  if (!account.ready || (account.user && !account.profile)) return <div className="skel" style={{ height: 240, marginTop: 40 }} />;
  if (!account.profile?.is_admin) return <AdminUnlock signedIn={!!account.user} />;

  return (
    <div className="acct">
      <header className="dash-head">
        <div>
          <h1>Admin</h1>
          <p className="muted">Verification requests from clubs without a team plan, teams to verify, and free subscriptions.</p>
        </div>
      </header>
      <AdminGrants />
      {orgs.length > 0 && (
        <section className="card acct-card">
          <div className="card-head">
            <h3>Teams to verify</h3>
          </div>
          <ul className="acct-claims">
            {orgs.map((o) => (
              <OrgRow key={o.id} o={o} onDone={load} />
            ))}
          </ul>
        </section>
      )}
      <section className="card acct-card">
        <div className="card-head">
          <h3>Profile claims {claims ? <span className="muted">{claims.length}</span> : null}</h3>
        </div>
        {claims == null ? (
          <div className="skel" style={{ height: 80 }} />
        ) : !claims.length ? (
          <p className="muted">Nothing waiting. Nice.</p>
        ) : (
          <ul className="acct-claims">
            {claims.map((c) => (
              <ClaimRow key={c.id} c={c} onDone={load} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** One claim with what the public results say about it, and approve / reject. */
export function ClaimRow({ c, onDone }: { c: ReviewClaim; onDone: () => void }) {
  const [checks, setChecks] = useState<Checks | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    fetch(`/api/account/claims/checks?${new URLSearchParams({ id: c.id })}`)
      .then((r) => (r.ok ? r.json() : null))
      .then(setChecks)
      .catch(() => {});
  }, [c.id]);
  const decide = async (approve: boolean) => {
    const sb = supabase();
    if (!sb) return;
    setBusy(true);
    const { error } = await sb.rpc("review_claim", { claim_id: c.id, approve, note: note.trim() || null });
    setBusy(false);
    if (error) setErr(error.message);
    else onDone();
  };
  const Mark = ({ v }: { v: boolean | null | undefined }) =>
    v == null ? <CircleHelp className="chk unknown" aria-label="Can't tell" /> : v ? <Check className="chk yes" aria-label="Matches" /> : <X className="chk no" aria-label="Doesn't match" />;
  return (
    <li className="review">
      <div className="acct-claim-top">
        <div>
          <Link href={`/dashboard?${new URLSearchParams({ name: c.sailor_name })}`} className="acct-claim-name" target="_blank">
            {c.sailor_name}
          </Link>
          <span className="muted small"> · {REL[c.relationship]} · {new Date(c.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
        </div>
      </div>
      <dl className="review-facts">
        <div>
          <dt>Sail number</dt>
          <dd>
            <Mark v={checks?.match.sail} /> {c.sail_number ?? "—"}
            {checks?.clubspot?.sail && <small className="muted"> · results show {checks.clubspot.sail}</small>}
          </dd>
        </div>
        <div>
          <dt>Team</dt>
          <dd>
            <Mark v={checks?.match.club} /> {c.home_club ?? "—"}
            {checks?.clubspot?.club && <small className="muted"> · results show {checks.clubspot.club}</small>}
          </dd>
        </div>
        <div>
          <dt>Clubspot record</dt>
          <dd>{checks ? (checks.clubspot ? `${checks.clubspot.regattas} regattas` : "No results found") : "Checking…"}</dd>
        </div>
        {c.techscore_slug && (
          <div>
            <dt>Techscore</dt>
            <dd>
              <Mark v={checks?.techscore?.nameMatches} />{" "}
              <a href={`https://scores.hssailing.org/sailors/${c.techscore_slug}/`} target="_blank" rel="noreferrer">
                {checks?.techscore ? `${checks.techscore.name}, ${checks.techscore.school} '${String(checks.techscore.year ?? "").slice(2)}` : c.techscore_slug}
              </a>
            </dd>
          </div>
        )}
        {checks && checks.others.length > 0 && (
          <div>
            <dt>Other claims</dt>
            <dd>{checks.others.map((o) => `${REL[o.relationship] ?? o.relationship} (${o.status})`).join(", ")}</dd>
          </div>
        )}
      </dl>
      {c.evidence && <p className="small review-evidence">&ldquo;{c.evidence}&rdquo;</p>}
      <div className="row review-actions">
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note to the sailor (optional)" maxLength={500} />
        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => decide(true)}>
          <BadgeCheck aria-hidden /> Verify
        </button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => decide(false)}>
          Reject
        </button>
      </div>
      {err && <p className="auth-error">{err}</p>}
    </li>
  );
}

function OrgRow({ o, onDone }: { o: PendingOrg; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const decide = async (approve: boolean) => {
    setBusy(true);
    await supabase()?.rpc("verify_org", { org: o.id, approve, note: null });
    setBusy(false);
    onDone();
  };
  return (
    <li className="review">
      <div className="acct-claim-top">
        <div>
          <b>{o.name}</b>
          <span className="muted small"> · {o.plan === "teamplus" ? "TeamPlus" : o.plan === "team" ? "Team" : "Club"} · {o.created_by_email ?? ""}</span>
        </div>
      </div>
      {o.verification_note && <p className="small review-evidence">&ldquo;{o.verification_note}&rdquo;</p>}
      <div className="row review-actions">
        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => decide(true)}>
          Verify team
        </button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => decide(false)}>
          Not verified
        </button>
      </div>
    </li>
  );
}
