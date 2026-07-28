import {
  // Settings2Icon,
  // AccessibilityIcon,
  // PaletteIcon,
  // SparklesIcon,
  ImageIcon,
  CombineIcon,
  ScissorsIcon,
  LayoutGridIcon,
  // ScanLineIcon,
  ShrinkIcon,
  WrenchIcon,
  // ScanTextIcon,
  FileTextIcon,
  PresentationIcon,
  TableIcon,
  ImagesIcon,
  GlobeIcon,
  // ArchiveIcon,
  // SquarePenIcon,
  StampIcon,
  RotateCwIcon,
  HashIcon,
  CropIcon,
  FormInputIcon,
  // PenToolIcon,
  UnlockIcon,
  LockIcon,
  // Columns2Icon,
  // EyeOffIcon,
  // WandSparklesIcon,
  // LanguagesIcon,
  // FileCode2Icon,
  Music2Icon,
  FilmIcon,
  Repeat2Icon,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { Sidebar, Text } from "@glaze/core/components";
import { cn } from "@glaze/core/utils";
import { SFSymbol, hasSymbol } from "./SFSymbol";
import { SquircleMask } from "./Squircle";

interface Item {
  label: string;
  keywords?: string[];
  /** SF Symbol SVG/PNG file (symbols/<symbol>.*). Rendered when present; else the line-icon below. */
  symbol: string;
  Icon: LucideIcon;
  /** Base tint; the glyph is filled with a light→base→dark gradient of it (SF7 gradient look). */
  color: string;
  /** These SF Symbols carry Apple's own multicolor — render their real pixels, not a tint. */
  multicolor?: boolean;
}

// The built panes (have real UI) — the only "settings" rows kept.
const PANES: Item[] = [
];

// The exact macOS System Settings icon palette (dark mode) — blue-dominant with
// green / gray / red / indigo / pink / sky accents. No orange or brown: those
// don't appear in the reference icons.
const BLUE = "#0a84ff"; // Wi-Fi, Accessibility, Privacy, Accounts
const SKY = "#5ac8fa"; // iCloud light blue
const GREEN = "#34c759"; // Battery
const INDIGO = "#5e5ce6"; // Focus, Screen Time
const PINK = "#ff375f"; // Touch ID
const RED = "#ff453a"; // Notifications, Sound
const GRAY = "#98989d"; // General, Lock, Keyboard, Printers

// Each tool gets its own colour from the palette above — varied per row like
// real System Settings, and blue-dominant just like the reference.
const TOOLS_ORGANIZE: Item[] = [
  { label: "Create PDF", keywords: ["image to pdf", "jpg to pdf", "png to pdf", "scan"], symbol: "jpg-to-pdf", Icon: ImagesIcon, color: INDIGO },
  { label: "Merge PDF", keywords: ["combine", "join", "append"], symbol: "merge", Icon: CombineIcon, color: BLUE },
  { label: "Split PDF", keywords: ["separate", "extract", "pages"], symbol: "split", Icon: ScissorsIcon, color: PINK },
  { label: "Organize PDF", keywords: ["reorder", "arrange", "delete pages", "rotate pages"], symbol: "organize", Icon: LayoutGridIcon, color: INDIGO },
  // Consolidated into the single "Create PDF" route (in the Convert group).
];
const TOOLS_OPTIMIZE: Item[] = [
  { label: "Compress PDF", keywords: ["size", "reduce", "smaller", "optimize"], symbol: "compress", Icon: ShrinkIcon, color: SKY },
  { label: "Repair PDF", keywords: ["fix", "broken", "damaged", "corrupt"], symbol: "repair", Icon: WrenchIcon, color: INDIGO },
];
const TOOLS_CONVERT: Item[] = [
  // Office conversions borrow their app's brand hue (Word blue, PPT red, Excel green).
  { label: "PDF to Images", keywords: ["pdf to jpg", "pdf to png", "export images"], symbol: "pdf-to-jpg", Icon: ImageIcon, color: PINK },
  { label: "Word to PDF", keywords: ["doc", "docx"], symbol: "word-to-pdf", Icon: FileTextIcon, color: BLUE },
  { label: "Excel to PDF", keywords: ["xls", "xlsx", "spreadsheet"], symbol: "excel-to-pdf", Icon: TableIcon, color: GREEN },
  { label: "HTML to PDF", keywords: ["webpage", "website", "url"], symbol: "html-to-pdf", Icon: GlobeIcon, color: SKY },
  { label: "Convert Image", keywords: ["jpg", "png", "webp", "heic"], symbol: "convert-image", Icon: ImageIcon, color: PINK },
  { label: "PDF to PowerPoint", keywords: ["ppt", "pptx", "slides"], symbol: "pdf-to-ppt", Icon: PresentationIcon, color: RED },
];
const TOOLS_EDIT: Item[] = [
  { label: "Rotate PDF", keywords: ["turn", "orientation"], symbol: "rotate", Icon: RotateCwIcon, color: INDIGO },
  { label: "Crop PDF", keywords: ["trim page", "margins"], symbol: "crop", Icon: CropIcon, color: PINK },
  { label: "Watermark", keywords: ["stamp", "confidential"], symbol: "watermark", Icon: StampIcon, color: SKY },
  { label: "Page numbers", keywords: ["number pages", "pagination"], symbol: "page-numbers", Icon: HashIcon, color: GRAY },
  { label: "PDF Forms", keywords: ["fields", "fill"], symbol: "forms", Icon: FormInputIcon, color: GREEN },
];
const TOOLS_SECURITY: Item[] = [
  { label: "Protect PDF", keywords: ["password", "encrypt", "lock"], symbol: "protect", Icon: LockIcon, color: GRAY },
  { label: "Unlock PDF", keywords: ["password", "decrypt", "remove password"], symbol: "unlock", Icon: UnlockIcon, color: GREEN },
];
const TOOLS_AI: Item[] = [
];

// Simple video tools (FFmpeg).
const TOOLS_VIDEO: Item[] = [
  { label: "Compress Video", keywords: ["video size", "reduce video"], symbol: "compress-video", Icon: ShrinkIcon, color: SKY },
  { label: "Convert Video", keywords: ["mp4", "webm", "format"], symbol: "convert-video", Icon: Repeat2Icon, color: BLUE },
  { label: "Trim Video", keywords: ["cut", "clip"], symbol: "trim-video", Icon: ScissorsIcon, color: PINK },
  { label: "Crop Video", keywords: ["frame", "resize"], symbol: "crop-video", Icon: CropIcon, color: INDIGO },
  { label: "Extract Audio", keywords: ["music", "mp3", "sound"], symbol: "extract-audio", Icon: Music2Icon, color: RED },
  { label: "Video to GIF", keywords: ["animated gif"], symbol: "video-gif", Icon: FilmIcon, color: GREEN },
];

/** Mix a hex colour toward white (t>0) or black (t<0) by a 0–1 factor → "rgb(...)". */
function mix(hex: string, t: number): string {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/(.)/g, "$1$1") : h, 16);
  const target = t >= 0 ? 255 : 0;
  const a = Math.abs(t);
  const c = (shift: number) => Math.round(((n >> shift) & 255) + (target - ((n >> shift) & 255)) * a);
  return `rgb(${c(16)}, ${c(8)}, ${c(0)})`;
}

