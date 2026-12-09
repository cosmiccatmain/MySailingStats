import { getClubInfo, realRegattas } from "@/lib/page-info";
import { OG_SIZE, ogCard } from "@/lib/og-card";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Club results on sailingstats.com";

export default async function Image(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const club = await getClubInfo(id);
  if (!club) {
    return ogCard({ kicker: "Club results", title: "Every regatta, every race", lines: [], footer: "Race-by-race results, free to look up" });
  }
  const n = realRegattas(club).length;
  return ogCard({
    kicker: "Club results",
    title: club.name,
    lines: [club.location],
    footer: `${n ? `${n} regatta${n === 1 ? "" : "s"} · ` : ""}Race-by-race results · free, no sign-in`,
  });
}
