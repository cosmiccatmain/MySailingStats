"use client";

import { BarChart3, Check, CheckCircle2, Gauge, Gift, Info, Minus, Sparkles, Ticket } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { DashboardCompare } from "./DashboardCompare";
import { CREDITS_PER_SEARCH, FREE_CREDITS, PERSONAL_PLANS, PLANS, fmtCredits, hasFeature, type Plan, type PlanId } from "@/lib/plans";
import { choosePlan, useWallet } from "@/lib/wallet";
import { LEVELS } from "@/lib/search-levels";
import { refreshProfile, useAccount } from "@/lib/account";
import { setAppliedPromo, useAppliedPromo, type AppliedPromo } from "@/lib/promo-client";
import { stripeBilling } from "@/lib/billing-mode";

const SALES_EMAIL = process.env.NEXT_PUBLIC_SALES_EMAIL || "sales@sailingstats.com";

/** Two-option sliding switch. */
function Slider<T extends string>({ value, options, onChange, small, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; small?: boolean; label: string }) {
  const i = Math.max(0, options.findIndex(([v]) => v === value));
  const pad = small ? 3 : 4;
  return (
    <div className={`p-switch${small ? " small" : ""}`} role="radiogroup" aria-label={label} style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      <span className="knob" aria-hidden style={{ left: `calc(${(i * 100) / options.length}% + ${i === 0 ? pad : 0}px)`, width: `calc(${100 / options.length}% - ${pad}px)` }} />
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

function PlanCard({ plan, current, onChoose, top, off }: { plan: Plan; current: boolean; onChoose: (p: Plan) => void; top?: React.ReactNode; off?: number }) {
  const free = off === 100;
  const fmt = (n: number) => (n % 1 ? n.toFixed(2) : String(n));
  const perSearch = Number.isFinite(plan.credits) ? Math.floor(plan.credits / CREDITS_PER_SEARCH) : null; // standard (Gust) searches
  const plus = plan.features.includes("dashboardPlus");
  return (
    <div className={`p-card${plan.highlight ? " hl" : ""}`}>
      {plan.highlight && <span className="p-ribbon">{plan.enterprise ? "Best for programs" : "Most popular"}</span>}
      <div className="p-name">
        <span>{plan.name}</span>
        {current && <span className="p-current">Current plan</span>}
      </div>
      {top}
      {plan.price == null ? (
        <div className="p-price talk">Custom pricing</div>
      ) : off && plan.price > 0 ? (
        <div className="p-price">
          {free ? "Free" : `$${fmt(Math.round(plan.price * (100 - off)) / 100)}`} <s className="p-was">${fmt(plan.price)}</s>
          <small> {free ? "with your promo code" : `/ month, ${off}% off`}</small>
        </div>
      ) : (
        <div className="p-price">
          ${plan.price % 1 ? plan.price.toFixed(2) : plan.price}
          <small> / month</small>
        </div>
      )}
      <p className="p-blurb">{plan.blurb}</p>
      <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
        <span className="p-credits">
          <Gauge aria-hidden /> {fmtCredits(plan.credits)} credits / mo
        </span>
        <span className="p-dash">
          {plus ? <Sparkles aria-hidden /> : <BarChart3 aria-hidden />}
          {plus ? "DashboardPlus" : "DashboardGo"}
        </span>
      </div>
      <div className="p-per">{perSearch != null ? `About ${perSearch.toLocaleString("en-US")} standard searches a month` : "Unlimited searches"}</div>
      <ul>
        {plan.perks.map((p) => (
          <li key={p.text}>
            <Check aria-hidden />
            <span>
              {p.text}
              {p.soon && <span className="p-soon">Soon</span>}
            </span>
          </li>
        ))}
      </ul>
      {plan.price == null ? (
        <button type="button" className="btn btn-primary btn-block btn-lg" onClick={() => onChoose(plan)}>
          Contact sales
        </button>
      ) : (
        <button type="button" className={`btn btn-block btn-lg ${current ? "btn-secondary" : "btn-primary"}`} disabled={current} onClick={() => onChoose(plan)}>
          {current ? "Your current plan" : free ? `Get ${plan.name} free` : off ? `Choose ${plan.name}, ${off}% off` : `Choose ${plan.name}`}
        </button>
      )}
    </div>
  );
}

function SalesModal({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [org, setOrg] = useState("");
  const [sailors, setSailors] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const body = `Name: ${name}\nClub / organization: ${org}\nApprox. sailors: ${sailors}\n\n${msg}`;
  const href = `mailto:${SALES_EMAIL}?${new URLSearchParams({ subject: `Club plan — ${org || "inquiry"}`, body }).toString().replace(/\+/g, "%20")}`;
  return (
    <div className="m-backdrop" onClick={onClose}>
      <form
        className="m-card"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          window.location.href = href;
          onClose();
        }}
      >
        <h3>Contact sales</h3>
        <p className="muted small">Club plans are priced by program size. Tell us about yours and we&rsquo;ll be in touch.</p>
        <label>
          Your name
          <input required value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </label>
        <label>
          Club or organization
          <input required value={org} onChange={(e) => setOrg(e.target.value)} />
        </label>
        <label>
          Approximate number of sailors
          <input inputMode="numeric" value={sailors} onChange={(e) => setSailors(e.target.value)} />
        </label>
        <label>
          Anything else
          <textarea value={msg} onChange={(e) => setMsg(e.target.value)} />
        </label>
        <div className="row" style={{ justifyContent: "flex-end", marginTop: 6 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            Send
          </button>
        </div>
      </form>
    </div>
  );
}

type Row = [string, string | null, (p: Plan) => boolean | string];
const ROWS: Row[] = [
  ["Monthly credits", `${CREDITS_PER_SEARCH} per standard search`, (p) => fmtCredits(p.credits)],
  ["Dashboard", null, (p) => (p.features.includes("dashboardPlus") ? "Plus" : "Go")],
  ["Every regatta and race", "Results, scores and full fleets", () => true],
  ["Finish charts and filters", "Season, fleet and race-number views", () => true],
  ["CSV export", null, (p) => p.features.includes("csvExport")],
  ["Club Search", "Team results for any club", (p) => p.features.includes("clubSearch")],
  ["Multi Compare", "Sailors side by side", (p) => (p.features.includes("multiCompare") ? `Up to ${p.compareLimit}` : false)],
  ["Fleet-strength rating", "Adjusts for how strong each fleet was", (p) => p.features.includes("dashboardPlus")],
  ["Rating history and insights", null, (p) => p.features.includes("dashboardPlus")],
  ["Rival Radar", "Head-to-head record vs everyone", (p) => p.features.includes("rivalRadar")],
];

function CompareTable({ ids }: { ids: PlanId[] }) {
  return (
    <div className="table-wrap p-table">
      <table>
        <thead>
          <tr>
            <th>Feature</th>
            {ids.map((id) => (
              <th key={id}>{PLANS[id].name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map(([label, sub, f]) => (
            <tr key={label}>
              <td>
                {label}
                {sub && <small>{sub}</small>}
              </td>
              {ids.map((id) => {
                const v = f(PLANS[id]);
                return (
                  <td key={id}>
                    {v === true ? <CheckCircle2 className="yes" aria-label="Included" /> : v === false ? <Minus className="no" aria-label="Not included" /> : <b className="small">{v}</b>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The deal: Platinum free for 3 days, once per account, no card. */
function TrialDeal({ onToast }: { onToast: (m: string) => void }) {
  const account = useAccount();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const p = account.profile;
  const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  if (!account.ready || (account.user && !p)) return null;
  if (p?.trial_ends_at && Date.parse(p.trial_ends_at) > Date.now())
    return (
      <div className="deal on">
        <Gift aria-hidden />
        <span>
          <b>Platinum trial</b> until {fmtDay(p.trial_ends_at)}. After that you&rsquo;re back on Free unless you choose a plan.
        </span>
      </div>
    );
  // Shown to visitors and to accounts on Free that haven't had their trial yet.
  if (p && (p.plan !== "free" || p.trial_used_at)) return null;
  const start = async () => {
    if (!account.user) return router.push(`/login?${new URLSearchParams({ next: "/pricing?trial=1", mode: "signup" })}`);
    setBusy(true);
    const r = await fetch("/api/billing/trial", { method: "POST" });
    const body = (await r.json().catch(() => ({}))) as { endsAt?: string; error?: string };
    setBusy(false);
    if (!r.ok || !body.endsAt) return onToast(body.error ?? "Couldn't start the trial.");
    choosePlan("platinum");
    await refreshProfile();
    onToast(`Platinum is on free until ${fmtDay(body.endsAt)}.`);
  };
  return (
    <div className="deal">
      <Gift aria-hidden />
      <span>
        <b>Try Platinum free for 3 days.</b> Fleet-strength ratings, Rival Radar and 10,000 credits. Once per account, no card needed.
      </span>
      <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={start}>
        {busy ? "Starting…" : account.user ? "Start free trial" : "Sign up to start"}
      </button>
    </div>
  );
}

/** "Have a promo code?": checks the code with the server, then every plan shows as free. */
function PromoBox({ signedIn, applied, onToast }: { signedIn: boolean; applied: AppliedPromo | null; onToast: (m: string) => void }) {
  const sp = useSearchParams();
  const router = useRouter();
  const [open, setOpen] = useState(!!sp.get("promo"));
  const [code, setCode] = useState(sp.get("promo") ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (applied)
    return (
      <div className="p-promo on">
        <Ticket aria-hidden />
        <span>
          Promo code <b>{applied.code.toUpperCase()}</b> applied:{" "}
          {applied.percent === 100 ? "every plan is free." : `${applied.percent}% off every plan, every month.`}
        </span>
        <button type="button" className="link" onClick={() => setAppliedPromo(null)}>
          Remove
        </button>
      </div>
    );
  if (!open)
    return (
      <div className="p-promo">
        <button type="button" className="link" onClick={() => setOpen(true)}>
          <Ticket aria-hidden /> Have a promo code?
        </button>
      </div>
    );
  const apply = async (e: React.FormEvent) => {
    e.preventDefault();
    const c = code.trim();
    if (!c) return;
    if (!signedIn) return router.push(`/login?${new URLSearchParams({ next: `/pricing?promo=${encodeURIComponent(c)}`, mode: "signup" })}`);
    setBusy(true);
    setErr("");
    const r = await fetch("/api/billing/promo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: c }) });
    const body = (await r.json().catch(() => ({}))) as { error?: string; percent?: number };
    setBusy(false);
    if (!r.ok || !body.percent) return setErr(body.error ?? "That promo code isn't valid.");
    setAppliedPromo({ code: c, percent: body.percent });
    onToast(body.percent === 100 ? "Promo code applied: pick any plan, it's free." : `Promo code applied: ${body.percent}% off any plan.`);
  };
  return (
    <form className="p-promo form" onSubmit={apply}>
      <Ticket aria-hidden />
      <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Promo code" aria-label="Promo code" autoFocus autoCapitalize="characters" spellCheck={false} />
      <button type="submit" className="btn btn-secondary btn-sm" disabled={busy || !code.trim()}>
        {busy ? "Checking…" : signedIn ? "Apply" : "Sign in to apply"}
      </button>
      {err && <span className="p-promo-err">{err}</span>}
    </form>
  );
}

export function Pricing() {
  const sp = useSearchParams();
  const wallet = useWallet();
  const [mode, setMode] = useState<"personal" | "enterprise">(sp.get("for") === "enterprise" ? "enterprise" : "personal");
  const [teamTier, setTeamTier] = useState<"team" | "teamplus">("teamplus");
  const [sales, setSales] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => setMode(sp.get("for") === "enterprise" ? "enterprise" : "personal"), [sp]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const router = useRouter();
  const account = useAccount();
  const promo = useAppliedPromo();
  const pick = async (p: Plan) => {
    if (p.price == null) return setSales(true);
    // Team plans start by creating the team, then subscribe (the promo code goes along).
    if (p.id === "team" || p.id === "teamplus") return router.push(`/team/setup?plan=${p.id}`);
    if (promo?.percent === 100 && p.price > 0) {
      if (!account.user) return router.push(`/login?${new URLSearchParams({ next: "/pricing", mode: "signup" })}`);
      const r = await fetch("/api/billing/promo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: promo.code, plan: p.id }) });
      const body = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!r.ok) return setToast(body.error ?? "Couldn't use the promo code.");
      choosePlan(p.id);
      await refreshProfile();
      return setToast(`${p.name} is on, free with your promo code: ${fmtCredits(p.credits)} credits a month.`);
    }
    if (stripeBilling) {
      if (!account.user) return router.push(`/login?${new URLSearchParams({ next: "/pricing", mode: "signup" })}`);
      const r = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ plan: p.id, ...(promo ? { promo: promo.code } : {}) }),
      });
      const body = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
      if (body.url) window.location.href = body.url;
      else setToast(body.error ?? "Couldn't start checkout.");
      return;
    }
    choosePlan(p.id);
    // Record it on the account too, so paid-plan gold checks show.
    if (account.user) void fetch("/api/billing/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ plan: p.id }) });
    setToast(`${p.name} is active: ${fmtCredits(p.credits)} credits added. Demo mode, no payment taken.`);
  };

  const switchMode = (m: "personal" | "enterprise") => {
    setMode(m);
    const url = new URL(window.location.href);
    if (m === "enterprise") url.searchParams.set("for", "enterprise");
    else url.searchParams.delete("for");
    window.history.replaceState(null, "", url);
  };

  const cur = (id: PlanId) => wallet.plan === id;
  const ids: PlanId[] = mode === "personal" ? PERSONAL_PLANS : ["coach", teamTier, "club"];

  return (
    <div style={{ paddingBottom: 24 }}>
      <section className="pr-hero">
        <h1 className="fx">Plans and pricing</h1>
        <p className="fx" style={{ ["--d" as string]: "60ms" }}>
          A standard search uses {CREDITS_PER_SEARCH} credits; deeper searches for hard-to-find names cost more. Choose the monthly allowance and the tools you need.
        </p>
        <div className="fx" style={{ ["--d" as string]: "120ms" }}>
          <Slider
            label="Plan type"
            value={mode}
            onChange={switchMode}
            options={[
              ["personal", "Personal"],
              ["enterprise", "Enterprise"],
            ]}
          />
        </div>
      </section>

      <TrialDeal onToast={setToast} />

      <div key={mode} className="p-grid fx-stagger">
        {mode === "personal"
          ? PERSONAL_PLANS.map((id) => <PlanCard key={id} plan={PLANS[id]} current={cur(id)} onChoose={pick} off={promo?.percent} />)
          : [
              <PlanCard key="coach" plan={PLANS.coach} current={cur("coach")} onChoose={pick} off={promo?.percent} />,
              <PlanCard
                key="team"
                plan={PLANS[teamTier]}
                current={cur(teamTier)}
                onChoose={pick}
                off={promo?.percent}
                top={
                  <Slider
                    small
                    label="Team size"
                    value={teamTier}
                    onChange={setTeamTier}
                    options={[
                      ["team", "Team"],
                      ["teamplus", "TeamPlus"],
                    ]}
                  />
                }
              />,
              <PlanCard key="club" plan={PLANS.club} current={cur("club")} onChoose={pick} />,
            ]}
      </div>

      <PromoBox signedIn={!!account.user} applied={promo} onToast={setToast} />

      <div className="p-note">
        <Info aria-hidden />
        <span>
          {stripeBilling
            ? "Plans are billed monthly through Stripe and can be cancelled any time from your account. "
            : "Billing is not connected yet. Choosing a plan activates it immediately and no card is charged. "}
          Features marked{" "}
          <span className="p-soon" style={{ marginLeft: 0 }}>Soon</span> are in development. New accounts start with {FREE_CREDITS} free credits.
          {wallet.plan !== "free" && !stripeBilling && (
            <>
              {" "}
              <button
                type="button"
                className="link"
                onClick={() => {
                  choosePlan("free");
                  if (account.user && !stripeBilling) void fetch("/api/billing/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ plan: "free" }) });
                  setToast("Switched back to the Free plan.");
                }}
              >
                Switch back to Free
              </button>
            </>
          )}
        </span>
      </div>

      <section className="band" style={{ paddingTop: 72 }}>
        <div className="band-head">
          <h2>What each plan includes</h2>
        </div>
        <CompareTable ids={ids} />
      </section>

      <section className="band" id="dashboards" style={{ paddingTop: 72, scrollMarginTop: 80 }}>
        <div className="band-head">
          <h2>DashboardGo and DashboardPlus</h2>
        </div>
        <p className="band-lead">
          Both show every regatta and race. DashboardPlus adds a rating that weighs each result by the strength of the fleet, so a mid-fleet
          finish at Nationals can count for more than a Green fleet win.
        </p>
        <DashboardCompare />
      </section>

      <section className="band" style={{ paddingTop: 72 }}>
        <div className="band-head">
          <h2>Questions</h2>
        </div>
        <div className="p-faq">
          <div>
            <h4>What uses credits?</h4>
            <p>
              Searches. Each search level costs a set amount: Breeze {LEVELS.breeze.credits}, Gust {LEVELS.gust.credits}, Gale{" "}
              {LEVELS.gale.credits} and Storm {LEVELS.storm.credits} credits, and Fast (the lightning bolt) adds half again. Auto picks the
              level from the name you type: a sail number is cheap, a long or surname-first name costs more. Loading a sailor&rsquo;s
              dashboard uses {CREDITS_PER_SEARCH} the first time each month, unless you just found them by searching. Reopening a sailor that
              month is free.
            </p>
          </div>
          <div>
            <h4>Do unused credits roll over?</h4>
            <p>No. Your allowance resets on your renewal date each month.</p>
          </div>
          <div>
            <h4>Which dashboard do I get?</h4>
            <p>
              Free, Boater and Parent include DashboardGo. Platinum and every Enterprise plan include DashboardPlus.{" "}
              {hasFeature(wallet.plan, "dashboardPlus") ? "You have DashboardPlus." : "You have DashboardGo."}
            </p>
          </div>
          <div>
            <h4>Where do results come from?</h4>
            <p>
              Clubspot (including every USODA event) and Regatta Network for youth and club racing, and Techscore for high school and college
              sailing (C420, FJ, Z420). Sailwave and Manage2Sail are planned.
            </p>
          </div>
        </div>
      </section>

      {sales && <SalesModal onClose={() => setSales(false)} />}
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 aria-hidden />
          {toast}
        </div>
      )}
    </div>
  );
}
