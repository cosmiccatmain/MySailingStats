import type { Metadata } from "next";
import { Suspense } from "react";
import { Inbox } from "@/components/auth/Inbox";
import { SitePage } from "@/components/site/SiteHeader";

export const metadata: Metadata = { title: "Inbox", robots: { index: false } };

export default function Page() {
  return (
    <SitePage>
      <Suspense>
        <Inbox />
      </Suspense>
    </SitePage>
  );
}
