import { FileStackIcon } from "lucide-react";
import { EmptyState as DsEmptyState, EmptyStateTitle, EmptyStateDescription } from "@glaze/core/components";

/**
 * The zero-friction entry point content. Rendered inside DropZone, which owns
 * the drag/drop mechanics and click-to-pick affordance.
 */
export function EmptyState() {
  return (
    <DsEmptyState placement="inline" className="pointer-events-none select-none">
      <div className="mb-2 flex items-center justify-center">
        <FileStackIcon className="size-10 text-tertiary" strokeWidth={1.5} />
      </div>
      <EmptyStateTitle>Drop PDFs or images here</EmptyStateTitle>
      <EmptyStateDescription>Or click to choose files. Everything stays on this Mac.</EmptyStateDescription>
    </DsEmptyState>
  );
}
