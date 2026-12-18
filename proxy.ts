import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Keeps the Supabase sign-in cookie fresh on pages that read the account on the server.
export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let response = NextResponse.next({ request });
  if (!url || !key) return response;
  const sb = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
  });
  // Validates and, if needed, refreshes the session.
  await sb.auth.getUser();
  return response;
}

export const config = {
  matcher: ["/account/:path*", "/claim/:path*", "/admin/:path*", "/team/:path*", "/inbox", "/api/account/:path*", "/api/admin/:path*", "/api/team/org", "/api/team/invite", "/api/billing/checkout", "/api/billing/portal", "/api/billing/demo"],
};
