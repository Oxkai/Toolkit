import { Button, SegmentedControl, SegmentedControlItem, Slider, Text } from "@glaze/core/components";
import { AnimatedCounter } from "./AnimatedCounter";
import { formatBytes } from "../lib/bridge";

interface CompressControlsProps {
  quality: number;
  onQualityChange: (quality: number) => void;
  originalSize: number;
  estimatedSize: number | null;
  isEstimating: boolean;
  onApply: () => void;
  onCancel: () => void;
}

const PRESETS: Array<{ value: string; quality: number; label: string }> = [
  { value: "low", quality: 0.3, label: "Smaller" },
  { value: "medium", quality: 0.6, label: "Balanced" },
  { value: "high", quality: 0.85, label: "Sharper" },
];

/** Presets + live-estimated quality slider for Compress - inline, never a modal. */
export function CompressControls({
  quality,
  onQualityChange,
  originalSize,
  estimatedSize,
  isEstimating,
  onApply,
  onCancel,
}: CompressControlsProps) {
  const percent = Math.round(quality * 100);
  const activePreset = PRESETS.reduce((best, preset) =>
    Math.abs(preset.quality - quality) < Math.abs(best.quality - quality) ? preset : best,
  ).value;
  const savedPercent =
    estimatedSize != null && originalSize > 0 && estimatedSize < originalSize
      ? Math.round((1 - estimatedSize / originalSize) * 100)
      : null;

  return (
    <div className="flex w-full flex-col gap-4 rounded-card bg-well p-4">
      <Text variant="strong" align="center">
        Compress
      </Text>

      <div className="flex justify-center">
        <SegmentedControl
          value={activePreset}
          onValueChange={(value) => {
            const preset = PRESETS.find((item) => item.value === value);
            if (preset) {
              onQualityChange(preset.quality);
            }
          }}
          aria-label="Compression preset"
        >
          {PRESETS.map((preset) => (
            <SegmentedControlItem key={preset.value} value={preset.value}>
              {preset.label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
      </div>

      <Slider
        variant="filled"
        value={[percent]}
        min={10}
        max={95}
        step={5}
        onValueChange={([value]) => onQualityChange(value / 100)}
        startContent={
          <Text variant="mini" color="tertiary">
            Smaller
          </Text>
        }
        endContent={
          <Text variant="mini" color="tertiary">
            Sharper
          </Text>
        }
        aria-label="Compression quality"
      />

      <div className="flex flex-col items-center gap-1">
        <div className="flex items-center justify-center gap-2">
          <Text variant="small" color="secondary">
            {formatBytes(originalSize)} →
          </Text>
          {estimatedSize != null ? (
            <AnimatedCounter
              value={estimatedSize}
              format={formatBytes}
              variant="large-strong"
              color={estimatedSize < originalSize ? "green" : "primary"}
              ariaLabel="Estimated output size"
            />
          ) : (
            <Text variant="small" color="tertiary">
              {isEstimating ? "Estimating…" : "—"}
            </Text>
          )}
        </div>
        {savedPercent != null ? (
          <Text variant="mini" color="green">
            ≈ {savedPercent}% smaller
          </Text>
        ) : null}
      </div>

      <div className="flex items-center justify-center gap-2">
        <Button variant="filled" onClick={onCancel} aria-label="Cancel compress">
          Cancel
        </Button>
        <Button variant="accent" onClick={onApply} aria-label="Apply compression">
          Compress
        </Button>
      </div>
    </div>
  );
}
