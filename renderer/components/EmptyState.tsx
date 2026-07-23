import type { LucideIcon } from "lucide-react";
import { FileStackIcon } from "lucide-react";
import { EmptyState as DsEmptyState, EmptyStateTitle, EmptyStateDescription } from "@glaze/core/components";

interface EmptyStateProps {
  title?: string;
  description?: string;
  icon?: LucideIcon;
}

/**
 * The zero-friction entry point content. Rendered inside DropZone, which owns
 * the drag/drop mechanics and click-to-pick affordance. Optionally scoped to a
 * specific tool (title / description / icon) when entered from the tool grid.
 */
export function EmptyState({ title, description, icon }: EmptyStateProps) {
  const Icon = icon ?? FileStackIcon;
  return (
    <DsEmptyState placement="inline" className="pointer-events-none select-none">
      <div className="mb-2 flex items-center justify-center">
        <Icon className="size-10 text-tertiary" strokeWidth={1.5} />
      </div>
      <EmptyStateTitle>{title ?? "Drop PDFs or images here"}</EmptyStateTitle>
      <EmptyStateDescription>
        {description ?? "Or click to choose files. Everything stays on this Mac."}
      </EmptyStateDescription>
    </DsEmptyState>
  );
}
