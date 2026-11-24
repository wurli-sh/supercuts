import type { Transition, Variants } from "motion/react";

/** One easing curve for every entrance: wotta's expo-out. CSS mirrors it as --ease-out-expo. */
export const EASE = [0.16, 1, 0.3, 1] as const;

/** Press feedback for buttons and tabs (wotta). Disabled under reduced motion by the callers. */
export const buttonTap = { scale: 0.99, transition: { duration: 0.08, ease: "easeOut" as const } };

export const fadeInUp: Variants = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.65, ease: EASE } },
};

export const staggerContainer: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.08, delayChildren: 0.05 } },
};

export const scrollViewport = { once: true, amount: 0.25 as const };

export const navSpring: Transition = { type: "spring", stiffness: 360, damping: 36 };
export const tabSpring: Transition = { type: "spring", stiffness: 420, damping: 32 };

/** State swaps inside a fixed-size stage: opacity and a short rise, never layout. */
export const swap: Transition = { duration: 0.32, ease: EASE };
