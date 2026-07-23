import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@glaze/core/utils";

interface ProgressBarProps {
  /** 0..1 */
  progress: number;
  label?: string;
  className?: string;
}

/**
 * A real, determinate progress track (never an infinite spinner) for
 * long-running renderer-side PDF operations.
 */
export function ProgressBar({ progress, label, className }: ProgressBarProps) {
  const shouldReduceMotion = useReducedMotion();
  const clamped = Math.min(1, Math.max(0, progress));
  const percent = Math.round(clamped * 100);

  return (
    <div
      className={cn("flex w-full flex-col gap-1.5", className)}
      role="progressbar"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? "Progress"}
    >
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-well">
        <motion.div
          className="h-full rounded-full bg-accent"
          animate={{ width: `${percent}%` }}
          transition={shouldReduceMotion ? { duration: 0 } : { type: "spring", stiffness: 220, damping: 32 }}
        />
      </div>
    </div>
  );
}
