import type { Metadata } from "next";
import { Suspense } from "react";
import { SearchResults } from "@/components/site/SearchResults";
import { SitePage } from "@/components/site/SiteHeader";

// Search result pages are thin and endless; the regatta and club pages are what should rank.
export const metadata: Metadata = { title: "Search", robots: { index: false, follow: true } };

export default function SearchPage() {
  return (
    <SitePage>
      <Suspense>
        <SearchResults />
      </Suspense>
    </SitePage>
  );
}
