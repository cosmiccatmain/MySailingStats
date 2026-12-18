import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import "@fontsource-variable/public-sans";
import "@fontsource-variable/source-serif-4/opsz.css";
import "./globals.css";
import "./site.css";
import { THEME_SCRIPT } from "@/lib/theme";
import { BRAND, SITE_URL } from "@/lib/brand";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: `${BRAND} — every regatta, every race`, template: `%s · ${BRAND}` },
  applicationName: BRAND,
  openGraph: { siteName: BRAND, type: "website", url: SITE_URL },
  twitter: { card: "summary_large_image" },
  description:
    "Search regattas, sailors, boats, coaches and clubs. Results from Clubspot and Regatta Network, with ratings, head-to-head records and club team results.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
