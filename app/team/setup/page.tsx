import type { Metadata } from "next";
import { Suspense } from "react";
import { TeamSetup } from "@/components/team/TeamSetup";
import { SitePage } from "@/components/site/SiteHeader";

export const metadata: Metadata = { title: "Set up your team", robots: { index: false } };

export default function Page() {
  return (
    <SitePage>
      <Suspense>
        <TeamSetup />
      </Suspense>
    </SitePage>
  );
}
