import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import Script from "next/script";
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

// Google Analytics (GA4, loaded directly) and the Google Tag Manager container
// for sailingstats.com. Live site only, with Google signals and ad personalization
// off (many sailors are children). Pageviews come from GA4 here, so the Tag Manager
// container should not also carry a GA4 tag, or visits would be counted twice.
const GA_ID = process.env.NEXT_PUBLIC_GA_ID || "G-RZF05LKBM9";
const GTM_ID = process.env.NEXT_PUBLIC_GTM_ID || "GTM-M8JV43HB";
const LIVE = process.env.VERCEL_ENV === "production";
const GA_ON = LIVE && /^G-[A-Z0-9]+$/.test(GA_ID);
const GTM_ON = LIVE && /^GTM-[A-Z0-9]+$/.test(GTM_ID);
const GA_SCRIPT = `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}
gtag('js',new Date());
gtag('config','${GA_ID}',{allow_google_signals:false,allow_ad_personalization_signals:false});`;
const GTM_SCRIPT = `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}
gtag('set','allow_google_signals',false);gtag('set','allow_ad_personalization_signals',false);
(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${GTM_ID}');`;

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
        {GTM_ON && (
          <noscript>
            <iframe src={`https://www.googletagmanager.com/ns.html?id=${GTM_ID}`} height="0" width="0" style={{ display: "none", visibility: "hidden" }} />
          </noscript>
        )}
        {children}
        <Analytics />
        {GA_ON && (
          <>
            <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="afterInteractive" />
            <Script id="ga4" strategy="afterInteractive">
              {GA_SCRIPT}
            </Script>
          </>
        )}
        {GTM_ON && (
          <Script id="gtm" strategy="afterInteractive">
            {GTM_SCRIPT}
          </Script>
        )}
      </body>
    </html>
  );
}
