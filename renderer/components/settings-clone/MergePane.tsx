import { useCallback, useRef, useState } from "react";
import { motion } from "framer-motion";
import { XIcon, Loader2Icon, AlertCircleIcon } from "./sf-icons";
import { Text, Callout, Toolbar, ToolbarContent, ToolbarTitle } from "@glaze/core/components";
import { cn } from "@glaze/core/utils";
import { BackForward } from "./nav";
import { EmptyDrop, ToolResultView, MacButton, ADD_MORE_WELL } from "./tool-common";
import { useFileDrop, type DroppedEntry } from "../../lib/use-file-drop";
import { getPageCount, renderThumbnail, merge } from "../../lib/pdf-ops";
import {
  readFiles,
  getSaveInfo,
  pickFiles,
  base64ToUint8Array,
  formatBytes,
} from "../../lib/bridge";
import { springSoft } from "../../lib/motion";

const ACCENT = "#0a84ff";

interface MergeItem {
  id: string;
  name: string;
  path: string | null;
  size: number;
  pageCount: number;
  thumbnail: string;
  bytes: Uint8Array;
}

interface MergeResult {
  fileName: string;
  defaultDir: string;
  defaultFullPath: string;
  bytes: Uint8Array;
  /** First-page preview of the merged document. */
  thumbnail: string;
  beforeSize: number;
  afterSize: number;
  pages: number;
  fileCount: number;
  savedPath: string | null;
}

type Phase = "edit" | "working" | "done";

/**
 * Merge PDF — built on the Glaze component system (Text, Button/ButtonGroup,
 * Callout) so typography, colour and controls are native and theme-driven.
 * Drop or pick PDFs, reorder by dragging, merge, then choose where to save.
 */
