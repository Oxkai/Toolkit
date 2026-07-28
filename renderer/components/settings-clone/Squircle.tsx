import type { CSSProperties, ReactNode } from "react";
import { cn } from "@glaze/core/utils";

/**
 * The icon container Glaze itself draws around an app icon, ported so our tiles
 * match it exactly.
 *
 * Three things make it read as a real macOS icon rather than a rounded square:
 *
 *  1. The corners are a *squircle* (continuous curvature), applied as an SVG
 *     `clipPath`, not a `border-radius`. The path lives in `main-window.html`
 *     as `#squircle-clip` with `clipPathUnits="objectBoundingBox"`, so one
 *     definition scales to any tile size.
 *  2. The fill is a translucent film — the foreground at 10% over whatever is
 *     behind it — not an opaque black.
 *  3. A "glass" pass on top: two soft white radial highlights on the
 *     leading/trailing diagonal, plus a hairline rim stroked with
 *     `#glass-border-gradient` (white, brightest top-left, fading through the
 *     middle, lifting again bottom-right).
 */

/**
 * Glaze fills this with `--color-surface-control`, i.e. `--fg` at 10%. We use
 * `--sc-icon-well` instead: a per-theme *opaque* well (dark mode mixes 10% black
 * into the sidebar colour, light mode a pale gray).
 *
 * Opaque matters. A translucent fill composites against whatever is behind the
 * chip, so on a selected row it picked up the `#0a84ff` highlight and the tile
 * visibly washed out to blue. Opaque keeps it identical in both states.
 *
 * The glass pass below is built for a dark well — white highlights and a white
 * rim — so on a light well it is dialled back via `--sc-glass-opacity` rather
 * than removed, leaving just enough edge to read as a recessed chip.
 *
 * Pass `background` via `style` to override per call site.
 */
const FILL = "var(--sc-icon-well)";

/** The squircle outline in a `0 0 64 64` viewBox — used to stroke the glass rim. */
const SQUIRCLE_PATH =
  "M0 28.16C0 18.30 0 13.38 1.92 9.60C3.61 6.31 6.31 3.61 9.60 1.92C13.38 0 18.30 0 28.16 0H35.84C45.70 0 50.62 0 54.40 1.92C57.69 3.61 60.39 6.31 62.08 9.60C64 13.38 64 18.30 64 28.16V35.84C64 45.70 64 50.62 62.08 54.40C60.39 57.69 57.69 60.39 54.40 62.08C50.62 64 45.70 64 35.84 64H28.16C18.30 64 13.38 64 9.60 62.08C6.31 60.39 3.61 57.69 1.92 54.40C0 50.62 0 45.70 0 35.84V28.16Z";

/**
 * The highlight + rim pass. Clipped to the same squircle so the stroke follows
 * the corner curve; the outer half of the stroke is clipped away, so a
 * `rimWidth` of 2 reads as a 1px hairline. `vectorEffect="non-scaling-stroke"`
 * keeps the rim a constant CSS width no matter how the 64-unit box is scaled.
 */
function Glass({ rimWidth }: { rimWidth: number }) {
  return (
    <div
      className="pointer-events-none absolute inset-0"
      style={{ clipPath: "url(#squircle-clip)", opacity: "var(--sc-glass-opacity)" }}
    >
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 35% 35% at 0% 0%, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0.04) 50%, transparent 80%)",
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 35% 35% at 100% 100%, rgba(255,255,255,0.1) 0%, rgba(255,255,255,0.02) 50%, transparent 80%)",
        }}
      />
      <svg
        className="absolute inset-0 h-full w-full"
        viewBox="0 0 64 64"
        preserveAspectRatio="none"
        fill="none"
        aria-hidden
      >
        <path
          d={SQUIRCLE_PATH}
          stroke="url(#glass-border-gradient)"
          strokeWidth={rimWidth}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}

export function SquircleMask({
  children,
  className,
  style,
  glass = true,
  /** Rim stroke in CSS px. Glaze uses 2 at 96–128px; small tiles want 1. */
  rimWidth = 2,
}: {
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
  glass?: boolean;
  rimWidth?: number;
}) {
  return (
    <span
      className={cn("relative overflow-hidden", className)}
      style={{
        clipPath: "url(#squircle-clip)",
        background: FILL,
        ...style,
      }}
    >
      {children}
      {glass ? <Glass rimWidth={rimWidth} /> : null}
    </span>
  );
}
