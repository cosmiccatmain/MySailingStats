"use client";

// A panel that floats next to the button that opened it. It's rendered into
// <body>, so a rounded or clipped parent (like the search bar) never cuts it off.

import { createPortal } from "react-dom";
import { useEffect, useLayoutEffect, useState, type CSSProperties, type ReactNode, type RefObject } from "react";

type Align = "start" | "end";

function place(anchor: HTMLElement, panel: HTMLElement | null, align: Align, matchWidth: boolean): CSSProperties {
  const r = anchor.getBoundingClientRect();
  const gap = 8;
  const margin = 12;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = panel?.offsetWidth ?? 0;
  const h = panel?.offsetHeight ?? 0;
  let left = align === "end" ? r.right - w : r.left;
  left = Math.max(margin, Math.min(left, vw - w - margin));
  // Open upwards only when there's clearly more room above.
  const below = vh - r.bottom - gap - margin;
  const above = r.top - gap - margin;
  const up = h > below && above > below;
  const style: CSSProperties = { left, minWidth: matchWidth ? r.width : undefined, maxWidth: vw - margin * 2 };
  if (up) style.bottom = vh - r.top + gap;
  else style.top = r.bottom + gap;
  style.maxHeight = Math.max(160, (up ? above : below));
  return style;
}

export function Popover(props: {
  open: boolean;
  anchor: RefObject<HTMLElement | null>;
  panel: RefObject<HTMLDivElement | null>;
  onClose: () => void;
  align?: Align;
  matchWidth?: boolean;
  className?: string;
  label?: string;
  /** "dialog" for a panel of controls; "presentation" when the content is itself a listbox. */
  role?: "dialog" | "presentation";
  children: ReactNode;
}) {
  const { open, anchor, panel, onClose, align = "start", matchWidth = false } = props;
  const [style, setStyle] = useState<CSSProperties>({ visibility: "hidden" });

  useLayoutEffect(() => {
    if (!open || !anchor.current) return;
    const update = () => anchor.current && setStyle(place(anchor.current, panel.current, align, matchWidth));
    update();
    // Measure again once the panel has its real size.
    const raf = requestAnimationFrame(update);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, anchor, panel, align, matchWidth]);

  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Node;
      if (anchor.current?.contains(t) || panel.current?.contains(t)) return;
      onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        anchor.current?.focus();
      }
    };
    document.addEventListener("mousedown", down);
    document.addEventListener("touchstart", down, { passive: true });
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("touchstart", down);
      document.removeEventListener("keydown", key);
    };
  }, [open, anchor, panel, onClose]);

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div ref={panel} className={`pop ${props.className ?? ""}`} style={style} role={props.role ?? "dialog"} aria-label={props.role === "presentation" ? undefined : props.label}>
      {props.children}
    </div>,
    document.body,
  );
}
