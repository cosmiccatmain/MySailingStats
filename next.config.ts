import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Real billing switches on by itself once a Stripe key is added (NEXT_PUBLIC_BILLING can still force it).
  env: { NEXT_PUBLIC_BILLING: process.env.NEXT_PUBLIC_BILLING || (process.env.STRIPE_SECRET_KEY ? "stripe" : "demo") },
  async redirects() {
    // Links shared before the dashboard moved: /?name=First+Last
    return [
      {
        source: "/",
        has: [{ type: "query", key: "name", value: "(?<name>.+)" }],
        destination: "/dashboard?name=:name",
        permanent: false,
      },
      { source: "/admin", destination: "/admin/claims", permanent: false },
      // The Recruiter plan was retired; old links land on team plans.
      { source: "/recruit/:path*", destination: "/pricing?for=enterprise", permanent: false },
      { source: "/recruit", destination: "/pricing?for=enterprise", permanent: false },
    ];
  },
};

export default nextConfig;
