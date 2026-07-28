import type { Transition, Variants } from "framer-motion";

/**
 * One shared motion language for the whole app, so every surface animates with
 * the same physics and easing — the thing that makes a UI feel "native macOS"
 * rather than a pile of one-off tweens.
 *
 * Easings are tuned to Apple's house curves: a smooth decelerating settle for
 * entrances, a symmetric ease for reversible state. Springs favour a soft,
 * slightly weighty feel over anything springy or cartoonish.
 */

// Apple-like decelerating ease (fast out of the gate, gentle settle).
export const EASE_OUT = [0.32, 0.72, 0, 1] as const;
// Symmetric ease for reversible transitions (hover in/out, open/close).
export const EASE_IN_OUT = [0.65, 0, 0.35, 1] as const;

export const springSoft: Transition = { type: "spring", stiffness: 380, damping: 30, mass: 0.9 };
export const springSnappy: Transition = { type: "spring", stiffness: 560, damping: 42 };
export const springGentle: Transition = { type: "spring", stiffness: 240, damping: 26 };
export const springBouncy: Transition = { type: "spring", stiffness: 440, damping: 18 };

/** A calm page/phase transition: fade with a small rise and near-imperceptible scale. */
export const phaseTransition: Transition = { duration: 0.34, ease: EASE_OUT };

export const phaseVariants: Variants = {
  initial: { opacity: 0, y: 10, scale: 0.99 },
  enter: { opacity: 1, y: 0, scale: 1, transition: phaseTransition },
  exit: { opacity: 0, y: -6, scale: 0.99, transition: { duration: 0.18, ease: EASE_OUT } },
};

/** Container that staggers its children in on mount (used for lists/grids). */
export const staggerContainer: Variants = {
  initial: {},
  enter: { transition: { staggerChildren: 0.035, delayChildren: 0.04 } },
};

/** A single item that rises and settles into place — the "thumbnails settling in" feel. */
export const staggerItem: Variants = {
  initial: { opacity: 0, y: 10, scale: 0.94 },
  enter: { opacity: 1, y: 0, scale: 1, transition: springSoft },
};
