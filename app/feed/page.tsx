import type { Metadata } from "next";
import { Suspense } from "react";
import { Feed } from "@/components/site/Feed";
import { SitePage } from "@/components/site/SiteHeader";

export const metadata: Metadata = {
  title: "Feed",
  description: "Updates from Optimist sailors, parents, coaches and clubs, with the latest results and upcoming regattas.",
};

export default function Page() {
  return (
    <SitePage>
      <Suspense>
        <Feed />
      </Suspense>
    </SitePage>
  );
}
