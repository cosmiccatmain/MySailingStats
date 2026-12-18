"use client";

// The Feed: posts from sailors, parents, coaches and clubs, beside the latest
// results and what's coming up. Posts are read straight from Supabase (anyone
// can read visible posts) and written with the visitor's own session; the
// database stamps the author from their profile and rate-limits posting.
// The iOS app shows the same posts.

import { Ban, CalendarDays, EyeOff, Flag, MoreHorizontal, RotateCcw, Trash2, Trophy } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAccount, type AccountType } from "@/lib/account";
import { supabase } from "@/lib/supabase/client";
import { supabaseReady } from "@/lib/supabase/config";

type Post = {
  id: string;
  user_id: string;
  author_name: string;
  author_type: AccountType;
  body: string;
  regatta_id: string | null;
  hidden: boolean;
  created_at: string;
};
type FeedItem = {
  id: string;
  kind: "result" | "upcoming" | "news" | "post";
  date: string;
  title: string;
  regattaId?: string;
  club?: string;
  location?: string;
  result?: { winner: string; winnerClub?: string; boats?: number; fleet?: string };
};

const LIMIT = 500;
const TYPE_LABEL: Record<AccountType, string> = { sailor: "Sailor", parent: "Parent", coach: "Coach", club: "Club" };
const REASONS = [
  ["spam", "Spam"],
  ["abuse", "Harassment or bullying"],
  ["inappropriate", "Inappropriate"],
  ["other", "Something else"],
] as const;
const BLOCKED = "mss:feed-blocked";
const REPORTED = "mss:feed-reported";

const readSet = (key: string) => {
  try {
    return new Set<string>(JSON.parse(localStorage.getItem(key) ?? "[]"));
  } catch {
    return new Set<string>();
  }
};
const writeSet = (key: string, s: Set<string>) => localStorage.setItem(key, JSON.stringify([...s]));

function ago(iso: string) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: s > 300 * 86400 ? "numeric" : undefined });
}
// Regatta dates are midnight in the host's time zone, stored as UTC: read them as UTC days.
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

