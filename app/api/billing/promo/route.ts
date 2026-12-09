import { PLANS, type PlanId } from "@/lib/plans";
import { checkPromo } from "@/lib/promo-server";
import { currentUser, supabaseAdmin } from "@/lib/supabase/server";

// POST /api/billing/promo {code}         → is the code valid, and how much off? {ok, percent}
// POST /api/billing/promo {code, plan}   → for a free (100%) code: switch that plan on, no payment
//                                          (personal and coach plans; team plans take the code in team
//                                          setup). Percent-off codes are used at checkout instead.
export async function POST(req: Request) {
  const { user } = await currentUser();
  if (!user) return Response.json({ error: "Sign in to use a promo code." }, { status: 401 });
  const svc = supabaseAdmin();
  if (!svc) return Response.json({ error: "Accounts aren't connected yet." }, { status: 503 });
  const body = (await req.json().catch(() => null)) as { code?: unknown; plan?: unknown } | null;
  const check = await checkPromo(svc, user.id, req, body?.code);
  if ("error" in check) return Response.json({ error: check.error }, { status: check.status });
  if (body?.plan == null) return Response.json({ ok: true, percent: check.percent });
  if (check.percent < 100) return Response.json({ error: `This code takes ${check.percent}% off at checkout.`, percent: check.percent }, { status: 409 });

  const plan = body.plan as PlanId;
  if (typeof plan !== "string" || !(plan in PLANS) || ["free", "club", "team", "teamplus"].includes(plan)) {
    return Response.json({ error: "That plan can't be switched on with a code here." }, { status: 400 });
  }
  const { error } = await svc.from("profiles").update({ plan, plan_renews_at: null, promo_code: check.code }).eq("id", user.id);
  if (error) return Response.json({ error: "Couldn't switch the plan on. Try again." }, { status: 500 });
  return Response.json({ ok: true, plan });
}
