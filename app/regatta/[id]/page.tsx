import type { Metadata } from "next";
import { RegattaPage } from "@/components/site/RegattaPage";
import { SitePage } from "@/components/site/SiteHeader";
import { BRAND, SITE_URL } from "@/lib/brand";
import type { RegattaInfo } from "@/lib/clubspot";
import { describeRegatta, getRegattaInfo } from "@/lib/page-info";

export async function generateMetadata(props: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await props.params;
  const info = await getRegattaInfo(id);
  if (!info) return { title: "Regatta results" };
  const title = `${info.name} results`;
  const description = describeRegatta(info);
  const url = `/regatta/${id}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: "article", siteName: BRAND },
    twitter: { card: "summary_large_image", title, description },
  };
}

function jsonLd(id: string, info: RegattaInfo) {
  const data: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "SportsEvent",
    name: info.name,
    sport: "Sailing",
    url: `${SITE_URL}/regatta/${id}`,
    // The same card that shows when the page is shared (1200x630).
    image: [`${SITE_URL}/regatta/${id}/opengraph-image`],
    description: describeRegatta(info),
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
  };
  if (info.date) data.startDate = info.date;
  if (info.endDate ?? info.date) data.endDate = info.endDate ?? info.date;
  if (info.club?.name) {
    data.location = { "@type": "Place", name: info.club.name, address: info.club.location || info.club.name };
    data.organizer = { "@type": "Organization", name: info.club.name, url: `${SITE_URL}/club/${info.club.id}` };
  }
  // Escape "<" so a regatta name can never close the script tag.
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export default async function Page(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const info = await getRegattaInfo(id);
  return (
    <SitePage>
      {info && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(id, info) }} />}
      <RegattaPage id={id} initialInfo={info} />
    </SitePage>
  );
}
