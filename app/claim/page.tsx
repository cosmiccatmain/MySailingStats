import type { Metadata } from "next";
import { Suspense } from "react";
import { ClaimForm } from "@/components/auth/ClaimForm";
import { SitePage } from "@/components/site/SiteHeader";

export const metadata: Metadata = { title: "Verify a profile", robots: { index: false } };

export default function Page() {
  return (
    <SitePage>
      <Suspense>
        <ClaimForm />
      </Suspense>
    </SitePage>
  );
}
