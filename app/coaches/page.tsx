import type { Metadata } from "next";
import { CoachLanding } from "@/components/coaches/CoachLanding";
import { SitePage } from "@/components/site/SiteHeader";

export const metadata: Metadata = {
  title: "For coaches and club teams",
  description:
    "Rank your race team from slowest to fastest on fleet-strength ratings, pick your strongest lineup, see who is improving quickest and run your roster. Try every feature with sample data.",
};

export default function Page() {
  return (
    <SitePage>
      <CoachLanding />
    </SitePage>
  );
}
