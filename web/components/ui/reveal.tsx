"use client";

import { motion } from "motion/react";
import { useReducedAfterMount } from "@/lib/use-reduced";
import type { ReactNode } from "react";
import { blurIn, EASE } from "@/lib/motion";

/**
 * pollar-news entrance: blur 8px to sharp with opacity, no slide, once, when the block scrolls in. Children marked with
 * <RevealItem> cascade 120 ms apart.
 */
export function Reveal({ children, className, stagger = 0.12, as = "div" }: { children: ReactNode; className?: string; stagger?: number; as?: "div" | "ul" | "ol" }) {
  const reduce = useReducedAfterMount();
  const Tag = motion[as];
  return (
    <Tag
      className={className}
      initial={reduce ? false : "hidden"}
      whileInView={reduce ? undefined : "visible"}
      viewport={{ once: true, amount: 0.2 }}
      variants={{ hidden: {}, visible: { transition: { staggerChildren: stagger } } }}
    >
      {children}
    </Tag>
  );
}

export function RevealItem({ children, className, as = "div" }: { children: ReactNode; className?: string; as?: "div" | "li" }) {
  const Tag = motion[as];
  return (
    <Tag className={className} variants={blurIn} transition={{ duration: 0.6, ease: EASE }}>
      {children}
    </Tag>
  );
}
