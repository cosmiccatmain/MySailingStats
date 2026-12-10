"use client";

import { BadgeCheck, Clock, LogOut, ShieldCheck, XCircle } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { displayName, initials, refreshProfile, signOut, useAccount, type AccountType } from "@/lib/account";
import { RELATIONSHIPS } from "@/lib/claims";
import { fmtCredits, hasFeature, PLANS } from "@/lib/plans";
import { supabase } from "@/lib/supabase/client";
import { supabaseReady } from "@/lib/supabase/config";
import { useWallet } from "@/lib/wallet";
import { stripeBilling } from "@/lib/billing-mode";

type Claim = {
  id: string;
  sailor_key: string;
  sailor_name: string;
  relationship: "self" | "parent" | "coach";
  status: "pending" | "approved" | "rejected";
  reviewer_note: string | null;
  created_at: string;
};
export type ClaimedSailor = {
  sailor_key: string;
  display_name: string;
  bio: string | null;
  home_club: string | null;
  sail_number: string | null;
  class_year: number | null;
  boats: string | null;
  instagram: string | null;
  qualifications?: string | null;
};

const REL = Object.fromEntries(RELATIONSHIPS.map(([k, l]) => [k, l]));
const TYPE_LABEL: Record<AccountType, string> = { sailor: "Sailor", parent: "Parent", coach: "Coach", club: "Club" };
const dash = (name: string) => `/dashboard?${new URLSearchParams({ name })}`;

