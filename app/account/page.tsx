import type { Metadata } from "next";
import { Suspense } from "react";
import { Account } from "@/components/auth/Account";
import { SitePage } from "@/components/site/SiteHeader";

export const metadata: Metadata = { title: "Your account", robots: { index: false } };

export default function Page() {
  return (
    <SitePage>
      <Suspense>
        <Account />
      </Suspense>
    </SitePage>
  );
}
