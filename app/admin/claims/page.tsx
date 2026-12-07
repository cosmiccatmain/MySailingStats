import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminClaims } from "@/components/auth/AdminClaims";
import { SitePage } from "@/components/site/SiteHeader";

export const metadata: Metadata = { title: "Review requests", robots: { index: false } };

export default function Page() {
  return (
    <SitePage>
      <Suspense>
        <AdminClaims />
      </Suspense>
    </SitePage>
  );
}
