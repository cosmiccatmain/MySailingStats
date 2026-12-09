import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
