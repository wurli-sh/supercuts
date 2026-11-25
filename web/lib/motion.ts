import type { Transition } from "motion/react";

/** supermemory's ease-out. CSS mirrors it as --ease-out. */
export const EASE = [0.23, 1, 0.32, 1] as const;

/** State swaps inside a fixed-size stage: opacity only, never layout. */
export const swap: Transition = { duration: 0.24, ease: EASE };

/** pollar-news entrance: blur 8px to sharp with opacity, no slide. */
export const blurIn = {
  hidden: { opacity: 0, filter: "blur(8px)" },
  visible: { opacity: 1, filter: "blur(0px)" },
};
