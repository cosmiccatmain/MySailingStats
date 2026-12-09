import { OG_SIZE, ogCard } from "@/lib/og-card";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "sailingstats.com: every regatta, every race";

export default function Image() {
  return ogCard({
    kicker: "Sailing results and stats",
    title: "Every regatta, every race",
    lines: ["Results from Clubspot, Regatta Network and Techscore in one place"],
    footer: "Search any regatta, sailor, boat or club",
  });
}
