"use client";

import { BadgeCheck, Check, Mail, Search, Ticket, Users } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useAccount } from "@/lib/account";
import { PLANS } from "@/lib/plans";
import type { ClubHit } from "@/lib/search";
import { supabaseReady } from "@/lib/supabase/config";
import { choosePlan } from "@/lib/wallet";
import { useAppliedPromo } from "@/lib/promo-client";
import { stripeBilling } from "@/lib/billing-mode";
import { Select } from "@/components/ui/Select";

type Step = "club" | "subscribe" | "verify" | "invite" | "done";
const STEPS: [Step, string][] = [
  ["club", "Your club"],
  ["subscribe", "Subscribe"],
  ["verify", "Verify the club"],
  ["invite", "Invite your team"],
  ["done", "Done"],
];

/** Parse "Name <email>", "Name, email" or a bare email, one per line. */
export function parseInvites(text: string): { email: string; name?: string }[] {
  const out: { email: string; name?: string }[] = [];
  for (const raw of text.split(/[\n;]+/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = /([^\s<>,]+@[^\s<>,]+\.[^\s<>,]+)/.exec(line);
    if (!m) continue;
    const name = line.replace(m[0], "").replace(/[<>,"]/g, " ").replace(/\s+/g, " ").trim();
    out.push({ email: m[1].toLowerCase(), ...(name ? { name } : {}) });
  }
  return out;
}

export function TeamSetup() {
  const params = useSearchParams();
  const router = useRouter();
  const account = useAccount();
  const [plan, setPlan] = useState<"team" | "teamplus">(params.get("plan") === "team" ? "team" : "teamplus");
  const [orgId, setOrgId] = useState(params.get("org") ?? "");
  const [step, setStep] = useState<Step>((params.get("step") as Step) || (params.get("org") ? "verify" : "club"));
  const [club, setClub] = useState<{ name: string; id: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const applied = useAppliedPromo();
  const [promo, setPromo] = useState("");
  useEffect(() => setPromo((p) => p || applied?.code || ""), [applied]);

  const go = (s: Step, org = orgId) => {
    setStep(s);
    setError("");
    const u = new URL(window.location.href);
    u.searchParams.set("step", s);
    if (org) u.searchParams.set("org", org);
    window.history.replaceState(null, "", u);
  };

  if (!supabaseReady)
    return (
      <section className="auth fx">
        <span className="auth-ico" aria-hidden>
          <Users />
        </span>
        <h1>Team dashboards are almost here</h1>
        <p className="muted">Team and TeamPlus switch on as soon as accounts are connected: club verification, member invitations and team rankings.</p>
        <Link className="btn btn-secondary" href="/pricing?for=enterprise">
          See team plans
        </Link>
      </section>
    );
  if (!account.ready) return <div className="skel" style={{ height: 320, marginTop: 40 }} />;
  if (!account.user)
    return (
      <section className="auth fx">
        <span className="auth-ico" aria-hidden>
          <Users />
        </span>
        <h1>Set up your team</h1>
        <p className="muted">Create an account or sign in first. You&rsquo;ll be the team&rsquo;s admin.</p>
        <div className="row" style={{ gap: 10 }}>
          <Link className="btn btn-primary btn-lg" href={`/login?${new URLSearchParams({ next: `/team/setup?${params}`, mode: "signup" })}`}>
            Create account
          </Link>
          <Link className="btn btn-secondary btn-lg" href={`/login?${new URLSearchParams({ next: `/team/setup?${params}` })}`}>
            Sign in
          </Link>
        </div>
      </section>
    );

  const subscribe = async () => {
    if (!club) return go("club");
    setBusy(true);
    setError("");
    const r = await fetch("/api/team/org", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: club.name, clubspotClubId: club.id, plan, ...(promo.trim() ? { promo: promo.trim() } : {}) }),
    });
    const body = (await r.json().catch(() => ({}))) as { orgId?: string; checkoutUrl?: string | null; error?: string };
    setBusy(false);
    if (!r.ok || !body.orgId) return setError(body.error ?? "Couldn't create the team.");
    setOrgId(body.orgId);
    if (body.checkoutUrl) {
      window.location.href = body.checkoutUrl;
      return;
    }
    choosePlan(plan); // demo billing: active now
    go("verify", body.orgId);
  };

  const idx = STEPS.findIndex(([s]) => s === step);
  return (
    <div className="ts fx">
      <header className="ts-head">
        <h1>Set up your team</h1>
        <ol className="ts-steps">
          {STEPS.map(([s, l], i) => (
            <li key={s} className={i < idx ? "done" : i === idx ? "on" : ""}>
              <span>{i < idx ? <Check aria-hidden /> : i + 1}</span>
              {l}
            </li>
          ))}
        </ol>
      </header>

      {step === "club" && <ClubStep value={club} onPick={(c) => (setClub(c), go("subscribe"))} />}

      {step === "subscribe" && (
        <section className="ts-panel">
          <h2>Choose your team plan</h2>
          <p className="muted">for {club?.name ?? "your club"}</p>
          <div className="ts-plans">
            {(["team", "teamplus"] as const).map((p) => (
              <button key={p} type="button" className={`ts-plan${plan === p ? " on" : ""}`} onClick={() => setPlan(p)} aria-pressed={plan === p}>
                <b>{PLANS[p].name}</b>
                <span className="price">${PLANS[p].price}/month</span>
                <span className="muted small">{p === "team" ? "Up to 40 members" : "Every sailor in your program"}</span>
              </button>
            ))}
          </div>
          <label className="ts-promo">
            <span>
              <Ticket aria-hidden /> Promo code <small className="muted">(optional)</small>
            </span>
            <input value={promo} onChange={(e) => setPromo(e.target.value)} placeholder="Promo code" autoCapitalize="characters" spellCheck={false} />
          </label>
          {error && <p className="auth-error">{error}</p>}
          <div className="row" style={{ gap: 10 }}>
            <button type="button" className="btn btn-primary btn-lg" disabled={busy || !club} onClick={subscribe}>
              {busy
                ? "One moment…"
                : promo.trim()
                  ? applied?.code.toLowerCase() === promo.trim().toLowerCase() && applied.percent < 100
                    ? `Subscribe to ${PLANS[plan].name}, ${applied.percent}% off`
                    : "Continue with promo code"
                  : stripeBilling
                    ? `Subscribe to ${PLANS[plan].name}`
                    : `Start ${PLANS[plan].name}`}
            </button>
            <button type="button" className="btn btn-ghost btn-lg" onClick={() => go("club")}>
              Change club
            </button>
          </div>
        </section>
      )}

      {step === "verify" && orgId && <VerifyStep orgId={orgId} onDone={() => go("invite")} />}
      {step === "invite" && orgId && <InviteStep orgId={orgId} onDone={() => go("done")} />}
      {step === "done" && (
        <section className="ts-panel">
          <span className="auth-ico blue" aria-hidden>
            <BadgeCheck />
          </span>
          <h2>Your team is set up</h2>
          <p className="muted">
            Invitations are on their way. Sailors who verify their profile with your club now come to you for approval, and join the team when you
            approve them.
          </p>
          <button type="button" className="btn btn-primary btn-lg" onClick={() => router.push("/team")}>
            Open the team dashboard
          </button>
        </section>
      )}
      {(step === "verify" || step === "invite") && !orgId && <p className="auth-error">Start from the first step to create your team.</p>}
    </div>
  );
}

function ClubStep({ value, onPick }: { value: { name: string; id: string | null } | null; onPick: (c: { name: string; id: string | null }) => void }) {
  const [q, setQ] = useState(value?.name ?? "");
  const [hits, setHits] = useState<ClubHit[]>([]);
  useEffect(() => {
    if (q.trim().length < 3) return setHits([]);
    let live = true;
    const t = setTimeout(async () => {
      const r = await fetch(`/api/search?${new URLSearchParams({ q, type: "clubs" })}`).catch(() => null);
      const body = r?.ok ? ((await r.json()) as { clubs: ClubHit[] }) : null;
      if (live) setHits((body?.clubs ?? []).filter((c) => c.match === "name").slice(0, 6));
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);
  return (
    <section className="ts-panel">
      <h2>Which club or team is this for?</h2>
      <p className="muted">Pick it from Clubspot so we can pull your team&rsquo;s results automatically.</p>
      <label className="tm-search ts-search">
        <Search aria-hidden />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Annapolis Yacht Club" autoFocus aria-label="Club name" />
      </label>
      <ul className="ts-hits">
        {hits.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => onPick({ name: c.name, id: c.id })}>
              <b>{c.name}</b>
              <span className="muted small">{c.location || "Clubspot club"}</span>
            </button>
          </li>
        ))}
      </ul>
      {q.trim().length >= 3 && (
        <button type="button" className="link" onClick={() => onPick({ name: q.trim(), id: null })}>
          My club isn&rsquo;t on Clubspot: use &ldquo;{q.trim()}&rdquo;
        </button>
      )}
    </section>
  );
}

const ROLES = ["Junior program director", "Head coach", "Coach", "Club staff", "Parent volunteer", "Other"];

function VerifyStep({ orgId, onDone }: { orgId: string; onDone: () => void }) {
  const [role, setRole] = useState(ROLES[0]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const applied = useAppliedPromo();
  const [promo, setPromo] = useState("");
  useEffect(() => setPromo((p) => p || applied?.code || ""), [applied]);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await fetch("/api/team/org", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ orgId, role, note }) });
    setBusy(false);
    if (r.ok) onDone();
    else setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "Couldn't send.");
  };
  return (
    <form className="ts-panel" onSubmit={send}>
      <h2>Verify that you represent the club</h2>
      <p className="muted">
        A verified team shows a check next to its name, and sailors verifying with your club come to you. We confirm with the club, usually
        within two days. Your team works in the meantime.
      </p>
      <ol className="ts-how">
        <li>Tell us your role at the club.</li>
        <li>Tell us how to confirm it: your club email address, a staff page listing you, or the club office&rsquo;s contact.</li>
        <li>We check and you get a message in your inbox.</li>
      </ol>
      <div className="field">
        <span>Your role</span>
        <Select className="block" label="Your role" value={role} onChange={setRole} options={ROLES.map((r) => ({ value: r, label: r }))} />
      </div>
      <label>
        How can we confirm it?
        <textarea required rows={3} maxLength={860} value={note} onChange={(e) => setNote(e.target.value)} placeholder="I'm listed on ayc.org/junior-sailing; club office: (410) 555-0100" />
      </label>
      {error && <p className="auth-error">{error}</p>}
      <div className="row" style={{ gap: 10 }}>
        <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>
          Send for verification
        </button>
        <button type="button" className="btn btn-ghost btn-lg" onClick={onDone}>
          Skip for now
        </button>
      </div>
    </form>
  );
}