/** SF Symbols 7 "gradient" look: a smooth light→base→slightly-dark linear gradient of one colour. */
function gradientOf(color: string): string {
  return `linear-gradient(180deg, ${mix(color, 0.34)} 0%, ${color} 55%, ${mix(color, -0.14)} 100%)`;
}

interface ToolSidebarProps {
  selected: string;
  onSelect: (label: string) => void;
}

// Labels that route to a real, built pane today. Anything else renders disabled.
const IMPLEMENTED = new Set<string>([
  // "General",
  "Accessibility",
  "Appearance",
  "Apple Intelligence & Siri",
  "Wallpaper",
  "Merge PDF",
  "Split PDF",
  "Organize PDF",
  "Compress PDF",
  "Repair PDF",
  "PDF to Images",
  "Create PDF",
  "Convert Image",
  "HTML to PDF",
  "Rotate PDF",
  "Page numbers",
  "Watermark",
  "Crop PDF",
  "PDF Forms",
  "Excel to PDF",
  "Word to PDF",
  "PDF to PowerPoint",
  "Protect PDF",
  "Unlock PDF",
  "Trim Video",
  "Crop Video",
  "Compress Video",
  "Convert Video",
  "Extract Audio",
  "Video to GIF",
]);

function NavRow({
  item,
  selected,
  enabled,
  onSelect,
}: {
  item: Item;
  selected: boolean;
  enabled: boolean;
  onSelect: (l: string) => void;
}) {
  return (
    <button
      type="button"
      disabled={!enabled}
      onClick={enabled ? () => onSelect(item.label) : undefined}
      aria-current={selected ? "page" : undefined}
      className={cn(
        "flex h-8 w-full items-center gap-2.5 rounded-[7px] px-1.5 text-left outline-none",
        "transition-colors focus-visible:ring-2 focus-visible:ring-accent/60",
        !enabled
          ? "cursor-not-allowed opacity-50"
          : selected
            ? "bg-[#0a84ff] text-white"
            : "text-primary hover:bg-control-subtle",
      )}
    >
      {/* Shell: 20×20 chip holding a 16px glyph (SF Symbol when present). Uses the
          same squircle container Glaze draws around the app icon — continuous
          corners, `--fg-10` fill and the glass rim. A 1px rim reads as a hairline
          at this size; Glaze's default 2 is tuned for its 96–128px icon. */}
      <SquircleMask
        rimWidth={1}
        className="flex shrink-0 items-center justify-center"
        style={{ width: 20, height: 20, boxSizing: "border-box", padding: 2 }}
      >
        {hasSymbol(item.symbol) ? (
          item.multicolor ? (
            <SFSymbol name={item.symbol} size={16} colored />
          ) : (
            <SFSymbol name={item.symbol} size={16} gradient={gradientOf(item.color)} />
          )
        ) : (
          <item.Icon className="size-4" strokeWidth={2} style={{ color: item.color }} />
        )}
      </SquircleMask>
      <span className="min-w-0 flex-1 truncate" style={{ fontSize: 13, letterSpacing: "-0.08px" }}>
        {item.label}
      </span>
    </button>
  );
}