export function Feed() {
  const account = useAccount();
  const me = account.user?.id ?? null;
  const admin = !!account.profile?.is_admin;
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [side, setSide] = useState<FeedItem[] | null>(null);
  const [blocked, setBlocked] = useState<Set<string>>(new Set());
  const [reported, setReported] = useState<Set<string>>(new Set());
  const [err, setErr] = useState("");

  useEffect(() => {
    setBlocked(readSet(BLOCKED));
    setReported(readSet(REPORTED));
  }, []);

  const load = useCallback(async () => {
    const sb = supabase();
    if (!sb) return setPosts([]);
    // Admins also see hidden posts (row-level security lets them), so they can restore them.
    const { data, error } = await sb
      .from("posts")
      .select("id, user_id, author_name, author_type, body, regatta_id, hidden, created_at")
      .order("created_at", { ascending: false })
      .limit(60);
    if (error) setErr("Couldn't load posts. Try refreshing.");
    setPosts((data ?? []) as Post[]);
  }, []);

  // Reload once the session is known: signed-in authors also see their own hidden posts.
  useEffect(() => {
    if (account.ready) void load();
  }, [account.ready, me, load]);

  useEffect(() => {
    fetch("/api/feed")
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d: { items?: FeedItem[] }) => setSide(d.items ?? []))
      .catch(() => setSide([]));
  }, []);

  const visible = (posts ?? []).filter((p) => p.user_id === me || admin || (!blocked.has(p.user_id) && !reported.has(p.id)));
  const results = (side ?? []).filter((i) => i.kind === "result").slice(0, 5);
  const upcoming = (side ?? [])
    .filter((i) => i.kind === "upcoming" && Date.parse(i.date) > Date.now() - 864e5)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 5);

  const block = (userId: string) => {
    const next = new Set(blocked).add(userId);
    writeSet(BLOCKED, next);
    setBlocked(next);
  };
  const unblockAll = () => {
    localStorage.removeItem(BLOCKED);
    setBlocked(new Set());
  };
  const markReported = (id: string) => {
    const next = new Set(reported).add(id);
    writeSet(REPORTED, next);
    setReported(next);
  };

  return (
    <div className="feed">
      <header className="dash-head">
        <div>
          <h1>Feed</h1>
          <p className="muted">Updates from sailors, parents, coaches and clubs, with the latest Optimist results.</p>
        </div>
      </header>

      <div className="feed-grid">
        <main className="feed-main">
          {supabaseReady && <Composer onPosted={(p) => setPosts((list) => [p, ...(list ?? [])])} />}
          {err && <p className="auth-error">{err}</p>}
          {posts == null ? (
            <>
              <div className="skel" style={{ height: 120 }} />
              <div className="skel" style={{ height: 120 }} />
            </>
          ) : !visible.length ? (
            <p className="muted tm-empty">No posts yet. {account.user ? "Be the first to share an update." : "Sign in to share the first one."}</p>
          ) : (
            <ul className="feed-list">
              {visible.map((p) => (
                <PostCard
                  key={p.id}
                  post={p}
                  mine={p.user_id === me}
                  admin={admin}
                  signedIn={!!account.user}
                  onDeleted={() => setPosts((list) => (list ?? []).filter((x) => x.id !== p.id))}
                  onHiddenChange={(hidden) => setPosts((list) => (list ?? []).map((x) => (x.id === p.id ? { ...x, hidden } : x)))}
                  onReported={() => markReported(p.id)}
                  onBlock={() => block(p.user_id)}
                />
              ))}
            </ul>
          )}
          {blocked.size > 0 && (
            <p className="muted feed-note">
              Posts from {blocked.size === 1 ? "1 person" : `${blocked.size} people`} you blocked are hidden in this browser.{" "}
              <button type="button" className="linkish" onClick={unblockAll}>
                Unblock
              </button>
            </p>
          )}
        </main>

        <aside className="feed-side">
          <section className="card">
            <div className="card-head">
              <h3>
                <Trophy className="h-ico" aria-hidden />
                Latest results
              </h3>
            </div>
            {side == null ? (
              <div className="skel" style={{ height: 140 }} />
            ) : !results.length ? (
              <p className="muted">No recent results.</p>
            ) : (
              <ul className="feed-mini">
                {results.map((r) => (
                  <li key={r.id}>
                    <Link href={`/regatta/${r.regattaId}`}>
                      <b>{r.title}</b>
                      <span>
                        {r.result?.winner ? `1st ${r.result.winner}` : r.club}
                        {r.result?.boats ? ` · ${r.result.boats} boats` : ""}
                      </span>
                      <small className="muted">{day(r.date)}</small>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="card">
            <div className="card-head">
              <h3>
                <CalendarDays className="h-ico" aria-hidden />
                Coming up
              </h3>
            </div>
            {side == null ? (
              <div className="skel" style={{ height: 140 }} />
            ) : !upcoming.length ? (
              <p className="muted">Nothing scheduled.</p>
            ) : (
              <ul className="feed-mini">
                {upcoming.map((u) => (
                  <li key={u.id}>
                    <Link href={`/regatta/${u.regattaId}`}>
                      <b>{u.title}</b>
                      <span>{[u.club, u.location].filter(Boolean).join(" · ")}</span>
                      <small className="muted">{day(u.date)}</small>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

function Composer({ onPosted }: { onPosted: (p: Post) => void }) {
  const account = useAccount();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (!account.ready) return <div className="skel" style={{ height: 120 }} />;
  if (!account.user)
    return (
      <div className="card feed-compose feed-signin">
        <p>Share a result, a regatta recap or a shout-out.</p>
        <div className="row">
          <Link href="/login?next=/feed" className="btn btn-primary btn-sm">
            Sign in to post
          </Link>
          <Link href="/login?mode=signup&next=/feed" className="btn btn-secondary btn-sm">
            Create account
          </Link>
        </div>
      </div>
    );

  const name = account.profile?.display_name?.trim() || "You";
  const left = LIMIT - text.length;
  const post = async () => {
    const body = text.trim();
    if (!body || body.length > LIMIT) return;
    const sb = supabase();
    if (!sb) return;
    setBusy(true);
    setErr("");
    const { data, error } = await sb
      .from("posts")
      .insert({ body })
      .select("id, user_id, author_name, author_type, body, regatta_id, hidden, created_at")
      .single();
    setBusy(false);
    if (error) return setErr(error.message.includes("posting a lot") ? error.message : "Couldn't post that. Try again.");
    setText("");
    onPosted(data as Post);
  };

  return (
    <div className="card feed-compose">
      <div className="feed-author">
        <span className="feed-avatar" aria-hidden>
          {initials(name)}
        </span>
        <b>{name}</b>
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Share a result, a regatta recap or a shout-out…"
        rows={3}
        maxLength={LIMIT + 50}
        aria-label="New post"
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void post();
        }}
      />
      {err && <p className="auth-error">{err}</p>}
      <div className="feed-compose-foot">
        <small className="muted">Posts are public. Keep it kind: no bullying, spam, or personal details about other people.</small>
        <span className={`feed-count${left < 0 ? " over" : ""}`}>{left}</span>
        <button type="button" className="btn btn-primary btn-sm" disabled={busy || !text.trim() || left < 0} onClick={post}>
          {busy ? "Posting…" : "Post"}
        </button>
      </div>
    </div>
  );
}

function PostCard(props: {
  post: Post;
  mine: boolean;
  admin: boolean;
  signedIn: boolean;
  onDeleted: () => void;
  onHiddenChange: (hidden: boolean) => void;
  onReported: () => void;
  onBlock: () => void;
}) {
  const { post: p, mine, admin, signedIn } = props;
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [note, setNote] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setMenu(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);

  const remove = async () => {
    setMenu(false);
    if (!confirm("Delete this post? It's removed for everyone.")) return;
    const { error } = (await supabase()?.from("posts").delete().eq("id", p.id)) ?? {};
    if (error) return setNote("Couldn't delete it. Try again.");
    props.onDeleted();
  };
  const setHidden = async (hidden: boolean) => {
    setMenu(false);
    const { error } = (await supabase()?.from("posts").update({ hidden }).eq("id", p.id)) ?? {};
    if (error) return setNote("Couldn't change it. Try again.");
    props.onHiddenChange(hidden);
  };
  const report = async (reason: string) => {
    setReporting(false);
    const { error } = (await supabase()?.from("post_reports").insert({ post_id: p.id, reason })) ?? {};
    // 23505: already reported by this account.
    if (error && error.code !== "23505") return setNote("Couldn't send the report. Try again.");
    props.onReported();
  };
  const block = () => {
    setMenu(false);
    if (confirm(`Block ${p.author_name}? You won't see their posts in this browser.`)) props.onBlock();
  };

  const canMenu = mine || admin || signedIn;
  return (
    <li className={`card feed-post${p.hidden ? " is-hidden" : ""}`}>
      <div className="feed-post-head">
        <span className="feed-avatar" aria-hidden>
          {initials(p.author_name)}
        </span>
        <div className="feed-post-who">
          <b>{p.author_name}</b>
          <span className="badge">{TYPE_LABEL[p.author_type] ?? "Sailor"}</span>
          <small className="muted" title={new Date(p.created_at).toLocaleString()}>
            {ago(p.created_at)}
          </small>
          {p.hidden && <span className="badge feed-hidden-badge">Hidden</span>}
        </div>
        {canMenu && (
          <div className="feed-menu" ref={ref}>
            <button type="button" className="icon-btn" aria-label="Post options" aria-expanded={menu} onClick={() => setMenu(!menu)}>
              <MoreHorizontal aria-hidden />
            </button>
            {menu && (
              <div className="feed-menu-panel" role="menu">
                {mine && (
                  <button type="button" role="menuitem" className="danger" onClick={remove}>
                    <Trash2 aria-hidden /> Delete post
                  </button>
                )}
                {admin && !mine && (
                  <button type="button" role="menuitem" onClick={() => setHidden(!p.hidden)}>
                    {p.hidden ? <RotateCcw aria-hidden /> : <EyeOff aria-hidden />} {p.hidden ? "Restore post" : "Hide post"}
                  </button>
                )}
                {admin && !mine && (
                  <button type="button" role="menuitem" className="danger" onClick={remove}>
                    <Trash2 aria-hidden /> Delete post
                  </button>
                )}
                {!mine && signedIn && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenu(false);
                      setReporting(true);
                    }}
                  >
                    <Flag aria-hidden /> Report post
                  </button>
                )}
                {!mine && signedIn && (
                  <button type="button" role="menuitem" onClick={block}>
                    <Ban aria-hidden /> Block {p.author_name}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      <p className="feed-post-body">{p.body}</p>
      {p.regatta_id && (
        <Link href={`/regatta/${p.regatta_id}`} className="feed-post-link">
          View regatta →
        </Link>
      )}
      {reporting && (
        <div className="feed-report" role="group" aria-label="Report this post">
          <span>Why are you reporting this?</span>
          <div className="row">
            {REASONS.map(([value, label]) => (
              <button key={value} type="button" className="btn btn-secondary btn-sm" onClick={() => report(value)}>
                {label}
              </button>
            ))}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReporting(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {note && <p className="auth-error">{note}</p>}
    </li>
  );
}
