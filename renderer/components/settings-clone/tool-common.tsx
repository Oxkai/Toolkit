import { useCallback, useEffect, useState, type MouseEvent, type ReactNode } from "react";
import {
  Loader2Icon,
  AlertCircleIcon,
  CheckIcon,
  PencilIcon,
  EyeIcon,
  FolderOpenIcon,
  CopyIcon,
  DownloadIcon,
  LockIcon,
  UploadCloudIcon,
} from "./sf-icons";
import {
  Text,
  Callout,
  Input,
  Dialog,
  DialogContent,
  DialogTitle,
  Toolbar,
  ToolbarContent,
  ToolbarTitle,
} from "@glaze/core/components";
import { cn } from "@glaze/core/utils";
import { BackForward, useStepBack } from "./nav";
import { useFileDrop, type DroppedEntry } from "../../lib/use-file-drop";
import { getPageCount, renderThumbnail, renderAllThumbnails, compress } from "../../lib/pdf-ops";
import {
  save,
  saveAs,
  reveal,
  copyToClipboard,
  uint8ArrayToBase64,
  readFiles,
  getSaveInfo,
  base64ToUint8Array,
  pickFiles,
  formatBytes,
} from "../../lib/bridge";

export const ACCENT = "#0a84ff";
export const GREEN = "#34c759";
export const CARD = "var(--sc-card)";
/**
 * macOS push-button spec: 24px tall, 13px medium text, 6px radius, 4px/16px
 * padding. Applied over the Glaze defaults so every form action matches.
 */
export const BTN = "!h-[24px] !min-h-0 !rounded-[6px] !px-4 !py-1 !text-[13px] !font-medium";

/**
 * The "add more files" well that sits below an existing file list. Unlike the
 * empty-state `EmptyDrop` — which is the pane's primary surface and so takes a
 * card fill — this one is secondary: a dashed outline and no fill at all, so it
 * reads as an invitation on top of the card rather than competing with the
 * thumbnails above it. Hover and keyboard focus move the stroke only.
 */
export const ADD_MORE_WELL =
  "group flex flex-col items-center justify-center gap-1 rounded-[12px] border border-dashed border-sc-drop-border text-center outline-none transition-colors duration-150 hover:border-sc-drop-border-hover focus-visible:border-sc-drop-border-hover";

/**
 * A native-looking macOS push button (matches the Cancel / Open dialog buttons):
 * `accent` is the prominent system-blue default; `secondary` is the elevated
 * gray bezel. 24px tall, 13px medium, 6px radius, 16px horizontal padding, with
 * a soft top highlight + drop shadow. Uses inline styles so it renders exactly
 * the same everywhere, independent of the Glaze Button theme.
 */
export function MacButton({
  children,
  onClick,
  disabled,
  variant = "secondary",
  className,
  ariaLabel,
}: {
  children: ReactNode;
  /** Receives the event so callers nested in a clickable area can stop propagation. */
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  variant?: "accent" | "secondary";
  className?: string;
  ariaLabel?: string;
}) {
  const accent = variant === "accent";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={cn(
        // Child SF-Symbol glyphs render as <span>; size them to 14px so they sit right beside the 13px label.
        "inline-flex h-[24px] min-w-[84px] shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-[6px] px-3 py-1 text-[13px] font-medium outline-none transition active:brightness-[0.94] disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-[#007AFF]/60 [&>span]:size-[14px]",
        accent ? "text-white" : "text-primary ring-1 ring-sc-btn-ring",
        className,
      )}
      style={
        accent
          ? {
              background: "#007AFF",
              boxShadow: "inset 0 0.5px 0 rgba(255,255,255,0.22), 0 0.5px 1px rgba(0,0,0,0.30)",
            }
          : {
              background: "var(--sc-btn)",
              boxShadow: "inset 0 0.5px 0 rgba(255,255,255,0.10), 0 0.5px 1px rgba(0,0,0,0.16)",
            }
      }
    >
      {children}
    </button>
  );
}

/* ── single-PDF loader hook ─────────────────────────────────────────────── */

export interface SinglePdf {
  bytes: Uint8Array;
  name: string;
  size: number;
  pageCount: number;
  dir: string;
  suggested: string;
  thumbnail: string;
}