export function MergePane() {
  const [items, setItems] = useState<MergeItem[]>([]);
  const [phase, setPhase] = useState<Phase>("edit");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MergeResult | null>(null);

  const addEntries = useCallback(async (entries: Array<{ file?: File; path: string }>) => {
    setError(null);
    setLoading(true);
    try {
      const loaded: MergeItem[] = [];
      let skipped = 0;
      for (const entry of entries) {
        const nameForCheck = (entry.path || entry.file?.name || "").toLowerCase();
        if (!nameForCheck.endsWith(".pdf")) {
          skipped++;
          continue;
        }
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
          continue;
        }
        const [pageCount, thumbnail] = await Promise.all([getPageCount(bytes), renderThumbnail(bytes, 0, 180)]);
        loaded.push({ id: crypto.randomUUID(), name, path, size, pageCount, thumbnail, bytes });
      }
      if (loaded.length === 0) {
        setError(skipped > 0 ? "Merge only accepts PDF files." : "Nothing to add.");
        return;
      }
      setItems((prev) => [...prev, ...loaded]);
    } catch {
      setError("Couldn't read one or more files — they may be corrupted.");
    } finally {
      setLoading(false);
    }
  }, []);

  const onFiles = useCallback((entries: DroppedEntry[]) => void addEntries(entries), [addEntries]);
  const { isDragOver, dropHandlers } = useFileDrop(onFiles);

  const browse = useCallback(async () => {
    const paths = await pickFiles();
    if (paths.length > 0) {
      await addEntries(paths.map((path) => ({ path })));
    }
  }, [addEntries]);

  const removeItem = useCallback((id: string) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
  }, []);

  const totalPages = items.reduce((s, i) => s + i.pageCount, 0);
  const totalSize = items.reduce((s, i) => s + i.size, 0);

  const runMerge = useCallback(async () => {
    if (items.length < 2) {
      return;
    }
    setError(null);
    setPhase("working");
    try {
      const out = await merge(items.map((i) => i.bytes));
      const firstPath = items.find((i) => i.path)?.path ?? null;
      const [info, thumbnail] = await Promise.all([
        getSaveInfo(firstPath, "_merged", "pdf"),
        renderThumbnail(out, 0, 320),
      ]);
      setResult({
        fileName: info.filename,
        defaultDir: info.dir,
        defaultFullPath: info.fullPath,
        bytes: out,
        thumbnail,
        beforeSize: totalSize,
        afterSize: out.length,
        pages: totalPages,
        fileCount: items.length,
        savedPath: null,
      });
      setPhase("done");
    } catch {
      setError("Merge failed. Please try again.");
      setPhase("edit");
    }
  }, [items, totalPages, totalSize]);

  const startOver = useCallback(() => {
    setItems([]);
    setResult(null);
    setError(null);
    setPhase("edit");
  }, []);

  // Back from the result returns to the file list with the dropped PDFs still
  // loaded — only "Merge more" clears them.
  const backToEdit = useCallback(() => {
    setError(null);
    setPhase("edit");
  }, []);

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-sc-window">
      <Toolbar>
        <ToolbarContent>
          <div className="flex items-center gap-3.5">
            <BackForward />
            <ToolbarTitle>Merge PDF</ToolbarTitle>
          </div>
        </ToolbarContent>
      </Toolbar>

      <div className="relative min-h-0 flex-1" {...dropHandlers}>
        {/* Calm drag-over affordance — a clean inset ring. */}
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-3 z-20 rounded-[12px] ring-2 transition-opacity duration-150",
            isDragOver ? "opacity-100" : "opacity-0",
          )}
          style={{ ["--tw-ring-color" as string]: ACCENT, backgroundColor: "rgba(10,132,255,0.06)" }}
        />

        {phase === "done" && result ? (
          <ToolResultView
            bytes={result.bytes}
            suggestedName={result.fileName}
            dir={result.defaultDir}
            subtitle={`${result.pages} pages · ${formatBytes(result.afterSize)} · merged from ${result.fileCount} files`}
            onStartOver={startOver}
            onBack={backToEdit}
            startOverLabel="Merge more"
            savedLabel="Merge more"
          />
        ) : phase === "working" ? (
          <WorkingView count={items.length} />
        ) : items.length === 0 ? (
          <EmptyDrop onBrowse={browse} loading={loading} error={error} isDragOver={isDragOver} tool="Merge PDF" action="Browse Files" hint="Two or more PDF documents" />
        ) : (
          <EditView
            items={items}
            setItems={setItems}
            onRemove={removeItem}
            onBrowse={browse}
            onMerge={runMerge}
            totalPages={totalPages}
            totalSize={totalSize}
            loading={loading}
            error={error}
          />
        )}
      </div>
    </div>
  );
}

/* ── edit state ─────────────────────────────────────────────────────────── */

