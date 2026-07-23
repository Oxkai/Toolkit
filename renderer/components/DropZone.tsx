import type { LucideIcon } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@glaze/core/utils";
import { EmptyState } from "./EmptyState";
import { useFileDrop, type DroppedEntry } from "../lib/use-file-drop";

interface DropZoneProps {
  onFiles: (entries: DroppedEntry[]) => void;
  onPick: () => void;
  title?: string;
  description?: string;
  icon?: LucideIcon;
  ariaLabel?: string;
}

/**
 * The zero-friction entry point: one big drop target that also opens the
 * native picker on click. A subtle animated glow border appears on drag-over.
 */
export function DropZone({ onFiles, onPick, title, description, icon, ariaLabel }: DropZoneProps) {
  const shouldReduceMotion = useReducedMotion();
  const { isDragOver, dropHandlers } = useFileDrop(onFiles);

  return (
    <div className="flex h-full w-full items-center justify-center p-8">
      <motion.button
        type="button"
        onClick={onPick}
        aria-label={ariaLabel ?? "Drop PDFs or images here, or click to choose files"}
        className={cn(
          "relative flex h-full w-full max-w-3xl flex-col items-center justify-center rounded-card border-2 border-dashed transition-colors",
          isDragOver ? "border-accent bg-support-blue-5" : "border-separator hover:border-secondary",
        )}
        {...dropHandlers}
        animate={
          isDragOver && !shouldReduceMotion
            ? { scale: 1.01, boxShadow: "0 0 0 6px var(--color-support-blue-10)" }
            : { scale: 1, boxShadow: "0 0 0 0px transparent" }
        }
        transition={{ type: "spring", stiffness: 300, damping: 25 }}
      >
        <EmptyState title={title} description={description} icon={icon} />
      </motion.button>
    </div>
  );
}
