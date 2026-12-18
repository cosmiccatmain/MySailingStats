"use client";

import { BadgeCheck, Eye } from "lucide-react";
import Link from "next/link";
import { useBadge, useProfileViews } from "@/lib/badges";
import { supabaseReady } from "@/lib/supabase/config";

/** Blue check for a verified sailor; gold when they're on a paid plan. */
export function VerifiedBadge({ name, size = 20 }: { name: string; size?: number }) {
  const b = useBadge(name);
  if (!b) return null;
  const label = b.gold ? "Verified · paid member" : "Verified";
  return (
    <span className={`vbadge${b.gold ? " gold" : ""}`} title={label} aria-label={label} style={{ width: size, height: size }}>
      <BadgeCheck aria-hidden />
    </span>
  );
}

/** "Verify" next to a sailor nobody has claimed yet. */
export function VerifyButton({ name, compact }: { name: string; compact?: boolean }) {
  const b = useBadge(name);
  if (!supabaseReady || b !== null) return null;
  return (
    <Link
      className={`verify-btn${compact ? " compact" : ""}`}
      href={`/claim?${new URLSearchParams({ name })}`}
      title={`Is this you or your sailor? Verify ${name} with a sail number and team.`}
    >
      <BadgeCheck aria-hidden />
      Verify
    </Link>
  );
}

export function ViewCount({ name }: { name: string }) {
  const n = useProfileViews(name);
  if (n == null) return null;
  return (
    <span title="Profile views">
      <Eye aria-hidden />
      {n.toLocaleString("en-US")} {n === 1 ? "view" : "views"}
    </span>
  );
}
