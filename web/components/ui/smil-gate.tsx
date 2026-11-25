"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useReducedAfterMount } from "@/lib/use-reduced";

/**
 * Runs the SVG (SMIL) animations inside it only while it is on screen, and freezes them on a composed frame under
 * reduced motion. CSS and motion animations are handled by their own reduced-motion rules.
 */
export function SmilGate({ children, className, frame = 2 }: { children: ReactNode; className?: string; frame?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedAfterMount();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const svgs = [...el.querySelectorAll("svg")];
    if (reduce) {
      for (const s of svgs) {
        s.pauseAnimations();
        s.setCurrentTime(frame);
      }
      return;
    }
    const io = new IntersectionObserver(([e]) => svgs.forEach((s) => (e?.isIntersecting ? s.unpauseAnimations() : s.pauseAnimations())), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, [reduce, frame]);
  return (
    <div ref={ref} className={className} data-static={reduce ? "true" : "false"}>
      {children}
    </div>
  );
}
