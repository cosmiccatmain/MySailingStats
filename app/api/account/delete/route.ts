import { currentUser, supabaseAdmin } from "@/lib/supabase/server";

// POST /api/account/delete: permanently delete the signed-in account, its
// profile and its claims.
export async function POST() {
  const { sb, user } = await currentUser();
  if (!sb || !user) return Response.json({ error: "Sign in" }, { status: 401 });
  const admin = supabaseAdmin();
  if (!admin) return Response.json({ error: "Account deletion isn't available yet. Email us and we'll delete it." }, { status: 501 });
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  await sb.auth.signOut();
  return new Response(null, { status: 204 });
}
