import type { Metadata } from "next";
import { ClubPage } from "@/components/site/ClubPage";
import { SitePage } from "@/components/site/SiteHeader";
import { BRAND } from "@/lib/brand";
import { describeClub, getClubInfo } from "@/lib/page-info";

export async function generateMetadata(props: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await props.params;
  const club = await getClubInfo(id);
  if (!club) return { title: "Club" };
  const title = `${club.name} regatta results`;
  const description = describeClub(club);
  const url = `/club/${id}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: "website", siteName: BRAND },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function Page(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  return (
    <SitePage>
      <ClubPage id={id} />
    </SitePage>
  );
}