function EditView({
  items,
  setItems,
  onRemove,
  onBrowse,
  onMerge,
  totalPages,
  totalSize,
  loading,
  error,
}: {
  items: MergeItem[];
  setItems: (items: MergeItem[]) => void;
  onRemove: (id: string) => void;
  onBrowse: () => void;
  onMerge: () => void;
  totalPages: number;
  totalSize: number;
  loading: boolean;
  error: string | null;
}) {
  // Grid drag-to-reorder via native HTML5 DnD (works in any direction, unlike a
  // 1-axis list). Items reflow live as you drag over another card.
  const dragId = useRef<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);

  const onDragEnterCard = (targetId: string) => {
    const from = dragId.current;
    if (!from || from === targetId) {
      return;
    }
    const fromIdx = items.findIndex((i) => i.id === from);
    const toIdx = items.findIndex((i) => i.id === targetId);
    if (fromIdx < 0 || toIdx < 0) {
      return;
    }
    const next = items.slice();
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setItems(next);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex-1 overflow-y-auto px-5 py-5">
        <div className="mx-auto flex min-h-full w-full max-w-[600px] flex-col gap-2.5">
          <Text as="h2" variant="large-strong" className="px-1">
            {items.length} PDFs
          </Text>

          {error ? (
            <Callout color="red" icon={<AlertCircleIcon className="size-4" />}>
              {error}
            </Callout>
          ) : null}

          <div className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2">
            {items.map((item, index) => (
              <MergeCard
                key={item.id}
                item={item}
                index={index}
                dragging={dragging === item.id}
                onRemove={() => onRemove(item.id)}
                onDragStart={() => {
                  dragId.current = item.id;
                  setDragging(item.id);
                }}
                onDragEnter={() => onDragEnterCard(item.id)}
                onDragEnd={() => {
                  dragId.current = null;
                  setDragging(null);
                }}
              />
            ))}
          </div>

          <Text variant="small" color="tertiary" className="px-1">
            Drag to reorder · pages are combined in the numbered order.
          </Text>

          {/* Add-more drop zone — fills the remaining space. */}
          <button
            type="button"
            onClick={onBrowse}
            className={cn(ADD_MORE_WELL, "mt-1 min-h-[120px] flex-1")}
          >
            {loading ? (
              <Loader2Icon className="size-5 animate-spin text-secondary" />
            ) : (
              <>
                <Text variant="small" color="secondary">
                  Add more PDFs
                </Text>
                <Text variant="small" color="tertiary">
                  Drop files here, or click
                </Text>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Footer action bar */}
      <div className="shrink-0 border-t border-separator px-5 py-3">
        <div className="mx-auto flex w-full max-w-[600px] items-center justify-between gap-3">
          <Text variant="small" color="tertiary">
            {items.length < 2
              ? "Add at least 2 PDFs"
              : `${items.length} files · ${totalPages} pages · ${formatBytes(totalSize)}`}
          </Text>
          <MacButton variant="accent" disabled={items.length < 2} onClick={onMerge}>
            Merge PDF
          </MacButton>
        </div>
      </div>
    </div>
  );
}

function MergeCard({
  item,
  index,
  dragging,
  onRemove,
  onDragStart,
  onDragEnter,
  onDragEnd,
}: {
  item: MergeItem;
  index: number;
  dragging: boolean;
  onRemove: () => void;
  onDragStart: () => void;
  onDragEnter: () => void;
  onDragEnd: () => void;
}) {
  return (
    <motion.div
      layout
      transition={springSoft}
      draggable
      onDragStart={onDragStart}
      onDragEnter={onDragEnter}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => e.preventDefault()}
      onDragEnd={onDragEnd}
      className={cn(
        "group flex cursor-grab select-none flex-col items-center gap-1 rounded-[8px] p-1.5 outline-none transition-colors hover:bg-control-subtle active:cursor-grabbing",
        dragging && "opacity-40",
      )}
    >
      <div className="relative w-full">
        <img
          src={item.thumbnail}
          alt=""
          draggable={false}
          className="w-full rounded-[4px] bg-white shadow-sm ring-1 ring-black/10"
        />
        {/* Merge-order badge (top-left). */}
        <span
          className="absolute left-1 top-1 flex size-[18px] items-center justify-center rounded-full text-white ring-[1.5px] ring-black/20"
          style={{ backgroundColor: ACCENT, fontSize: 10, fontWeight: 700 }}
        >
          {index + 1}
        </span>
        {/* Remove (top-right) — always visible; not itself draggable. */}
        <button
          type="button"
          aria-label={`Remove ${item.name}`}
          draggable={false}
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="absolute right-1 top-1 flex size-[18px] items-center justify-center rounded-full bg-black/55 text-white ring-1 ring-white/15 transition-colors hover:bg-black/85"
        >
          <XIcon className="size-[11px]" />
        </button>
      </div>
      <Text variant="small" truncate className="max-w-full">
        {item.name}
      </Text>
      <Text variant="small" color="tertiary">
        {item.pageCount} {item.pageCount === 1 ? "page" : "pages"}
      </Text>
    </motion.div>
  );
}

/* ── working state ──────────────────────────────────────────────────────── */

function WorkingView({ count }: { count: number }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3">
      <Loader2Icon className="size-7 animate-spin" style={{ color: ACCENT }} />
      <Text variant="small" color="secondary">
        Merging {count} PDFs…
      </Text>
    </div>
  );
}