/**
 * A recreation of the macOS System Settings sidebar. Rendered into `SplitView`'s
 * `sidebar` slot for the native vibrancy material, single hairline divider,
 * rounded corner and traffic-light inset. Row glyphs are SF Symbols exported
 * into `symbols/` — coloured tiles show immediately, glyphs fill in per file.
 */
export function SettingsSidebar({ selected, onSelect }: ToolSidebarProps) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const searching = q.length > 0;

  const matches = (item: Item) => {
    const haystack = [item.label, ...(item.keywords ?? [])].join(" ").toLowerCase();
    return haystack.includes(q);
  };

  const group = (title: string, items: Item[]) => {
    const list = searching ? items.filter(matches) : items;
    if (list.length === 0) {
      return null;
    }
    return (
      <div className="flex flex-col">
        {!searching ? (
          <Text variant="small" color="tertiary" as="p" className="mb-1.5 px-1.5 font-semibold">
            {title}
          </Text>
        ) : null}
        {list.map((item) => (
          <NavRow
            key={item.label}
            item={item}
            selected={selected === item.label}
            enabled={IMPLEMENTED.has(item.label)}
            onSelect={onSelect}
          />
        ))}
      </div>
    );
  };

  const groups = [PANES, TOOLS_ORGANIZE, TOOLS_OPTIMIZE, TOOLS_CONVERT, TOOLS_EDIT, TOOLS_SECURITY, TOOLS_AI, TOOLS_VIDEO];
  const noResults = searching && !groups.some((g) => g.some(matches));

  return (
    <Sidebar
      searchable
      searchPlaceholder="Search"
      searchValue={query}
      onSearchChange={setQuery}
      className="settings-tool-sidebar bg-sc-window"
    >
      <div className="flex flex-col gap-4 px-2 pt-3">
        {/*
          Apple Account profile row and "Software Update Available" notification
          are intentionally hidden for now.

          {!searching ? (
            <div className="flex flex-col gap-3">
              <button
                type="button"
                className="flex w-full items-center gap-2.5 rounded-[7px] px-1.5 py-1 text-left hover:bg-control-subtle"
              >
                <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-[#9aa0a6] to-[#5f6368]">
                  <UserIcon className="size-5 text-primary" strokeWidth={2} />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-white" style={{ fontSize: 13, fontWeight: 600 }}>Ajay Odedra</span>
                  <span className="truncate text-secondary" style={{ fontSize: 11 }}>Apple Account</span>
                </span>
              </button>
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-[7px] px-1.5 py-1 text-left hover:bg-control-subtle"
              >
                <span className="min-w-0 flex-1 truncate text-white" style={{ fontSize: 13 }}>Software Update Available</span>
                <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#ff453a] px-1 text-white" style={{ fontSize: 11, fontWeight: 600 }}>1</span>
              </button>
            </div>
          ) : null}
        */}

        {group("Core PDF", PANES)}
        {group("Core PDF", TOOLS_ORGANIZE)}
        {group("Optimize", TOOLS_OPTIMIZE)}
        {group("Convert", TOOLS_CONVERT)}
        {group("Edit", TOOLS_EDIT)}
        {group("Security", TOOLS_SECURITY)}
        {group("AI", TOOLS_AI)}
        {group("Media", TOOLS_VIDEO)}

        {noResults ? (
          <p className="px-2 pt-2 text-tertiary" style={{ fontSize: 13 }}>
            No results for “{query.trim()}”
          </p>
        ) : null}
      </div>
    </Sidebar>
  );
}