/** Load-one-PDF plumbing shared by the option-based tools (rotate, watermark, …). */
export function useSinglePdf(suffix: string) {
  const [doc, setDoc] = useState<SinglePdf | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (entry: { file?: File; path: string } | undefined) => {
      if (!entry) {
        return;
      }
      const nameForCheck = (entry.path || entry.file?.name || "").toLowerCase();
      if (!nameForCheck.endsWith(".pdf")) {
        setError("This tool needs a PDF file.");
        return;
      }
      setError(null);
      setLoading(true);
      try {
        let bytes: Uint8Array;
        let name: string;
        let size: number;
        let path: string | null;
        if (entry.path) {
          const [r] = await readFiles([entry.path]);
          bytes = base64ToUint8Array(r.dataBase64);
          name = r.name;
          size = r.size;
          path = r.path;
        } else if (entry.file) {
          bytes = new Uint8Array(await entry.file.arrayBuffer());
          name = entry.file.name;
          size = entry.file.size;
          path = null;
        } else {
          return;
        }
        const [pageCount, info, thumbnail] = await Promise.all([
          getPageCount(bytes),
          getSaveInfo(path, suffix, "pdf"),
          renderThumbnail(bytes, 0, 320),
        ]);
        setDoc({ bytes, name, size, pageCount, dir: info.dir, suggested: info.filename, thumbnail });
      } catch {
        setError("Couldn't read that PDF — it may be corrupted.");
      } finally {
        setLoading(false);
      }
    },
    [suffix],
  );

  const onFiles = useCallback((entries: DroppedEntry[]) => void load(entries[0]), [load]);
  const { isDragOver, dropHandlers } = useFileDrop(onFiles);
  const browse = useCallback(async () => {
    const paths = await pickFiles();
    if (paths[0]) {
      await load({ path: paths[0] });
    }
  }, [load]);
  const reset = useCallback(() => {
    setDoc(null);
    setError(null);
  }, []);

  return { doc, loading, error, isDragOver, dropHandlers, browse, reset };
}

/* ── shell ──────────────────────────────────────────────────────────────── */

/** Toolbar + drop-aware content area shared by every tool pane. */
export function ToolShell({
  title,
  isDragOver,
  dropHandlers,
  children,
}: {
  title: string;
  isDragOver: boolean;
  dropHandlers: Record<string, unknown>;
  children: ReactNode;
}) {
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-sc-window">
      <Toolbar>
        <ToolbarContent>
          <div className="flex items-center gap-3.5">
            <BackForward />
            <ToolbarTitle>{title}</ToolbarTitle>
          </div>
        </ToolbarContent>
      </Toolbar>
      <div className="relative min-h-0 flex-1" {...dropHandlers}>
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-3 z-20 rounded-[12px] ring-2 transition-opacity duration-150",
            isDragOver ? "opacity-100" : "opacity-0",
          )}
          style={{ ["--tw-ring-color" as string]: ACCENT, backgroundColor: "rgba(10,132,255,0.06)" }}
        />
        {children}
      </div>
    </div>
  );
}

/** The full-height filled drop zone for a pane's empty state. */
export function EmptyDrop({
  onBrowse,
  loading,
  error,
  isDragOver = false,
  tool,
  action = "Browse File",
  hint = "PDF files",
  prompt,
}: {
  onBrowse: () => void;
  loading: boolean;
  error: string | null;
  /** True while a drag hovers the pane, so the target can light up. */
  isDragOver?: boolean;
  /** Tool name. Used for the accessible label only — the pane already shows it. */
  tool?: string;
  /** Label on the browse button. */
  action?: string;
  /** Accepted formats and limits, shown under the prompt. */
  hint?: string;
  /** Bold headline. Defaults to the standard choose-or-drop sentence. */
  prompt?: string;
}) {
  const headline = isDragOver ? "Drop to open" : (prompt ?? "Choose a file or drag & drop it here.");

  return (
    <div className="h-full p-3">
      {/* The whole panel is a drop target and clicking it browses, but only the
          button is focusable — nesting one interactive element inside another
          gives screen readers two competing controls for the same action. */}
      <div
        onClick={onBrowse}
        className={cn(
          "flex h-full cursor-pointer flex-col items-center justify-center gap-3 rounded-[12px] border border-dashed px-8 text-center transition-colors duration-150",
          isDragOver
            ? "border-sc-drop-border-hover bg-sc-drop-hover"
            : "border-sc-drop-border bg-sc-drop hover:bg-sc-drop-hover",
        )}
        style={{ ["--h" as string]: ACCENT }}
      >
        {loading ? (
          <Loader2Icon className="size-6 animate-spin text-secondary" />
        ) : (
          <>
            <UploadCloudIcon className="size-7 text-secondary" />
            <div className="flex flex-col gap-1">
              <Text variant="regular" color="primary" className="font-semibold">
                {headline}
              </Text>
              <Text variant="small" color="tertiary">
                {hint}
              </Text>
            </div>
            <MacButton
              onClick={(event) => {
                // The wrapper already browses; without this the dialog opens twice.
                event?.stopPropagation();
                onBrowse();
              }}
              ariaLabel={tool ? `${tool}: ${action}` : action}
              className="mt-1"
            >
              {action}
            </MacButton>
          </>
        )}
        {error ? (
          <Callout color="red" icon={<AlertCircleIcon className="size-4" />} className="max-w-[380px] text-left">
            {error}
          </Callout>
        ) : null}
      </div>
    </div>
  );
}

