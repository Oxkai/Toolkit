import { Button, Text } from "@glaze/core/components";

interface SplitControlsProps {
  totalPages: number;
  selectedCount: number;
  onSelectAll: () => void;
  onSelectNone: () => void;
  onExtract: () => void;
  onCancel: () => void;
}

/** Page selection (checked on the thumbnails) + reorder (drag/arrow keys on the thumbnails) for Split. */
export function SplitControls({
  totalPages,
  selectedCount,
  onSelectAll,
  onSelectNone,
  onExtract,
  onCancel,
}: SplitControlsProps) {
  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-3 rounded-card bg-well p-4">
      <Text variant="strong">
        {selectedCount} of {totalPages} pages selected
      </Text>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="transparent" size="small" onClick={onSelectAll} aria-label="Select all pages">
          Select All
        </Button>
        <Button variant="transparent" size="small" onClick={onSelectNone} aria-label="Deselect all pages">
          Select None
        </Button>
        <Button variant="filled" onClick={onCancel} aria-label="Cancel split">
          Cancel
        </Button>
        <Button
          variant="accent"
          onClick={onExtract}
          disabled={selectedCount === 0}
          aria-label={`Extract ${selectedCount} selected pages`}
        >
          Extract {selectedCount > 0 ? `${selectedCount} ` : ""}Pages
        </Button>
      </div>
    </div>
  );
}
