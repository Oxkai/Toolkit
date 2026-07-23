import { useState } from "react";
import { Button, Input, SegmentedControl, SegmentedControlItem, Text } from "@glaze/core/components";

export type SplitMode = "single" | "separate";

interface SplitControlsProps {
  totalPages: number;
  selectedCount: number;
  mode: SplitMode;
  onModeChange: (mode: SplitMode) => void;
  onSelectAll: () => void;
  onSelectNone: () => void;
  onApplyRange: (text: string) => void;
  onExtract: () => void;
  onCancel: () => void;
}

/** Page selection (click the thumbnails or type a range) + single/separate mode for Split. */
export function SplitControls({
  totalPages,
  selectedCount,
  mode,
  onModeChange,
  onSelectAll,
  onSelectNone,
  onApplyRange,
  onExtract,
  onCancel,
}: SplitControlsProps) {
  const [rangeText, setRangeText] = useState("");

  const applyRange = () => {
    if (rangeText.trim()) {
      onApplyRange(rangeText.trim());
    }
  };

  return (
    <div className="flex w-full flex-col gap-3 rounded-card bg-well p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Text variant="strong">
          {selectedCount} of {totalPages} pages selected
        </Text>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={rangeText}
            onChange={(event) => setRangeText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                applyRange();
              }
            }}
            placeholder="e.g. 1-3, 7"
            aria-label="Page range to select"
            className="w-32"
          />
          <Button variant="transparent" size="small" onClick={applyRange} aria-label="Select the typed page range">
            Apply
          </Button>
          <Button variant="transparent" size="small" onClick={onSelectAll} aria-label="Select all pages">
            All
          </Button>
          <Button variant="transparent" size="small" onClick={onSelectNone} aria-label="Deselect all pages">
            None
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          value={mode}
          onValueChange={(value) => onModeChange(value as SplitMode)}
          aria-label="Split output mode"
        >
          <SegmentedControlItem value="single">One PDF</SegmentedControlItem>
          <SegmentedControlItem value="separate">Separate files</SegmentedControlItem>
        </SegmentedControl>

        <div className="flex items-center gap-2">
          <Button variant="filled" onClick={onCancel} aria-label="Cancel split">
            Cancel
          </Button>
          <Button
            variant="accent"
            onClick={onExtract}
            disabled={selectedCount === 0}
            aria-label={
              mode === "single"
                ? `Extract ${selectedCount} pages into one PDF`
                : `Split into ${selectedCount} separate files`
            }
          >
            {mode === "single"
              ? `Extract ${selectedCount > 0 ? `${selectedCount} ` : ""}Pages`
              : `Split into ${selectedCount > 0 ? `${selectedCount} ` : ""}Files`}
          </Button>
        </div>
      </div>
    </div>
  );
}