/** A pinned footer action bar (summary on the left, actions on the right). */
export function FooterBar({ children }: { children: ReactNode }) {
  return (
    <div className="shrink-0 border-t border-separator px-5 py-3">
      <div className="mx-auto flex w-full max-w-[640px] items-center justify-between gap-3">{children}</div>
    </div>
  );
}

function dirname(filePath: string): string {
  const normalized = filePath.replace(/\/+$/, "");
  const index = normalized.lastIndexOf("/");
  return index > 0 ? normalized.slice(0, index) : normalized;
}

export function PdfPreviewButton({
  bytes,
  title = "Preview",
  label = "Preview",
}: {
  bytes: Uint8Array;
  title?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pages, setPages] = useState<string[]>([]);

  const openPreview = async () => {
    setPages([]);
    setOpen(true);
    await renderAllThumbnails(bytes, 820, (_, url) => setPages((prev) => [...prev, url]));
  };

  return (
    <>
      <MacButton onClick={openPreview}>
        <EyeIcon className="size-4" />
        {label}
      </MacButton>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent size="medium" className="bg-sc-window">
          <DialogTitle className="sr-only">{title}</DialogTitle>
          <div className="flex max-h-[68vh] flex-col items-center gap-3 overflow-y-auto p-1">
            {pages.length === 0 ? (
              <div className="flex h-[40vh] items-center">
                <Loader2Icon className="size-6 animate-spin text-secondary" />
              </div>
            ) : (
              pages.map((src, i) => (
                <img
                  key={i}
                  src={src}
                  alt={`Page ${i + 1}`}
                  className="w-auto max-w-[380px] rounded-[4px] bg-white shadow-[var(--sc-shadow-preview)] ring-1 ring-black/20"
                />
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/* ── result screen (single output PDF) ──────────────────────────────────── */

/**
 * The shared "operation done" screen: a live page preview of the produced PDF,
 * an editable file name, an enlarge preview, and a footer that lets the user
 * choose where to save — then Reveal / Copy once saved. Owns the save UX so
 * each pane only has to hand over the finished bytes.
 */
export function ToolResultView({
  bytes,
  suggestedName,
  dir,
  subtitle,
  onStartOver,
  onBack,
  startOverLabel = "Start over",
  savedLabel = "Save more",
  noPreview = false,
  allowCompress = true,
}: {
  bytes: Uint8Array;
  suggestedName: string;
  dir: string;
  subtitle: string;
  onStartOver: () => void;
  /**
   * Where the toolbar Back arrow goes: one step back to the tool's options /
   * edit screen with the loaded input intact. Distinct from `onStartOver`,
   * which deliberately throws that input away. Panes with no intermediate step
   * (the result follows straight from the drop) can omit it.
   */
  onBack?: () => void;
  startOverLabel?: string;
  savedLabel?: string;
  /** For outputs that can't be rendered (e.g. an encrypted PDF): show a lock chip, no preview. */
  noPreview?: boolean;
  /** Offer a one-tap "Compress" chain on the result (off for the Compress tool itself). */
  allowCompress?: boolean;
}) {
  const [savedPath, setSavedPath] = useState<string | null>(null);
  const [fileName, setFileName] = useState(suggestedName);
  const [thumb, setThumb] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  // Toolbar Back steps back one screen (result → options), keeping the input.
  // Only tools with nothing in between fall through to a full start-over.
  useStepBack(true, onBack ?? onStartOver);
  const [previewPages, setPreviewPages] = useState<string[]>([]);
  // The produced PDF, which a "Compress" chain can shrink in place.
  const [curBytes, setCurBytes] = useState(bytes);
  const [compressing, setCompressing] = useState(false);
  const [sizeNote, setSizeNote] = useState<string | null>(null);

  useEffect(() => {
    setCurBytes(bytes);
    setSizeNote(null);
    setSavedPath(null);
  }, [bytes]);

  useEffect(() => {
    if (noPreview) {
      return;
    }
    let alive = true;
    void renderThumbnail(curBytes, 0, 320).then((t) => {
      if (alive) {
        setThumb(t);
      }
    });
    return () => {
      alive = false;
    };
  }, [curBytes, noPreview]);

  const fullPath = `${dir}/${fileName}`;
  const saved = savedPath !== null;
  const savedDir = savedPath ? dirname(savedPath) : dir;
  const canCompress = allowCompress && !noPreview;

  const doCompress = async () => {
    if (compressing) {
      return;
    }
    setCompressing(true);
    try {
      const before = curBytes.length;
      const out = await compress(curBytes, 0.6);
      setCurBytes(out);
      setSizeNote(`Compressed ${formatBytes(before)} → ${formatBytes(out.length)}`);
      setSavedPath(null);
    } catch {
      // leave the current bytes untouched on failure
    } finally {
      setCompressing(false);
    }
  };

  const exportAs = async () => {
    const chosen = await saveAs(fullPath);
    if (chosen) {
      const s = await save({ fullPath: chosen, dataBase64: uint8ArrayToBase64(curBytes) });
      setSavedPath(s.fullPath);
    }
  };
  const quickSave = async () => {
    const s = await save({ fullPath, dataBase64: uint8ArrayToBase64(curBytes) });
    setSavedPath(s.fullPath);
  };
  const commitEdit = () => {
    const base = nameInput.trim().replace(/\.pdf$/i, "");
    if (base) {
      setFileName(`${base}.pdf`);
    }
    setEditing(false);
  };
  const openPreview = async () => {
    setPreviewPages([]);
    setPreviewOpen(true);
    // Render every page, appending as each finishes so the dialog fills progressively.
    await renderAllThumbnails(curBytes, 820, (_, url) => setPreviewPages((prev) => [...prev, url]));
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8">
        {noPreview ? (
          <div className="relative">
            <span
              className="flex size-[88px] items-center justify-center rounded-full"
              style={{ backgroundColor: saved ? GREEN : ACCENT }}
            >
              <LockIcon className="size-9 text-white" strokeWidth={2} />
            </span>
            {saved ? (
              <span
                className="absolute -bottom-1 -right-1 flex size-7 items-center justify-center rounded-full ring-[3px] ring-sc-window"
                style={{ backgroundColor: GREEN }}
              >
                <CheckIcon className="size-4 text-white" strokeWidth={3} />
              </span>
            ) : null}
          </div>
        ) : (
          <button type="button" onClick={openPreview} className="relative outline-none" aria-label="Preview">
            {thumb ? (
              <img
                src={thumb}
                alt=""
                className="w-[150px] rounded-[8px] bg-white shadow-[var(--sc-shadow-preview)] ring-1 ring-black/20 transition-transform duration-150 hover:scale-[1.02]"
                draggable={false}
              />
            ) : (
              <div className="flex h-[195px] w-[150px] items-center justify-center rounded-[8px] bg-control-subtle">
                <Loader2Icon className="size-5 animate-spin text-tertiary" />
              </div>
            )}
            {saved ? (
              <span
                className="absolute -bottom-2 -right-2 flex size-7 items-center justify-center rounded-full ring-[3px] ring-sc-window"
                style={{ backgroundColor: GREEN }}
              >
                <CheckIcon className="size-4 text-white" strokeWidth={3} />
              </span>
            ) : null}
          </button>
        )}

        <div className="flex flex-col items-center gap-1.5 text-center">
          {editing ? (
            <div className="flex items-center gap-1.5">
              <Input
                value={nameInput}
                autoFocus
                size="small"
                className="w-[240px]"
                onChange={(e) => setNameInput(e.target.value)}
                onBlur={commitEdit}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    commitEdit();
                  } else if (e.key === "Escape") {
                    setEditing(false);
                  }
                }}
              />
              <Text variant="small" color="tertiary">
                .pdf
              </Text>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setNameInput(fileName.replace(/\.pdf$/i, ""));
                setEditing(true);
              }}
              className="group flex items-center gap-1.5 outline-none"
            >
              <Text variant="large-strong" truncate className="max-w-[320px]">
                {fileName}
              </Text>
              <PencilIcon className="size-3.5 text-tertiary transition-colors group-hover:text-secondary" />
            </button>
          )}
          <Text variant="small" color="secondary">
            {subtitle}
          </Text>
          {sizeNote ? (
            <Text variant="small" style={{ color: GREEN }}>
              {sizeNote}
            </Text>
          ) : null}
        </div>

        {!noPreview ? (
          <div className="flex items-center gap-2">
            <MacButton onClick={openPreview}>
              <EyeIcon className="size-4" />
              Preview
            </MacButton>
            {canCompress ? (
              <MacButton disabled={compressing} onClick={doCompress}>
                {compressing ? "Compressing…" : "Compress"}
              </MacButton>
            ) : null}
          </div>
        ) : null}
      </div>

      <FooterBar>
        {saved ? (
          <>
            <Text variant="small" color="tertiary" truncate className="min-w-0 flex-1">
              Saved to {savedDir}
            </Text>
            <div className="flex shrink-0 items-center gap-2">
              <MacButton onClick={() => savedPath && void reveal(savedPath)}>
                <FolderOpenIcon className="size-4" />
                Reveal
              </MacButton>
              <MacButton onClick={() => savedPath && void copyToClipboard(savedPath)}>
                <CopyIcon className="size-4" />
                Copy
              </MacButton>
              <MacButton variant="accent" onClick={onStartOver}>
                {savedLabel}
              </MacButton>
            </div>
          </>
        ) : (
          <>
            <button type="button" onClick={onStartOver} className="shrink-0 outline-none">
              <Text variant="small" color="tertiary" className="hover:text-primary">
                {startOverLabel}
              </Text>
            </button>
            <div className="flex shrink-0 items-center gap-2">
              <MacButton onClick={quickSave}>Save</MacButton>
              <MacButton variant="accent" onClick={exportAs}>
                <DownloadIcon className="size-4" />
                Save As…
              </MacButton>
            </div>
          </>
        )}
      </FooterBar>

      {!noPreview ? (
        <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
          <DialogContent size="medium" className="bg-sc-window">
            <DialogTitle className="sr-only">{fileName}</DialogTitle>
            <div className="flex max-h-[68vh] flex-col items-center gap-3 overflow-y-auto p-1">
              {previewPages.length === 0 ? (
                <div className="flex h-[40vh] items-center">
                  <Loader2Icon className="size-6 animate-spin text-secondary" />
                </div>
              ) : (
                previewPages.map((src, i) => (
                  <img
                    key={i}
                    src={src}
                    alt={`Page ${i + 1}`}
                    className="w-auto max-w-[380px] rounded-[4px] bg-white shadow-[var(--sc-shadow-preview)] ring-1 ring-black/20"
                  />
                ))
              )}
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

/* ── result screen (multiple files → a folder) ──────────────────────────── */

/** Result screen for tools that produce many files saved into a folder. */
export function FolderResultView({
  count,
  noun,
  dir,
  savedDir,
  onSave,
  onReveal,
  onStartOver,
  onBack,
  startOverLabel = "Start over",
  saveLabel = "Save to Folder…",
}: {
  count: number;
  noun: string;
  dir: string;
  savedDir: string | null;
  onSave: () => void;
  onReveal: () => void;
  onStartOver: () => void;
  /** One step back to the tool's options screen, input intact. See `ToolResultView`. */
  onBack?: () => void;
  startOverLabel?: string;
  saveLabel?: string;
}) {
  useStepBack(true, onBack ?? onStartOver);
  const saved = savedDir !== null;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
        <span
          className="flex size-[52px] items-center justify-center rounded-full"
          style={{ backgroundColor: saved ? GREEN : ACCENT }}
        >
          {saved ? (
            <CheckIcon className="size-6 text-white" strokeWidth={2.5} />
          ) : (
            <FolderOpenIcon className="size-6 text-white" strokeWidth={2} />
          )}
        </span>
        <div className="flex flex-col items-center gap-1">
          <Text as="h2" variant="large-strong">
            {count} {noun} {saved ? "saved" : "ready"}
          </Text>
          <Text variant="small" color="secondary" truncate className="max-w-[360px]">
            {saved ? `Saved to ${savedDir}` : `Default folder: ${dir}`}
          </Text>
        </div>
      </div>
      <FooterBar>
        <button type="button" onClick={onStartOver} className="shrink-0 outline-none">
          <Text variant="small" color="tertiary" className="hover:text-primary">
            {startOverLabel}
          </Text>
        </button>
        {saved ? (
          <MacButton onClick={onReveal}>
            <FolderOpenIcon className="size-4" />
            Reveal in Finder
          </MacButton>
        ) : (
          <MacButton variant="accent" onClick={onSave}>
            {saveLabel}
          </MacButton>
        )}
      </FooterBar>
    </div>
  );
}

/* ── working state ──────────────────────────────────────────────────────── */

export function WorkingView({ label }: { label: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3">
      <Loader2Icon className="size-7 animate-spin" style={{ color: ACCENT }} />
      <Text variant="small" color="secondary">
        {label}
      </Text>
    </div>
  );
}
