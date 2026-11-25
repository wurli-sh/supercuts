"use client";

import { useReducedMotion } from "motion/react";
import { useSyncExternalStore } from "react";

const noop = () => () => {};

/**
 * Reduced-motion preference that is `false` during server render and hydration, then the real value. Components that
 * render different text or markup under reduced motion use this so hydration never mismatches.
 */
export function useReducedAfterMount(): boolean {
  const reduce = useReducedMotion();
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  return mounted && !!reduce;
}
