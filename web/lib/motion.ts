import type { Transition } from "motion/react";

/** supermemory's ease-out. CSS mirrors it as --ease-out. */
export const EASE = [0.23, 1, 0.32, 1] as const;

/** wisp's button feel: a spring lift on hover, a short press. Callers skip both under reduced motion. */
export const buttonHover = { scale: 1.03, transition: { type: "spring" as const, stiffness: 300, damping: 20 } };
export const buttonTap = { scale: 0.97, transition: { duration: 0.14, ease: "easeOut" as const } };

export const tabSpring: Transition = { type: "spring", stiffness: 420, damping: 34 };

/** State swaps inside a fixed-size stage: opacity only, never layout. */
export const swap: Transition = { duration: 0.24, ease: EASE };

/** pollar-news entrance: blur 8px to sharp with opacity, no slide. */
export const blurIn = {
  hidden: { opacity: 0, filter: "blur(8px)" },
  visible: { opacity: 1, filter: "blur(0px)" },
};
