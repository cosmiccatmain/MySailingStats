import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/LoginForm";
import { SitePage } from "@/components/site/SiteHeader";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default function Page() {
  return (
    <SitePage>
      <Suspense>
        <LoginForm />
      </Suspense>
    </SitePage>
  );
}
