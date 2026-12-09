"use client";

import { BadgeCheck, Users } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useAccount } from "@/lib/account";
import { useBadge } from "@/lib/badges";
import { RELATIONSHIPS, cleanClaim, type Relationship } from "@/lib/claims";
import { clubKey } from "@/lib/clubs";
import { supabase } from "@/lib/supabase/client";
import { supabaseReady } from "@/lib/supabase/config";

export function ClaimForm() {
  const params = useSearchParams();
  const account = useAccount();
  const [name, setName] = useState(params.get("name") ?? "");
  const [rel, setRel] = useState<Relationship>(account.profile?.account_type === "parent" ? "parent" : account.profile?.account_type === "coach" ? "coach" : "self");
  const [sail, setSail] = useState("");
  const [team, setTeam] = useState(account.profile?.home_club ?? "");
  const [ts, setTs] = useState(params.get("ts") ? `https://scores.hssailing.org/sailors/${params.get("ts")}/` : "");
  const [evidence, setEvidence] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ team: string | null } | null>(null);
  const [teamOrg, setTeamOrg] = useState<string | null>(null);
  const badge = useBadge(name.trim().length > 4 ? name : null);

  useEffect(() => {
    if (account.profile?.account_type === "parent") setRel("parent");
    if (account.profile?.home_club && !team) setTeam(account.profile.home_club);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account.profile]);

  // Does this club have a team subscription? Then its membership admins review the request.
  useEffect(() => {
    const sb = supabase();
    const key = clubKey(team);
    if (!sb || key.length < 3) return setTeamOrg(null);
    let live = true;
    const t = setTimeout(async () => {
      const { data } = await sb.from("orgs").select("name").eq("club_key", key).in("subscription_status", ["active", "past_due"]).limit(1);
      if (live) setTeamOrg(data?.[0]?.name ?? null);
    }, 350);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [team]);

  if (!supabaseReady)
    return (
      <section className="auth fx">
        <h1>Verification opens soon</h1>
        <p className="muted">You&rsquo;ll be able to verify your sailing profile with your sail number and team as soon as accounts switch on.</p>
      </section>
    );
  if (!account.ready) return <div className="skel" style={{ height: 300, marginTop: 40 }} />;
  if (!account.user) {
    const next = `/claim?${params.toString()}`;
    return (
      <section className="auth fx">
        <span className="auth-ico blue" aria-hidden>
          <BadgeCheck />
        </span>
        <h1>Verify {params.get("name") || "your profile"}</h1>
        <p className="muted">Create a free account or sign in, then confirm the sail number and team. Verified sailors get a blue check everywhere on sailingstats.com.</p>
        <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
          <Link className="btn btn-primary btn-lg" href={`/login?${new URLSearchParams({ next, mode: "signup" })}`}>
            Create account
          </Link>
          <Link className="btn btn-secondary btn-lg" href={`/login?${new URLSearchParams({ next })}`}>
            Sign in
          </Link>
        </div>
      </section>
    );
  }

  if (done)
    return (
      <section className="auth fx">
        <span className="auth-ico blue" aria-hidden>
          <BadgeCheck />
        </span>
        <h1>Request sent</h1>
        <p className="muted">
          {done.team
            ? `${done.team}'s membership admins will check it. You'll get a message in your inbox when they do.`
            : "We'll check the sail number and team against the race results, usually within two days. You'll get a message in your inbox."}
        </p>
        <div className="row" style={{ gap: 10 }}>
          <Link className="btn btn-primary" href="/account">
            Go to your account
          </Link>
          <Link className="btn btn-ghost" href={`/dashboard?${new URLSearchParams({ name })}`}>
            Back to results
          </Link>
        </div>
      </section>
    );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const c = cleanClaim({ name, relationship: rel, sail, club: team, techscore: ts, evidence });
    if ("error" in c) return setError(c.error);
    setBusy(true);
    setError("");
    const r = await fetch("/api/account/claims", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, relationship: rel, sail, club: team, techscore: ts, evidence }),
    });
    const body = (await r.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!r.ok) setError(body.error ?? "Couldn't send the request.");
    else setDone({ team: teamOrg });
  };

  return (
    <section className="auth claim fx">
      <span className="auth-ico blue" aria-hidden>
        <BadgeCheck />
      </span>
      <h1>Verify a sailing profile</h1>
      <p className="muted">Confirm the sail number and team this sailor races with. Verified profiles get a blue check; members on a paid plan get a gold one.</p>
      {badge && (
        <p className="claim-note">
          <BadgeCheck aria-hidden /> {badge.display_name} is already verified. A parent or coach can still link to the profile; if someone else claimed you, tell us below.
        </p>
      )}
      <form className="auth-form" onSubmit={submit}>
        <label>
          Sailor&rsquo;s name, as it appears in results
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="First Last" maxLength={80} />
        </label>
        <div className="auth-field">
          <span className="lbl">You are</span>
          <div className="claim-rel" role="radiogroup">
            {RELATIONSHIPS.map(([v, l, d]) => (
              <button key={v} type="button" role="radio" aria-checked={rel === v} onClick={() => setRel(v)}>
                <b>{l}</b>
                <small>{d}</small>
              </button>
            ))}
          </div>
        </div>
        <div className="auth-two">
          <label>
            Sail number{rel === "coach" ? " (optional)" : ""}
            <input value={sail} onChange={(e) => setSail(e.target.value)} placeholder="22179" maxLength={20} required={rel !== "coach"} />
          </label>
          <label>
            Team or club
            <input value={team} onChange={(e) => setTeam(e.target.value)} placeholder="Annapolis Yacht Club" maxLength={120} required />
          </label>
        </div>
        {teamOrg && (
          <p className="claim-note">
            <Users aria-hidden /> {teamOrg} has a team subscription, so its membership admins review this request and add you to the team.
          </p>
        )}
        <label>
          Techscore profile (high school sailors, optional)
          <input value={ts} onChange={(e) => setTs(e.target.value)} placeholder="https://scores.hssailing.org/sailors/your-name/" />
        </label>
        <label>
          Anything that helps (optional)
          <textarea value={evidence} onChange={(e) => setEvidence(e.target.value)} rows={3} maxLength={1000} placeholder="Regattas you sailed, coach's name, boat name…" />
        </label>
        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
          {busy ? "Sending…" : teamOrg ? `Send to ${teamOrg}` : "Send for verification"}
        </button>
      </form>
    </section>
  );
}
