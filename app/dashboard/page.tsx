import type { Metadata } from "next";
import Dashboard from "@/components/Dashboard";

// Sailor dashboards stay out of search results: many Optimist sailors are children.
export const metadata: Metadata = { title: "Dashboard", robots: { index: false, follow: true } };

export default function DashboardPage() {
  return <Dashboard />;
}
