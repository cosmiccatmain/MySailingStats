import { currentUser, supabaseAdmin } from "@/lib/supabase/server";

const TRIAL_DAYS = 3;

// POST /api/billing/trial               → start Platinum free for 3 days (once per account, from the Free plan)
// POST /api/billing/trial {end: true}   → put an account whose trial has run out back on Free
export async function POST(req: Request) {
  const { user } = await currentUser();
  if (!user) return Response.json({ error: "Create a free account or sign in to start your trial." }, { status: 401 });
  const svc = supabaseAdmin();
  if (!svc) return Response.json({ error: "Accounts aren't connected yet." }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { end?: boolean };

  if (body.end) {
    await svc
      .from("profiles")
      .update({ plan: "free", plan_renews_at: null, trial_ends_at: null })
      .eq("id", user.id)
      .eq("plan", "platinum")
      .lt("trial_ends_at", new Date().toISOString());
    return new Response(null, { status: 204 });
  }

  const now = new Date();
  const ends = new Date(now.getTime() + TRIAL_DAYS * 864e5);
  // One trial per account, and only from the Free plan.
  const { data, error } = await svc
    .from("profiles")
    .update({ plan: "platinum", plan_renews_at: ends.toISOString(), trial_used_at: now.toISOString(), trial_ends_at: ends.toISOString() })
    .eq("id", user.id)
    .eq("plan", "free")
    .is("trial_used_at", null)
    .select("id");
  if (error) return Response.json({ error: "The trial isn't ready yet. Try again in a minute." }, { status: 503 });
  if (!data?.length) {
    const { data: me } = await svc.from("profiles").select("plan, trial_used_at").eq("id", user.id).maybeSingle();
    return Response.json(
      { error: me?.trial_used_at ? "You've already used your free Platinum trial." : "The trial is for accounts on the Free plan." },
      { status: 409 },
    );
  }
  await svc.from("notifications").insert({
    user_id: user.id,
    kind: "billing",
    title: "Platinum is yours free for 3 days",
    body: `Fleet-strength ratings, Rival Radar, Multi Compare and 10,000 credits until ${ends.toLocaleDateString("en-US", { month: "long", day: "numeric" })}. No card needed.`,
    link: "/dashboard",
  });
  return Response.json({ ok: true, endsAt: ends.toISOString() });
}