export function Account() {
  const account = useAccount();
  const router = useRouter();

  useEffect(() => {
    if (account.ready && !account.user && supabaseReady) router.replace(`/login?${new URLSearchParams({ next: "/account" })}`);
  }, [account.ready, account.user, router]);

  if (!supabaseReady)
    return (
      <section className="auth fx">
        <h1>Accounts are almost here</h1>
        <p className="muted">They switch on as soon as the account service is connected.</p>
      </section>
    );
  if (!account.ready || !account.user)
    return (
      <div className="acct" role="status">
        <div className="skel" style={{ height: 90, marginTop: 34 }} />
        <div className="skel" style={{ height: 220 }} />
      </div>
    );

  const name = displayName(account);
  return (
    <div className="acct">
      <header className="dash-head">
        <div className="dash-id">
          <span className="avatar" aria-hidden>
            {initials(name)}
          </span>
          <div>
            <h1>{name}</h1>
            <div className="sub">
              <span>{account.user.email}</span>
              {account.profile && <span>{TYPE_LABEL[account.profile.account_type]}</span>}
              {account.profile?.is_admin && <span>Admin</span>}
            </div>
          </div>
        </div>
        <div className="row" style={{ flexWrap: "wrap" }}>
          {account.profile?.is_admin && (
            <Link className="btn btn-secondary btn-sm" href="/admin/claims">
              <ShieldCheck aria-hidden /> Review claims
            </Link>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={async () => {
              await signOut();
              router.replace("/");
            }}
          >
            <LogOut aria-hidden /> Sign out
          </button>
        </div>
      </header>
      <Sailors userId={account.user.id} />
      <ProfileCard />
      <PlanCard />
      <Security email={account.user.email ?? ""} />
    </div>
  );
}

// ---------- claimed sailors ----------

function Sailors({ userId }: { userId: string }) {
  const [claims, setClaims] = useState<Claim[] | null>(null);
  const [cards, setCards] = useState<Record<string, ClaimedSailor>>({});
  const load = useCallback(async () => {
    const sb = supabase();
    if (!sb) return;
    const { data } = await sb.from("sailor_claims").select("id, sailor_key, sailor_name, relationship, status, reviewer_note, created_at").eq("user_id", userId).order("created_at", { ascending: false });
    const list = (data ?? []) as Claim[];
    setClaims(list);
    const keys = list.filter((c) => c.status === "approved").map((c) => c.sailor_key);
    if (keys.length) {
      const { data: rows } = await sb.from("claimed_sailors").select("*").in("sailor_key", keys);
      setCards(Object.fromEntries(((rows ?? []) as ClaimedSailor[]).map((r) => [r.sailor_key, r])));
    }
  }, [userId]);
  useEffect(() => {
    void load();
  }, [load]);

  const withdraw = async (id: string) => {
    await supabase()?.from("sailor_claims").delete().eq("id", id);
    void load();
  };

  return (
    <section className="card acct-card">
      <div className="card-head">
        <div>
          <h3>Your sailors</h3>
          <p>Claim a sailor to mark the profile as verified and edit its public details.</p>
        </div>
        <Link className="btn btn-primary btn-sm" href="/claim">
          Claim a profile
        </Link>
      </div>
      {claims == null ? (
        <div className="skel" style={{ height: 64 }} />
      ) : !claims.length ? (
        <p className="muted">
          No claimed profiles yet. Search your name, open your results, and choose <b>Claim this profile</b>.
        </p>
      ) : (
        <ul className="acct-claims">
          {claims.map((c) => (
            <li key={c.id}>
              <div className="acct-claim-top">
                <div>
                  <Link href={dash(c.sailor_name)} className="acct-claim-name">
                    {c.sailor_name}
                  </Link>
                  <span className="muted small"> · {REL[c.relationship]}</span>
                </div>
                <Status c={c} />
              </div>
              {c.status === "pending" && (
                <p className="small muted">
                  We check claims against the public results, usually within two days.{" "}
                  <button type="button" className="link" onClick={() => withdraw(c.id)}>
                    Withdraw
                  </button>
                </p>
              )}
              {c.status === "rejected" && c.reviewer_note && <p className="small muted">Reviewer: {c.reviewer_note}</p>}
              {c.status === "approved" && c.relationship !== "coach" && cards[c.sailor_key] && (
                <CardEditor card={cards[c.sailor_key]} onSaved={(r) => setCards((m) => ({ ...m, [r.sailor_key]: r }))} />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Status({ c }: { c: Claim }) {
  if (c.status === "approved")
    return (
      <span className="acct-status ok">
        <BadgeCheck aria-hidden /> Verified
      </span>
    );
  if (c.status === "rejected")
    return (
      <span className="acct-status no">
        <XCircle aria-hidden /> Not approved
      </span>
    );
  return (
    <span className="acct-status wait">
      <Clock aria-hidden /> Pending review
    </span>
  );
}

function CardEditor({ card, onSaved }: { card: ClaimedSailor; onSaved: (c: ClaimedSailor) => void }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(card);
  const [msg, setMsg] = useState("");
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const sb = supabase();
    if (!sb) return;
    const patch = {
      bio: f.bio?.trim() || null,
      home_club: f.home_club?.trim() || null,
      sail_number: f.sail_number?.trim() || null,
      class_year: f.class_year ? Number(f.class_year) : null,
      boats: f.boats?.trim() || null,
      instagram: f.instagram?.replace(/^@/, "").trim() || null,
      qualifications: f.qualifications?.replace(/\s+/g, " ").trim() || null,
    };
    const { data, error } = await sb.from("claimed_sailors").update(patch).eq("sailor_key", card.sailor_key).select().single();
    if (error) setMsg(error.message);
    else {
      onSaved(data as ClaimedSailor);
      setMsg("Saved. Your public profile is updated.");
      setOpen(false);
    }
  };
  if (!open)
    return (
      <p className="small">
        <button type="button" className="link" onClick={() => (setOpen(true), setMsg(""))}>
          Edit public profile
        </button>
        {msg && <span className="muted"> · {msg}</span>}
      </p>
    );
  const field = (k: keyof ClaimedSailor) => ({ value: (f[k] as string | number | null) ?? "", onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value }) });
  return (
    <form className="acct-form" onSubmit={save}>
      <label className="wide">
        About
        <textarea rows={3} maxLength={600} placeholder="Boats, goals, favourite venue…" {...field("bio")} />
      </label>
      <label>
        Home club
        <input maxLength={120} {...field("home_club")} />
      </label>
      <label>
        Sail number
        <input maxLength={20} {...field("sail_number")} />
      </label>
      <label>
        High school class of
        <input type="number" min={1990} max={2100} {...field("class_year")} />
      </label>
      <label>
        Boats
        <input maxLength={200} placeholder="Optimist, C420, ILCA 6" {...field("boats")} />
      </label>
      <label>
        Instagram
        <input maxLength={31} placeholder="@handle" {...field("instagram")} />
      </label>
      <label className="wide">
        Qualified for
        <input maxLength={300} placeholder="2027 Optimist Team Trials, US Youth Championship" {...field("qualifications")} />
        <span className="small faint">
          Separate with commas. Events you&rsquo;re registered for or have raced on Clubspot are added automatically.
        </span>
      </label>
      {msg && <p className="auth-error wide">{msg}</p>}
      <div className="row wide">
        <button type="submit" className="btn btn-primary btn-sm">
          Save profile
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

// ---------- profile, plan, security ----------

function ProfileCard() {
  const { profile } = useAccount();
  const [f, setF] = useState({ display_name: "", account_type: "sailor" as AccountType, home_club: "" });
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (profile) setF({ display_name: profile.display_name ?? "", account_type: profile.account_type, home_club: profile.home_club ?? "" });
  }, [profile]);
  if (!profile) return null;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error } = (await supabase()
      ?.from("profiles")
      .update({ display_name: f.display_name.trim() || null, account_type: f.account_type, home_club: f.home_club.trim() || null })
      .eq("id", profile.id)) ?? { error: null };
    setMsg(error ? error.message : "Saved.");
    if (!error) void refreshProfile();
  };
  return (
    <section className="card acct-card">
      <div className="card-head">
        <h3>Profile</h3>
      </div>
      <form className="acct-form" onSubmit={save}>
        <label>
          Name
          <input maxLength={80} value={f.display_name} onChange={(e) => setF({ ...f, display_name: e.target.value })} />
        </label>
        <label>
          Home club
          <input maxLength={120} value={f.home_club} onChange={(e) => setF({ ...f, home_club: e.target.value })} />
        </label>
        <div className="wide">
          <span className="lbl-text">Account type</span>
          <div className="seg" role="radiogroup" aria-label="Account type">
            {(Object.keys(TYPE_LABEL) as AccountType[]).map((t) => (
              <button key={t} type="button" role="radio" aria-checked={f.account_type === t} onClick={() => setF({ ...f, account_type: t })}>
                {TYPE_LABEL[t]}
              </button>
            ))}
          </div>
        </div>
        <div className="row wide">
          <button type="submit" className="btn btn-primary btn-sm">
            Save
          </button>
          {msg && <span className="small muted">{msg}</span>}
        </div>
      </form>
    </section>
  );
}

function PlanCard() {
  const w = useWallet();
  const params = useSearchParams();
  const plan = PLANS[w.plan];
  return (
    <section className="card acct-card">
      <div className="card-head">
        <div>
          <h3>Plan and credits</h3>
          <p>Saved to your account, so they follow you to any device.</p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          {stripeBilling && w.plan !== "free" && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={async () => {
                const r = await fetch("/api/billing/portal", { method: "POST" });
                const body = (await r.json().catch(() => ({}))) as { url?: string };
                if (body.url) window.location.href = body.url;
              }}
            >
              Manage billing
            </button>
          )}
          <Link className="btn btn-secondary btn-sm" href="/pricing">
            Change plan
          </Link>
        </div>
      </div>
      {params.get("checkout") === "success" && <p className="claim-note">Thanks! Your plan will show here as soon as Stripe confirms the payment.</p>}
      <div className="acct-plan">
        <div>
          <span className="k">Plan</span>
          <b>{plan.name}</b>
        </div>
        <div>
          <span className="k">Credits left</span>
          <b>{w.credits == null ? "Unlimited" : fmtCredits(w.credits)}</b>
        </div>
        <div>
          <span className="k">Dashboard</span>
          <b>{hasFeature(w.plan, "dashboardPlus") ? "DashboardPlus" : "DashboardGo"}</b>
        </div>
        <div>
          <span className="k">Renews</span>
          <b>{w.renewsAt ? new Date(w.renewsAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "—"}</b>
        </div>
      </div>
    </section>
  );
}

function Security({ email }: { email: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const reset = params.get("password") === "1";
  const ref = useRef<HTMLElement>(null);
  const [pw, setPw] = useState("");
  const [msg, setMsg] = useState(reset ? "Choose a new password." : "");
  const [confirm, setConfirm] = useState("");
  const [delMsg, setDelMsg] = useState("");
  useEffect(() => {
    if (reset) ref.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [reset]);

  const change = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error } = (await supabase()?.auth.updateUser({ password: pw })) ?? { error: null };
    setMsg(error ? error.message : "Password updated.");
    if (!error) setPw("");
  };
  const del = async () => {
    const r = await fetch("/api/account/delete", { method: "POST" });
    if (r.ok) {
      await signOut();
      router.replace("/");
    } else setDelMsg(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "Couldn't delete the account.");
  };

  return (
    <section className="card acct-card" ref={ref}>
      <div className="card-head">
        <h3>Sign-in and security</h3>
      </div>
      <form className="acct-form" onSubmit={change}>
        <input type="email" value={email} autoComplete="username" readOnly hidden />
        <label>
          {reset ? "New password" : "Change password"}
          <input type="password" minLength={8} required value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" autoFocus={reset} />
        </label>
        <div className="row" style={{ alignSelf: "end" }}>
          <button type="submit" className="btn btn-secondary btn-sm">
            Update password
          </button>
        </div>
        {msg && <p className="small muted wide">{msg}</p>}
      </form>
      <details className="acct-danger">
        <summary>Delete account</summary>
        <p className="small muted">
          This permanently deletes your account, profile and claims. Verified sailor profiles become unclaimed. Type DELETE to confirm.
        </p>
        <div className="row">
          <input value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-label="Type DELETE to confirm" style={{ maxWidth: 160 }} />
          <button type="button" className="btn btn-sm acct-del" disabled={confirm !== "DELETE"} onClick={del}>
            Delete my account
          </button>
        </div>
        {delMsg && <p className="auth-error">{delMsg}</p>}
      </details>
    </section>
  );
}