export function InviteStep({ orgId, onDone, compact }: { orgId: string; onDone?: () => void; compact?: boolean }) {
  const [emails, setEmails] = useState("");
  const [names, setNames] = useState("");
  const [role, setRole] = useState<"sailor" | "parent" | "coach" | "admin">("sailor");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const applied = useAppliedPromo();
  const [promo, setPromo] = useState("");
  useEffect(() => setPromo((p) => p || applied?.code || ""), [applied]);
  const [results, setResults] = useState<{ email?: string; name?: string; result: string }[] | null>(null);
  const invites = parseInvites(emails);
  const nameList = names.split(/\n+/).map((n) => n.trim()).filter(Boolean);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invites.length && !nameList.length) return setError("Add at least one email address or sailor name.");
    setBusy(true);
    setError("");
    const r = await fetch("/api/team/invite", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orgId, role, invites, names: nameList }),
    });
    const body = (await r.json().catch(() => ({}))) as { results?: typeof results; error?: string };
    setBusy(false);
    if (!r.ok) return setError(body.error ?? "Couldn't send invitations.");
    setResults(body.results ?? []);
    setEmails("");
    setNames("");
  };
  return (
    <form className={compact ? "ts-invite" : "ts-panel"} onSubmit={send}>
      {!compact && (
        <>
          <h2>Invite your team</h2>
          <p className="muted">
            People who already have an account get the invitation in their sailingstats.com inbox. Everyone else gets an email with a link to join.
          </p>
        </>
      )}
      <label>
        <span className="row" style={{ gap: 6 }}>
          <Mail aria-hidden className="lbl-ico" /> Email addresses, one per line
        </span>
        <textarea rows={compact ? 3 : 5} value={emails} onChange={(e) => setEmails(e.target.value)} placeholder={"Margot McGeagh <margot@example.com>\nparent@example.com"} />
        {invites.length > 0 && <small className="muted">{invites.length} invitation{invites.length === 1 ? "" : "s"}</small>}
      </label>
      <div className="field">
        <span>Invite as</span>
        <Select
          className="block"
          label="Invite as"
          value={role}
          onChange={setRole}
          options={[
            { value: "sailor", label: "Sailors" },
            { value: "parent", label: "Parents" },
            { value: "coach", label: "Coaches" },
            { value: "admin", label: "Membership admins", hint: "Can invite people and approve verifications" },
          ]}
        />
      </div>
      <label>
        Sailors without an email (added to the roster for rankings), one name per line
        <textarea rows={compact ? 2 : 3} value={names} onChange={(e) => setNames(e.target.value)} placeholder="First Last, as in race results" />
      </label>
      {error && <p className="auth-error">{error}</p>}
      {results && (
        <ul className="ts-results">
          {results.map((r, i) => (
            <li key={i}>
              <b>{r.email ?? r.name}</b> <span className="muted">· {r.result}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="row" style={{ gap: 10 }}>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "Sending…" : "Send invitations"}
        </button>
        {onDone && (
          <button type="button" className="btn btn-ghost" onClick={onDone}>
            {results ? "Continue" : "Skip for now"}
          </button>
        )}
      </div>
    </form>
  );
}
