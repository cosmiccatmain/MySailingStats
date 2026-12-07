"use client";

import { Bell, Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useAccount } from "@/lib/account";
import { supabase } from "@/lib/supabase/client";
import { supabaseReady } from "@/lib/supabase/config";

type Note = { id: string; kind: string; title: string; body: string | null; link: string | null; data: Record<string, string>; read_at: string | null; created_at: string };

// Unread count, shared by the header bell and the inbox page.
let unread = 0;
const UNREAD = "mss:unread";
const setUnread = (n: number) => {
  unread = n;
  window.dispatchEvent(new Event(UNREAD));
};
export async function refreshUnread() {
  const sb = supabase();
  if (!sb) return;
  const { count } = await sb.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
  setUnread(count ?? 0);
}

/** Bell with the number of unread messages, for signed-in visitors. */
export function InboxBell() {
  const account = useAccount();
  const n = useSyncExternalStore(
    (cb) => {
      window.addEventListener(UNREAD, cb);
      return () => window.removeEventListener(UNREAD, cb);
    },
    () => unread,
    () => 0,
  );
  useEffect(() => {
    if (!account.user) return;
    void refreshUnread();
    const t = setInterval(() => void refreshUnread(), 60_000);
    const onFocus = () => void refreshUnread();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [account.user]);
  if (!account.user) return null;
  return (
    <Link href="/inbox" className="icon-btn inbox-bell" aria-label={n ? `Inbox, ${n} unread` : "Inbox"}>
      <Bell aria-hidden />
      {n > 0 && <span className="dot">{n > 9 ? "9+" : n}</span>}
    </Link>
  );
}

export function Inbox() {
  const account = useAccount();
  const router = useRouter();
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    const sb = supabase();
    if (!sb) return;
    const { data } = await sb.from("notifications").select("*").order("created_at", { ascending: false }).limit(100);
    setNotes((data ?? []) as Note[]);
  }, []);
  useEffect(() => {
    if (account.ready && !account.user && supabaseReady) router.replace("/login?next=/inbox");
    if (account.user) void load();
  }, [account.ready, account.user, load, router]);

  const markAll = async () => {
    await supabase()?.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
    await load();
    void refreshUnread();
  };
  const open = async (n: Note) => {
    if (!n.read_at) await supabase()?.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", n.id);
    void refreshUnread();
    if (n.link) router.push(n.link);
  };
  const respond = async (n: Note, accept: boolean) => {
    const sb = supabase();
    if (!sb) return;
    const { error } = await sb.rpc("respond_invite", { member_id: n.data.member_id, accept });
    if (error) return setErr(error.message);
    await sb.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", n.id);
    await load();
    void refreshUnread();
    if (accept) router.push("/team");
  };

  if (!supabaseReady)
    return (
      <section className="auth">
        <h1>Inbox</h1>
        <p className="muted">Your inbox switches on with accounts.</p>
      </section>
    );
  return (
    <div className="acct">
      <header className="dash-head">
        <div>
          <h1>Inbox</h1>
          <p className="muted">Team invitations, verification requests and updates.</p>
        </div>
        {notes?.some((n) => !n.read_at) && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={markAll}>
            <Check aria-hidden /> Mark all read
          </button>
        )}
      </header>
      {err && <p className="auth-error">{err}</p>}
      {notes == null ? (
        <div className="skel" style={{ height: 160 }} />
      ) : !notes.length ? (
        <p className="muted rc-empty">Nothing here yet.</p>
      ) : (
        <ul className="inbox">
          {notes.map((n) => (
            <li key={n.id} className={n.read_at ? "" : "unread"}>
              <button type="button" className="inbox-main" onClick={() => open(n)}>
                <b>{n.title}</b>
                {n.body && <span>{n.body}</span>}
                <small className="muted">{new Date(n.created_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</small>
              </button>
              {n.kind === "org_invite" && !n.read_at && (
                <div className="row">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => respond(n, true)}>
                    Join team
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => respond(n, false)}>
                    Decline
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
