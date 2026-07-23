import type { LucideIcon } from "lucide-react";
import { LayersIcon, ScissorsIcon, ShrinkIcon, ImagesIcon } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { Text } from "@glaze/core/components";
import { cn } from "@glaze/core/utils";

import { useFileDrop, type DroppedEntry } from "../lib/use-file-drop";
import type { ToolId } from "../lib/types";

interface ToolDef {
  id: ToolId;
  title: string;
  description: string;
  icon: LucideIcon;
  tile: string; // icon tile background tint
  fg: string; // icon color
}

const TOOLS: ToolDef[] = [
  {
    id: "merge",
    title: "Merge PDF",
    description: "Combine multiple PDFs into a single document, in the order you choose.",
    icon: LayersIcon,
    tile: "bg-support-blue-10",
    fg: "text-support-blue",
  },
  {
    id: "split",
    title: "Split PDF",
    description: "Extract the pages you need or separate a PDF into individual pages.",
    icon: ScissorsIcon,
    tile: "bg-support-orange-10",
    fg: "text-support-orange",
  },
  {
    id: "compress",
    title: "Compress PDF",
    description: "Reduce file size with a quality slider — watch the size update live.",
    icon: ShrinkIcon,
    tile: "bg-support-green-10",
    fg: "text-support-green",
  },
  {
    id: "convert",
    title: "Convert PDF",
    description: "Turn a PDF into images, or combine images into a single PDF.",
    icon: ImagesIcon,
    tile: "bg-support-purple-10",
    fg: "text-support-purple",
  },
];

interface ToolGridProps {
  onSelect: (tool: ToolId) => void;
  onFiles: (entries: DroppedEntry[]) => void;
}

/**
 * The home screen: an iLovePDF-style grid of tool tiles. Selecting a tile
 * starts that tool's flow. Files can still be dropped anywhere on the grid to
 * jump straight in (zero-friction entry preserved).
 */
export function ToolGrid({ onSelect, onFiles }: ToolGridProps) {
  const shouldReduceMotion = useReducedMotion();
  const { isDragOver, dropHandlers } = useFileDrop(onFiles);

  return (
    <div
      className={cn(
        "flex h-full w-full flex-col items-center justify-center overflow-auto p-8 transition-colors",
        isDragOver && "bg-support-blue-5",
      )}
      {...dropHandlers}
    >
      <div className="w-full max-w-3xl">
        <div className="mb-6 text-center">
          <Text variant="heading2" as="h1">
            What do you want to do?
          </Text>
          <Text variant="small" color="secondary" as="p" className="mt-1">
            {isDragOver ? "Drop your files to begin" : "Pick a tool, or drop a PDF or images anywhere."}
          </Text>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <motion.button
                key={tool.id}
                type="button"
                onClick={() => onSelect(tool.id)}
                aria-label={`${tool.title}. ${tool.description}`}
                className="flex items-start gap-4 rounded-card bg-well p-5 text-left outline-none transition-colors hover:bg-control-subtle focus-visible:bg-control-active"
                whileHover={shouldReduceMotion ? undefined : { y: -2 }}
                whileTap={shouldReduceMotion ? undefined : { scale: 0.98 }}
                transition={{ type: "spring", stiffness: 400, damping: 28 }}
              >
                <div className={cn("flex size-12 shrink-0 items-center justify-center rounded-card", tool.tile)}>
                  <Icon className={cn("size-6", tool.fg)} strokeWidth={1.75} />
                </div>
                <div className="min-w-0">
                  <Text variant="strong" as="h2">
                    {tool.title}
                  </Text>
                  <Text variant="small" color="secondary" as="p" className="mt-0.5">
                    {tool.description}
                  </Text>
                </div>
              </motion.button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
