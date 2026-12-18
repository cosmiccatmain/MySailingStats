"use client";

import { BadgeCheck, MailCheck } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { safeNext, useAccount, type AccountType } from "@/lib/account";
import { cleanClaim } from "@/lib/claims";
import { supabase } from "@/lib/supabase/client";
import { googleSignIn, supabaseReady } from "@/lib/supabase/config";

type Mode = "signin" | "signup" | "reset";

const TYPES: [AccountType, string][] = [
  ["sailor", "Sailor"],
  ["parent", "Parent"],
  ["coach", "Coach"],
];

export function LoginForm() {
  const params = useSearchParams();
  const router = useRouter();
  const next = safeNext(params.get("next"));
  const account = useAccount();
  const [mode, setMode] = useState<Mode>(params.get("mode") === "signup" ? "signup" : "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("sailor");
  // Verification details, asked for at sign-up.
  const [sailor, setSailor] = useState("");
  const [sail, setSail] = useState("");
  const [team, setTeam] = useState("");
  const [later, setLater] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(params.get("error") ?? "");
  const [sent, setSent] = useState<"" | "confirm" | "link" | "reset">("");

  // Already signed in: go on.
  useEffect(() => {
    if (account.user) router.replace(next);
  }, [account.user, next, router]);

  if (!supabaseReady)
    return (
      <section className="auth fx">
        <h1>Accounts are almost here</h1>
        <p className="muted">
          Sign-in, saved profiles and profile claiming switch on as soon as the account service is connected. Everything else works without an
          account.
        </p>
        <Link className="btn btn-primary btn-lg" href="/">
          Back to search
        </Link>
      </section>
    );

  const callback = (to: string) => `${window.location.origin}/auth/callback?${new URLSearchParams({ next: to })}`;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const sb = supabase();
    if (!sb) return;
    setBusy(true);
    setError("");
    try {
      if (mode === "signin") {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.replace(next);
      } else if (mode === "signup") {
        // Sailors and parents verify their sailor with a sail number and team.
        let pending: Record<string, string> | null = null;
        if (type !== "coach" && !later) {
          const c = cleanClaim({ name: (type === "sailor" ? sailor || name : sailor).trim(), relationship: type === "parent" ? "parent" : "self", sail, club: team });
          if ("error" in c) throw new Error(c.error);
          pending = { name: c.sailor_name, relationship: c.relationship, sail: c.sail_number ?? "", club: c.home_club ?? "" };
        }
        const { data, error } = await sb.auth.signUp({
          email,
          password,
          options: {
            data: { display_name: name.trim(), account_type: type, home_club: team.trim(), pending_claim: pending },
            emailRedirectTo: callback(next),
          },
        });
        if (error) throw error;
        if (data.session) router.replace(next);
        else setSent("confirm");
      } else {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: callback("/account?password=1") });
        if (error) throw error;
        setSent("reset");
      }
    } catch (err) {
      setError(friendly((err as Error).message));
    } finally {
      setBusy(false);
    }
  };

  const magicLink = async () => {
    const sb = supabase();
    if (!sb) return;
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError("Enter your email first.");
    setBusy(true);
    setError("");
    const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: callback(next) } });
    setBusy(false);
    if (error) setError(friendly(error.message));
    else setSent("link");
  };

  const google = async () => {
    const sb = supabase();
    if (!sb) return;
    const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: callback(next) } });
    if (error) setError(friendly(error.message));
  };

  if (sent)
    return (
      <section className="auth fx">
        <span className="auth-ico" aria-hidden>
          <MailCheck />
        </span>
        <h1>Check your email</h1>
        <p className="muted">
          {sent === "confirm"
            ? `We sent a confirmation link to ${email}. Open it to finish creating your account.`
            : sent === "link"
              ? `We sent a sign-in link to ${email}. It works once and expires in an hour.`
              : `If ${email} has an account, we sent a link to choose a new password.`}
        </p>
        <button type="button" className="btn btn-ghost" onClick={() => setSent("")}>
          Use a different email
        </button>
      </section>
    );

  return (
    <section className="auth fx">
      <h1>{mode === "signup" ? "Create your account" : mode === "reset" ? "Reset your password" : "Sign in"}</h1>
      <p className="muted">
        {mode === "signup"
          ? "Save your plan and sailors across devices, and claim your sailing profile."
          : mode === "reset"
            ? "We'll email you a link to choose a new password."
            : "Your plan, saved sailor and search settings follow you to any device."}
      </p>

      {mode !== "reset" && (
        <div className="seg auth-mode" role="radiogroup" aria-label="Sign in or create account">
          {(
            [
              ["signin", "Sign in"],
              ["signup", "Create account"],
            ] as const
          ).map(([m, l]) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => (setMode(m), setError(""))}>
              {l}
            </button>
          ))}
        </div>
      )}

      <form className="auth-form" onSubmit={submit}>
        {mode === "signup" && (
          <>
            <label>
              Your name
              <input required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} />
            </label>
            <div className="auth-field">
              <span className="lbl">I&rsquo;m a</span>
              <div className="seg" role="radiogroup" aria-label="Account type">
                {TYPES.map(([v, l]) => (
                  <button key={v} type="button" role="radio" aria-checked={type === v} onClick={() => setType(v)}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
            {type !== "coach" ? (
              <fieldset className="auth-verify">
                <legend>
                  Verify {type === "parent" ? "your sailor" : "your profile"} <BadgeCheck className="legend-check" aria-hidden />
                </legend>
                <p className="small muted">
                  Verified sailors get a blue check across sailingstats.com. We match the sail number and team against race results.
                </p>
                {!later && (
                  <>
                    <label>
                      {type === "parent" ? "Your sailor's name" : "Name as it appears in results"}
                      <input
                        value={type === "sailor" ? sailor || name : sailor}
                        onChange={(e) => setSailor(e.target.value)}
                        placeholder="First Last"
                        maxLength={80}
                        required
                      />
                    </label>
                    <div className="auth-two">
                      <label>
                        Sail number
                        <input value={sail} onChange={(e) => setSail(e.target.value)} placeholder="22179" maxLength={20} required inputMode="numeric" />
                      </label>
                      <label>
                        Team or club
                        <input value={team} onChange={(e) => setTeam(e.target.value)} placeholder="Annapolis Yacht Club" maxLength={120} required />
                      </label>
                    </div>
                  </>
                )}
                <label className="auth-check">
                  <input type="checkbox" checked={later} onChange={(e) => setLater(e.target.checked)} />
                  {type === "parent" ? "I'll add my sailor later" : "I don't race yet, verify later"}
                </label>
              </fieldset>
            ) : (
              <label>
                Team or club you coach
                <input value={team} onChange={(e) => setTeam(e.target.value)} placeholder="Annapolis Yacht Club" maxLength={120} />
              </label>
            )}
          </>
        )}
        <label>
          Email
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </label>
        {mode !== "reset" && (
          <label>
            Password
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
            />
            {mode === "signup" && <small className="muted">At least 8 characters.</small>}
          </label>
        )}
        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
          {busy ? "One moment…" : mode === "signup" ? "Create account" : mode === "reset" ? "Email me a reset link" : "Sign in"}
        </button>
      </form>

      {mode === "signin" && (
        <div className="auth-alt">
          <button type="button" className="link" onClick={magicLink} disabled={busy}>
            Email me a sign-in link instead
          </button>
          <button type="button" className="link" onClick={() => (setMode("reset"), setError(""))}>
            Forgot password?
          </button>
        </div>
      )}
      {mode === "reset" && (
        <button type="button" className="link" onClick={() => setMode("signin")}>
          Back to sign in
        </button>
      )}
      {googleSignIn && mode !== "reset" && (
        <>
          <div className="auth-or">or</div>
          <button type="button" className="btn btn-secondary btn-lg btn-block" onClick={google}>
            Continue with Google
          </button>
        </>
      )}
      <p className="small muted auth-fine">
        By creating an account you agree to keep sign-in details private. Parents can create accounts for sailors under 13.
      </p>
    </section>
  );
}

function friendly(msg: string) {
  if (/invalid login credentials/i.test(msg)) return "That email and password don't match an account.";
  if (/email not confirmed/i.test(msg)) return "Confirm your email first: open the link we sent you.";
  if (/already registered|already been registered/i.test(msg)) return "There's already an account with that email. Sign in instead.";
  if (/rate limit|too many/i.test(msg)) return "Too many tries. Wait a minute and try again.";
  return msg;
}
