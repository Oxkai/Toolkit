import { forwardRef, type KeyboardEvent, type MouseEvent } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { CheckIcon, GripVerticalIcon, XIcon } from "lucide-react";
import { Text } from "@glaze/core/components";
import { cn } from "@glaze/core/utils";

interface PageThumbProps {
  thumbnail: string;
  label: string;
  sublabel?: string;
  selected?: boolean;
  /** Show a checkbox-style selection affordance (used by Split). */
  selectable?: boolean;
  /** Show a drag handle affordance (used when the grid is reorderable). */
  draggable?: boolean;
  onActivate?: () => void;
  onArrowNav?: (direction: "left" | "right" | "up" | "down") => void;
  /** Show a remove (×) affordance (used by Merge to drop a file from the set). */
  onRemove?: () => void;
  tabIndex?: number;
  /** Stable identifier written to data-thumb-id, used to refocus after a keyboard reorder. */
  thumbId?: string;
}

/** A single page/file preview tile, used by both merge (file-level) and split (page-level) grids. */
export const PageThumb = forwardRef<HTMLDivElement, PageThumbProps>(function PageThumb(
  {
    thumbnail,
    label,
    sublabel,
    selected = true,
    selectable = false,
    draggable = false,
    onActivate,
    onArrowNav,
    onRemove,
    tabIndex = 0,
    thumbId,
  },
  ref,
) {
  const shouldReduceMotion = useReducedMotion();

  const handleRemove = (event: MouseEvent) => {
    event.stopPropagation();
    onRemove?.();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if ((event.key === "Backspace" || event.key === "Delete") && onRemove) {
      event.preventDefault();
      onRemove();
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onActivate?.();
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      onArrowNav?.("left");
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      onArrowNav?.("right");
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      onArrowNav?.("up");
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      onArrowNav?.("down");
    }
  };

  return (
    <motion.div
      ref={ref}
      data-thumb-id={thumbId}
      layout={!shouldReduceMotion}
      role="button"
      tabIndex={tabIndex}
      aria-pressed={selectable ? selected : undefined}
      aria-label={selectable ? `${label}${selected ? ", included" : ", excluded"}` : label}
      onClick={onActivate}
      onKeyDown={handleKeyDown}
      initial={shouldReduceMotion ? undefined : { opacity: 0, scale: 0.92, y: 6 }}
      animate={{ opacity: selected ? 1 : 0.45, scale: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 320, damping: 28 }}
      whileHover={shouldReduceMotion ? undefined : { y: -2 }}
      className={cn(
        "group relative flex cursor-pointer flex-col gap-1.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-accent",
      )}
    >
      <div
        className={cn(
          "relative aspect-[3/4] w-full overflow-hidden rounded-lg border bg-well",
          selected ? "border-separator" : "border-separator/50",
        )}
      >
        <img src={thumbnail} alt="" className="h-full w-full object-contain" draggable={false} />

        {draggable ? (
          <div className="absolute right-1 top-1 rounded-md bg-popover/80 p-0.5 opacity-0 transition-opacity group-hover:opacity-100">
            <GripVerticalIcon className="size-3.5 text-tertiary" />
          </div>
        ) : null}

        {onRemove ? (
          <button
            type="button"
            onClick={handleRemove}
            aria-label={`Remove ${label}`}
            className="absolute left-1 top-1 flex size-5 items-center justify-center rounded-full bg-popover/90 text-secondary opacity-0 transition-opacity hover:text-support-red group-hover:opacity-100 focus-visible:opacity-100"
          >
            <XIcon className="size-3" strokeWidth={2.5} />
          </button>
        ) : null}

        {selectable ? (
          <div
            className={cn(
              "absolute left-1.5 top-1.5 flex size-5 items-center justify-center rounded-full border transition-colors",
              selected ? "border-accent bg-accent" : "border-secondary bg-well/80",
            )}
          >
            {selected ? <CheckIcon className="size-3.5 text-accent-contrast" strokeWidth={3} /> : null}
          </div>
        ) : null}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col gap-0.5 bg-popover/95 p-1.5 opacity-0 transition-opacity group-hover:opacity-100">
          <Text variant="mini" color="primary" className="truncate">
            {label}
          </Text>
          {sublabel ? (
            <Text variant="mini" color="secondary" className="truncate">
              {sublabel}
            </Text>
          ) : null}
        </div>
      </div>
    </motion.div>
  );
});
