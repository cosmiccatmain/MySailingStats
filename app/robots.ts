import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/brand";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // Accounts, billing and the data endpoints aren't pages to show in search.
        // Sailor dashboards and search results stay crawlable so search engines can
        // read their noindex tag; many Optimist sailors are children.
        disallow: ["/api/", "/account", "/admin", "/auth/", "/claim", "/inbox", "/login", "/team"],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
