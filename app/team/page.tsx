import type { Metadata } from "next";
import { Suspense } from "react";
import { TeamDashboard } from "@/components/team/TeamDashboard";
import { SitePage } from "@/components/site/SiteHeader";

export const metadata: Metadata = { title: "Team", robots: { index: false } };

export default function Page() {
  return (
    <SitePage>
      <Suspense>
        <TeamDashboard />
      </Suspense>
    </SitePage>
  );
}
