import { getRegattaInfo, longDate } from "@/lib/page-info";
import { OG_SIZE, ogCard } from "@/lib/og-card";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Regatta results on sailingstats.com";

export default async function Image(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const info = await getRegattaInfo(id);
  if (!info) {
    return ogCard({ kicker: "Regatta results", title: "Every regatta, every race", lines: [], footer: "Race-by-race results, free to look up" });
  }
  const where = info.club ? [info.club.name, info.club.location].filter(Boolean).join(" · ") : "";
  const fleets = info.classes.length;
  return ogCard({
    kicker: "Regatta results",
    title: info.name,
    lines: [longDate(info.date), where],
    footer: `${fleets ? `${fleets} fleet${fleets === 1 ? "" : "s"} · ` : ""}Every sailor, every race · free, no sign-in`,
  });
}
