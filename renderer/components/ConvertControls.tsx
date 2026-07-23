import { Button, SegmentedControl, SegmentedControlItem, Text } from "@glaze/core/components";
import type { ImageFormat } from "../lib/types";

interface ConvertControlsProps {
  mode: "pdfToImages" | "imagesToPdf";
  format: ImageFormat;
  onFormatChange: (format: ImageFormat) => void;
  scale: number;
  onScaleChange: (scale: number) => void;
  quality: number;
  onQualityChange: (quality: number) => void;
  totalPages: number;
  selectedCount: number;
  onSelectAll: () => void;
  onSelectNone: () => void;
  onConvert: () => void;
  onCancel: () => void;
}

const SCALE_OPTIONS: Array<{ value: string; scale: number; label: string }> = [
  { value: "small", scale: 1, label: "72 dpi" },
  { value: "medium", scale: 2, label: "144 dpi" },
  { value: "large", scale: 3, label: "216 dpi" },
];

const QUALITY_OPTIONS: Array<{ value: string; quality: number; label: string }> = [
  { value: "good", quality: 0.7, label: "Good" },
  { value: "better", quality: 0.85, label: "Better" },
  { value: "best", quality: 0.95, label: "Best" },
];

/** PNG/JPEG + resolution + page selection for PDF→images; a one-tap combine for images→PDF. */
export function ConvertControls({
  mode,
  format,
  onFormatChange,
  scale,
  onScaleChange,
  quality,
  onQualityChange,
  totalPages,
  selectedCount,
  onSelectAll,
  onSelectNone,
  onConvert,
  onCancel,
}: ConvertControlsProps) {
  const scaleValue = SCALE_OPTIONS.find((option) => option.scale === scale)?.value ?? "medium";
  const qualityValue = QUALITY_OPTIONS.reduce((best, option) =>
    Math.abs(option.quality - quality) < Math.abs(best.quality - quality) ? option : best,
  ).value;

  return (
    <div className="flex w-full flex-col gap-4 rounded-card bg-well p-4">
      <Text variant="strong" align="center">
        {mode === "pdfToImages" ? "PDF → Images" : "Images → PDF"}
      </Text>

      {mode === "pdfToImages" ? (
        <>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Text variant="small" color="secondary">
              Exporting {selectedCount} of {totalPages} pages
            </Text>
            <Button variant="transparent" size="small" onClick={onSelectAll} aria-label="Select all pages">
              All
            </Button>
            <Button variant="transparent" size="small" onClick={onSelectNone} aria-label="Deselect all pages">
              None
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4">
            <SegmentedControl
              value={format}
              onValueChange={(value) => onFormatChange(value as ImageFormat)}
              aria-label="Image format"
            >
              <SegmentedControlItem value="png">PNG</SegmentedControlItem>
              <SegmentedControlItem value="jpeg">JPEG</SegmentedControlItem>
            </SegmentedControl>

            <SegmentedControl
              value={scaleValue}
              onValueChange={(value) => {
                const option = SCALE_OPTIONS.find((item) => item.value === value);
                if (option) {
                  onScaleChange(option.scale);
                }
              }}
              aria-label="Image resolution"
            >
              {SCALE_OPTIONS.map((option) => (
                <SegmentedControlItem key={option.value} value={option.value}>
                  {option.label}
                </SegmentedControlItem>
              ))}
            </SegmentedControl>

            {format === "jpeg" ? (
              <SegmentedControl
                value={qualityValue}
                onValueChange={(value) => {
                  const option = QUALITY_OPTIONS.find((item) => item.value === value);
                  if (option) {
                    onQualityChange(option.quality);
                  }
                }}
                aria-label="JPEG quality"
              >
                {QUALITY_OPTIONS.map((option) => (
                  <SegmentedControlItem key={option.value} value={option.value}>
                    {option.label}
                  </SegmentedControlItem>
                ))}
              </SegmentedControl>
            ) : null}
          </div>
        </>
      ) : (
        <Text variant="small" color="secondary" align="center">
          Each image becomes one page, in the order shown above.
        </Text>
      )}

      <div className="flex items-center justify-center gap-2">
        <Button variant="filled" onClick={onCancel} aria-label="Cancel">
          Cancel
        </Button>
        <Button
          variant="accent"
          onClick={onConvert}
          disabled={mode === "pdfToImages" && selectedCount === 0}
          aria-label={mode === "pdfToImages" ? "Convert to images" : "Combine into PDF"}
        >
          {mode === "pdfToImages" ? "Convert" : "Combine"}
        </Button>
      </div>
    </div>
  );
}
