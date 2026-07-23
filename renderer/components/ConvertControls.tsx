import { Button, SegmentedControl, SegmentedControlItem, Text } from "@glaze/core/components";
import type { ImageFormat } from "../lib/types";

interface ConvertControlsProps {
  mode: "pdfToImages" | "imagesToPdf";
  format: ImageFormat;
  onFormatChange: (format: ImageFormat) => void;
  scale: number;
  onScaleChange: (scale: number) => void;
  onConvert: () => void;
  onCancel: () => void;
}

const SCALE_OPTIONS: Array<{ value: string; scale: number; label: string }> = [
  { value: "small", scale: 1, label: "Small" },
  { value: "medium", scale: 2, label: "Medium" },
  { value: "large", scale: 3, label: "Large" },
];

/** Segmented PNG/JPEG + resolution for PDF→images; a one-tap combine for images→PDF. */
export function ConvertControls({
  mode,
  format,
  onFormatChange,
  scale,
  onScaleChange,
  onConvert,
  onCancel,
}: ConvertControlsProps) {
  const scaleValue = SCALE_OPTIONS.find((option) => option.scale === scale)?.value ?? "medium";

  return (
    <div className="flex w-full flex-col gap-4 rounded-card bg-well p-4">
      <Text variant="strong" align="center">
        {mode === "pdfToImages" ? "Convert to Images" : "Combine into PDF"}
      </Text>

      {mode === "pdfToImages" ? (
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
        </div>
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
          aria-label={mode === "pdfToImages" ? "Convert to images" : "Combine into PDF"}
        >
          {mode === "pdfToImages" ? "Convert" : "Combine"}
        </Button>
      </div>
    </div>
  );
}
