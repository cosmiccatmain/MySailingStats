"use client";

// Admin page: give any account a plan for free (no end date), see who has
// one, and take it back.

import { Gift } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Select } from "@/components/ui/Select";
import { GRANTABLE } from "@/lib/grants";
import { PLANS, type PlanId } from "@/lib/plans";

type Grant = { id: string; email: string | null; display_name: string | null; plan: PlanId; granted_at: string | null };

const PLAN_OPTIONS = GRANTABLE.map((p) => ({
  value: p,
  label: PLANS[p].name,
  hint: `$${PLANS[p].price}/month value${p === "team" || p === "teamplus" ? " · they set the team up free" : ""}`,
}));

export function AdminGrants() {
  const [grants, setGrants] = useState<Grant[] | null>(null);
  const [email, setEmail] = useState("");
  const [plan, setPlan] = useState<PlanId>("platinum");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/grants");
    const body = (await r.json().catch(() => ({}))) as { grants?: Grant[]; error?: string };
    if (r.ok) setGrants(body.grants ?? []);
    else setErr(body.error ?? "Couldn't load free subscriptions.");
  }, []);
  useEffect(() => void load(), [load]);

  const give = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    setMsg("");
    const r = await fetch("/api/admin/grants", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, plan }) });
    const body = (await r.json().catch(() => ({}))) as { name?: string; hasStripe?: boolean; error?: string };
    setBusy(false);
    if (!r.ok) return setErr(body.error ?? "Couldn't give the plan.");
    setMsg(
      `${body.name} now has ${PLANS[plan].name} for free. They got a message in their inbox.` +
        (body.hasStripe ? " If they also pay through Stripe, cancel that subscription in Stripe so they aren't charged." : ""),
    );
    setEmail("");
    void load();
  };

  const remove = async (g: Grant) => {
    if (!window.confirm(`Take ${PLANS[g.plan].name} back from ${g.display_name || g.email}? Their account goes back to Free.`)) return;
    const r = await fetch("/api/admin/grants", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: g.id }) });
    if (r.ok) void load();
    else setErr("Couldn't take the plan back.");
  };

  return (
    <section className="card acct-card">
      <div className="card-head">
        <h3>
          <Gift aria-hidden className="h-ico" /> Free subscriptions
        </h3>
      </div>
      <p className="muted small">Give any account a plan at no cost, with no end date. They need to have signed up first.</p>
      <form className="grant-form" onSubmit={give}>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Their account email" aria-label="Account email" required />
        <Select label="Plan" value={plan} onChange={setPlan} options={PLAN_OPTIONS} />
        <button type="submit" className="btn btn-primary" disabled={busy || !email.trim()}>
          {busy ? "Giving…" : "Give free plan"}
        </button>
      </form>
      {msg && <p className="grant-ok">{msg}</p>}
      {err && <p className="auth-error">{err}</p>}
      {grants && grants.length > 0 && (
        <ul className="grant-list">
          {grants.map((g) => (
            <li key={g.id}>
              <div>
                <b>{g.display_name || g.email}</b>
                <span className="muted small">
                  {g.display_name && g.email ? `${g.email} · ` : ""}
                  {PLANS[g.plan]?.name ?? g.plan}
                  {g.granted_at ? ` · since ${new Date(g.granted_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}` : ""}
                </span>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(g)}>
                Take back
              </button>
            </li>
          ))}
        </ul>
      )}
      {grants && grants.length === 0 && <p className="muted small">Nobody has a free plan from an admin yet.</p>}
    </section>
  );
}
