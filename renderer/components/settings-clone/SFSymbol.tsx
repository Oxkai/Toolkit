import type { CSSProperties } from "react";
import { cn } from "@glaze/core/utils";

/**
 * Renders an SF Symbol that you've exported from Apple's SF Symbols app as an
 * SVG into `./symbols/<name>.svg`. The SVG is used as a CSS mask so the glyph
 * takes `currentColor` — i.e. it tints white on a coloured tile, exactly like
 * the real System Settings icons. Returns null when the file isn't present yet,
 * so callers can fall back to a placeholder.
 *
 * To add an icon: in the SF Symbols app pick the symbol, File ▸ Export Symbol
 * (SVG), and save it as `symbols/<name>.svg` (monochrome/template weight).
 */
const SVG_URLS = import.meta.glob("./symbols/*.svg", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

const PNG_URLS = import.meta.glob("./symbols/*.png", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

function urlFor(name: string): string | undefined {
  return SVG_URLS[`./symbols/${name}.svg`] ?? PNG_URLS[`./symbols/${name}.png`];
}

export function hasSymbol(name: string): boolean {
  return Boolean(urlFor(name));
}

export function SFSymbol({
  name,
  size,
  className,
  style,
  gradient,
  colored,
}: {
  name: string;
  size?: number;
  className?: string;
  style?: CSSProperties;
  /** CSS background (e.g. a linear-gradient) that fills the glyph. Falls back to `currentColor`. */
  gradient?: string;
  /** Render the asset's own colours (multicolor symbols) as an image, instead of masking it. */
  colored?: boolean;
}) {
  const url = urlFor(name);
  if (!url) {
    return null;
  }
  // Multicolor: show the image's real pixels (no mask, no tint).
  if (colored) {
    return (
      <span
        aria-hidden
        className={cn("inline-block shrink-0 bg-center bg-no-repeat", className)}
        style={{
          width: size,
          height: size,
          backgroundImage: `url("${url}")`,
          backgroundSize: "contain",
          ...style,
        }}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn("inline-block shrink-0", className)}
      style={{
        width: size,
        height: size,
        backgroundColor: gradient ? undefined : "currentColor",
        backgroundImage: gradient,
        WebkitMaskImage: `url("${url}")`,
        maskImage: `url("${url}")`,
        WebkitMaskRepeat: "no-repeat",
        maskRepeat: "no-repeat",
        WebkitMaskPosition: "center",
        maskPosition: "center",
        WebkitMaskSize: "contain",
        maskSize: "contain",
        ...style,
      }}
    />
  );
}
