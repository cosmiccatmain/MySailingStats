"use client";

// The signed-in account in the browser: who is signed in, their profile, and
// keeping the plan, saved sailor and search level in sync with it.

import type { User } from "@supabase/supabase-js";
import { useSyncExternalStore } from "react";
import { SYNCED_KEYS, mergeAppState, type AppState, type SyncedKey } from "./account-state";
import { supabase } from "./supabase/client";
import { supabaseReady } from "./supabase/config";
import { stripeBilling } from "./billing-mode";
import { planId, type PlanId } from "./plans";
import { choosePlan, reloadWallet } from "./wallet";

export type AccountType = "sailor" | "parent" | "coach" | "club";
export type Profile = {
  id: string;
  email: string | null;
  display_name: string | null;
  account_type: AccountType;
  home_club: string | null;
  is_admin: boolean;
  plan: PlanId;
  trial_used_at: string | null;
  trial_ends_at: string | null;
};
export type AccountState = { ready: boolean; user: User | null; profile: Profile | null };

const EVENT = "mss:account";
let state: AccountState = { ready: !supabaseReady, user: null, profile: null };
let started = false;

function set(patch: Partial<AccountState>) {
  state = { ...state, ...patch };
  window.dispatchEvent(new Event(EVENT));
}

// ---------- syncing browser state to the account ----------

const readLocal = (): AppState => {
  const out: AppState = {};
  for (const [k, key] of Object.entries(SYNCED_KEYS) as [SyncedKey, string][]) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) out[k] = JSON.parse(raw);
    } catch {
      /* unreadable: skip */
    }
  }
  return out;
};

function writeLocal(s: AppState) {
  for (const [k, key] of Object.entries(SYNCED_KEYS) as [SyncedKey, string][]) {
    if (s[k] === undefined) continue;
    try {
      localStorage.setItem(key, JSON.stringify(s[k]));
    } catch {
      /* storage blocked */
    }
  }
  reloadWallet();
  window.dispatchEvent(new Event("mss:search-sync"));
  window.dispatchEvent(new Event("mss:profile"));
}

let pushTimer: ReturnType<typeof setTimeout> | null = null;
let syncing = false;
function schedulePush() {
  if (syncing || !state.user) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(async () => {
    const sb = supabase();
    if (!sb || !state.user) return;
    await sb
      .from("profiles")
      .update({ app_state: { ...readLocal(), savedAt: new Date().toISOString() } })
      .eq("id", state.user.id);
  }, 1500);
}

/** The sail number and team given at sign-up become a verification request. */
async function submitPendingClaim(user: User) {
  const pending = user.user_metadata?.pending_claim as { name?: string; relationship?: string; sail?: string; club?: string } | null | undefined;
  if (!pending?.name) return;
  const r = await fetch("/api/account/claims", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: pending.name, relationship: pending.relationship, sail: pending.sail, club: pending.club }),
  });
  // Submitted, or already there: either way it's done.
  if (r.ok || r.status === 409 || r.status === 400) await supabase()?.auth.updateUser({ data: { pending_claim: null } });
}

async function pullAndMerge(user: User) {
  const sb = supabase();
  if (!sb) return;
  syncing = true;
  void submitPendingClaim(user).catch(() => {});
  try {
    const { data } = await sb.from("profiles").select("id, email, display_name, account_type, home_club, is_admin, plan, trial_used_at, trial_ends_at, app_state").eq("id", user.id).maybeSingle();
    if (data) {
      const { app_state, ...raw } = data as Profile & { app_state: AppState };
      const profile = { ...raw, plan: planId(raw.plan) };
      // A Platinum trial that has run out: back to Free (the server checks the date too).
      if (profile.trial_ends_at && Date.parse(profile.trial_ends_at) <= Date.now() && profile.plan === "platinum") {
        await fetch("/api/billing/trial", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ end: true }) }).catch(() => {});
        profile.plan = "free";
        profile.trial_ends_at = null;
        choosePlan("free");
      }
      set({ profile });
      const merged = mergeAppState(readLocal(), app_state);
      // An approved "this is me" claim becomes the saved sailor on a new browser.
      if (!merged.profile) {
        const { data: mine } = await sb.from("sailor_claims").select("sailor_name").eq("user_id", user.id).eq("status", "approved").eq("relationship", "self").limit(1);
        if (mine?.[0]) merged.profile = { name: mine[0].sailor_name };
      }
      writeLocal(merged);
      // With real billing the account's plan is the truth; a paying team covers its members.
      const local = (merged.wallet as { plan?: PlanId } | undefined)?.plan ?? "free";
      if (stripeBilling && profile.plan && profile.plan !== local) choosePlan(profile.plan);
      else if (local === "free") {
        const { data: teams } = await sb.from("org_members").select("orgs(plan, subscription_status)").eq("user_id", user.id).eq("status", "active");
        const live = ((teams ?? []) as unknown as { orgs: { plan: PlanId; subscription_status: string } | null }[]).find((t) => t.orgs && ["active", "past_due"].includes(t.orgs.subscription_status));
        if (live?.orgs) choosePlan(live.orgs.plan);
      }
      await sb.from("profiles").update({ app_state: { ...readLocal(), savedAt: new Date().toISOString() } }).eq("id", user.id);
    }
  } finally {
    syncing = false;
  }
}

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  const sb = supabase();
  if (!sb) {
    set({ ready: true });
    return;
  }
  let lastUser: string | null = null;
  sb.auth.onAuthStateChange((_event, session) => {
    const user = session?.user ?? null;
    set({ ready: true, user, profile: user && state.profile?.id === user.id ? state.profile : null });
    if (user && user.id !== lastUser) {
      lastUser = user.id;
      // Outside the auth callback: Supabase warns against awaiting its own calls inside it.
      setTimeout(() => void pullAndMerge(user), 0);
    }
    if (!user) lastUser = null;
  });
  for (const ev of ["mss:wallet", "mss:profile", "mss:search"]) window.addEventListener(ev, schedulePush);
}

export function useAccount(): AccountState {
  return useSyncExternalStore(
    (cb) => {
      start();
      window.addEventListener(EVENT, cb);
      return () => window.removeEventListener(EVENT, cb);
    },
    () => state,
    () => ({ ready: false, user: null, profile: null }),
  );
}

export async function refreshProfile() {
  const sb = supabase();
  if (!sb || !state.user) return;
  const { data } = await sb.from("profiles").select("id, email, display_name, account_type, home_club, is_admin, plan, trial_used_at, trial_ends_at").eq("id", state.user.id).maybeSingle();
  if (data) set({ profile: { ...(data as Profile), plan: planId((data as Profile).plan) } });
}

export async function signOut() {
  const sb = supabase();
  if (pushTimer) clearTimeout(pushTimer);
  await sb?.auth.signOut();
  set({ user: null, profile: null });
}

export const displayName = (a: AccountState) => a.profile?.display_name || a.user?.email?.split("@")[0] || "Account";
export const initials = (s: string) =>
  s
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

/** Only same-site paths are allowed as a post-sign-in destination. */
export const safeNext = (next: string | null | undefined, fallback = "/account") =>
  next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : fallback;
