// The 1200x630 preview card shown when a sailingstats.com link is shared in a
// group chat, Facebook, iMessage or Slack. Drawn with next/og.

import { ImageResponse } from "next/og";
import { BRAND } from "./brand";

export const OG_SIZE = { width: 1200, height: 630 };

function Mark() {
  return (
    <svg width="56" height="56" viewBox="0 0 64 64">
      <rect width="64" height="64" rx="14" fill="#2a78d6" />
      <path d="M30 10 L30 44 L14 44 Z" fill="#fff" />
      <path d="M34 16 L34 44 L48 44 Z" fill="#cde2fb" />
      <path d="M10 48 H54 L48 54 H16 Z" fill="#fff" />
    </svg>
  );
}

export function ogCard({ kicker, title, lines, footer }: { kicker: string; title: string; lines: string[]; footer: string }) {
  const size = title.length > 70 ? 54 : title.length > 45 ? 64 : 76;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: "linear-gradient(135deg, #0b1f3a 0%, #133a6b 100%)",
          color: "#ffffff",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <Mark />
          <div style={{ fontSize: 34, fontWeight: 700 }}>{BRAND}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ fontSize: 26, letterSpacing: 2, textTransform: "uppercase", color: "#9cc3f5" }}>{kicker}</div>
          <div style={{ fontSize: size, fontWeight: 800, lineHeight: 1.08 }}>{title}</div>
          {lines.filter(Boolean).map((l) => (
            <div key={l} style={{ fontSize: 32, color: "#d6e4f5" }}>
              {l}
            </div>
          ))}
        </div>
        <div style={{ display: "flex", fontSize: 28, color: "#9cc3f5" }}>{footer}</div>
      </div>
    ),
    OG_SIZE,
  );
}
