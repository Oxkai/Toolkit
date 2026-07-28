import { useCallback, useState } from "react";
import { CheckIcon, Loader2Icon, FolderOpenIcon } from "./sf-icons";
import { Text, SegmentedControl, SegmentedControlItem } from "@glaze/core/components";
import { cn } from "@glaze/core/utils";
import { useStepBack } from "./nav";
import { useFileDrop, type DroppedEntry } from "../../lib/use-file-drop";
import { getPageCount, renderAllThumbnails, extractPages, extractSeparate } from "../../lib/pdf-ops";
import {
  readFiles,
  getSaveInfo,
  save,
  reveal,
  base64ToUint8Array,
  uint8ArrayToBase64,
  pickFiles,
} from "../../lib/bridge";
import {
  ToolShell,
  EmptyDrop,
  FooterBar,
  ToolResultView,
  WorkingView,
  ACCENT,
  GREEN,
  MacButton,
} from "./tool-common";

interface Doc {
  name: string;
  base: string;
  path: string | null;
  bytes: Uint8Array;
  pageCount: number;
  dir: string;
  suggested: string;
}
interface PageItem {
  index: number;
  thumbnail: string;
  selected: boolean;
}
type Mode = "combine" | "separate";
type Phase = "empty" | "select" | "working" | "done-combine" | "done-separate";

export function SplitPane() {
  const [doc, setDoc] = useState<Doc | null>(null);
  const [pages, setPages] = useState<PageItem[]>([]);
  const [mode, setMode] = useState<Mode>("combine");
  const [phase, setPhase] = useState<Phase>("empty");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [combineBytes, setCombineBytes] = useState<Uint8Array | null>(null);
  const [combineCount, setCombineCount] = useState(0);
  const [separate, setSeparate] = useState<Array<{ name: string; bytes: Uint8Array }>>([]);
  const [separateSavedDir, setSeparateSavedDir] = useState<string | null>(null);

  const loadPdf = useCallback(async (entry: { file?: File; path: string }) => {
    const nameForCheck = (entry.path || entry.file?.name || "").toLowerCase();
    if (!nameForCheck.endsWith(".pdf")) {
      setError("Split needs a PDF file.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      let bytes: Uint8Array;
      let name: string;
      let path: string | null;
      if (entry.path) {
        const [r] = await readFiles([entry.path]);
        bytes = base64ToUint8Array(r.dataBase64);
        name = r.name;
        path = r.path;
      } else if (entry.file) {
        bytes = new Uint8Array(await entry.file.arrayBuffer());
        name = entry.file.name;
        path = null;
      } else {
        return;
      }
      const pageCount = await getPageCount(bytes);
      const info = await getSaveInfo(path, "_extracted", "pdf");
      setDoc({ name, base: name.replace(/\.pdf$/i, ""), path, bytes, pageCount, dir: info.dir, suggested: info.filename });
      setPages(Array.from({ length: pageCount }, (_, i) => ({ index: i, thumbnail: "", selected: true })));
      setPhase("select");
      void renderAllThumbnails(bytes, 150, (i, url) =>
        setPages((prev) => prev.map((p) => (p.index === i ? { ...p, thumbnail: url } : p))),
      );
    } catch {
      setError("Couldn't read that PDF — it may be corrupted.");
    } finally {
      setLoading(false);
    }
  }, []);

  const onFiles = useCallback((entries: DroppedEntry[]) => void loadPdf(entries[0]), [loadPdf]);
  const { isDragOver, dropHandlers } = useFileDrop(onFiles);
  const browse = useCallback(async () => {
    const paths = await pickFiles();
    if (paths[0]) {
      await loadPdf({ path: paths[0] });
    }
  }, [loadPdf]);

  const selectedIndices = pages.filter((p) => p.selected).map((p) => p.index);
  const allSelected = pages.length > 0 && selectedIndices.length === pages.length;

  const toggle = (index: number) =>
    setPages((prev) => prev.map((p) => (p.index === index ? { ...p, selected: !p.selected } : p)));
  const setAll = (selected: boolean) => setPages((prev) => prev.map((p) => ({ ...p, selected })));

  const runSplit = useCallback(async () => {
    if (!doc || selectedIndices.length === 0) {
      return;
    }
    setPhase("working");
    try {
      if (mode === "combine") {
        const out = await extractPages(doc.bytes, selectedIndices);
        setCombineBytes(out);
        setCombineCount(selectedIndices.length);
        setPhase("done-combine");
      } else {
        const results = await extractSeparate(doc.bytes, selectedIndices);
        setSeparate(results.map((r) => ({ name: `${doc.base}_page_${r.index + 1}.pdf`, bytes: r.bytes })));
        setSeparateSavedDir(null);
        setPhase("done-separate");
      }
    } catch {
      setError("Split failed. Please try again.");
      setPhase("select");
    }
  }, [doc, mode, selectedIndices]);

  const startOver = useCallback(() => {
    setDoc(null);
    setPages([]);
    setCombineBytes(null);
    setSeparate([]);
    setSeparateSavedDir(null);
    setError(null);
    setPhase("empty");
  }, []);

  // Back returns to the page picker with the PDF and selection still loaded.
  const backToSelect = useCallback(() => {
    setError(null);
    setPhase("select");
  }, []);

  const saveSeparate = useCallback(async () => {
    if (!doc) {
      return;
    }
    for (const f of separate) {
      await save({ fullPath: `${doc.dir}/${f.name}`, dataBase64: uint8ArrayToBase64(f.bytes) });
    }
    setSeparateSavedDir(doc.dir);
  }, [doc, separate]);

  return (
    <ToolShell title="Split PDF" isDragOver={isDragOver} dropHandlers={dropHandlers}>
      {phase === "empty" ? (
        <EmptyDrop onBrowse={browse} loading={loading} error={error} isDragOver={isDragOver} tool="Split PDF" hint="PDF documents" />
      ) : phase === "working" ? (
        <WorkingView label="Splitting…" />
      ) : phase === "done-combine" && combineBytes && doc ? (
        <ToolResultView
          bytes={combineBytes}
          suggestedName={doc.suggested}
          dir={doc.dir}
          subtitle={`${combineCount} of ${doc.pageCount} pages extracted`}
          onStartOver={startOver}
          onBack={backToSelect}
          startOverLabel="Split another"
          savedLabel="Split another"
        />
      ) : phase === "done-separate" && doc ? (
        <SeparateDone
          count={separate.length}
          dir={doc.dir}
          savedDir={separateSavedDir}
          onSave={saveSeparate}
          onReveal={() => separateSavedDir && void reveal(separateSavedDir)}
          onStartOver={startOver}
          onBack={backToSelect}
        />
      ) : (
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex items-center justify-between gap-3 px-5 pt-4">
            <SegmentedControl value={mode} onValueChange={(v) => setMode(v as Mode)} size="small">
              <SegmentedControlItem value="combine">Combine into one</SegmentedControlItem>
              <SegmentedControlItem value="separate">Separate files</SegmentedControlItem>
            </SegmentedControl>
            <button type="button" onClick={() => setAll(!allSelected)} className="outline-none">
              <Text variant="small" style={{ color: ACCENT }}>
                {allSelected ? "Deselect all" : "Select all"}
              </Text>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-4">
            <div className="grid grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-3">
              {pages.map((p) => (
                <PageCard key={p.index} page={p} onToggle={() => toggle(p.index)} />
              ))}
            </div>
          </div>

          <FooterBar>
            <Text variant="small" color="tertiary">
              {selectedIndices.length} of {doc?.pageCount ?? 0} pages selected
            </Text>
            <MacButton variant="accent" disabled={selectedIndices.length === 0} onClick={runSplit}>
              {mode === "combine" ? "Extract Pages" : `Split into ${selectedIndices.length} Files`}
            </MacButton>
          </FooterBar>
        </div>
      )}
    </ToolShell>
  );
}

function PageCard({ page, onToggle }: { page: PageItem; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={cn(
        "group flex flex-col items-center gap-1.5 rounded-[8px] p-2 outline-none transition-colors",
        page.selected ? "bg-[color:rgba(10,132,255,0.12)]" : "hover:bg-control-subtle",
      )}
    >
      <div className="relative w-full">
        {page.thumbnail ? (
          <img
            src={page.thumbnail}
            alt=""
            draggable={false}
            className={cn(
              "w-full rounded-[4px] bg-white shadow-sm",
              page.selected ? "ring-2 ring-[#0a84ff]" : "ring-1 ring-black/10",
            )}
          />
        ) : (
          <div className="flex aspect-[3/4] w-full items-center justify-center rounded-[4px] bg-control-subtle">
            <Loader2Icon className="size-4 animate-spin text-tertiary" />
          </div>
        )}
        <span
          className={cn(
            "absolute right-1 top-1 flex size-[18px] items-center justify-center rounded-full border transition-colors",
            page.selected ? "border-transparent" : "border-white/70 bg-black/25",
          )}
          style={page.selected ? { backgroundColor: ACCENT } : undefined}
        >
          {page.selected ? <CheckIcon className="size-3 text-white" strokeWidth={3.5} /> : null}
        </span>
      </div>
      <Text variant="small" color={page.selected ? "primary" : "tertiary"}>
        {page.index + 1}
      </Text>
    </button>
  );
}

function SeparateDone({
  count,
  dir,
  savedDir,
  onSave,
  onReveal,
  onStartOver,
  onBack,
}: {
  count: number;
  dir: string;
  savedDir: string | null;
  onSave: () => void;
  onReveal: () => void;
  onStartOver: () => void;
  onBack: () => void;
}) {
  // Same contract as ToolResultView: Back steps to the page picker, not out of
  // the tool. Without this the arrow fell through to page history entirely.
  useStepBack(true, onBack);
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
            {saved ? `${count} PDFs saved` : `${count} separate PDFs ready`}
          </Text>
          <Text variant="small" color="secondary" truncate className="max-w-[360px]">
            {saved ? `Saved to ${dir}` : `One PDF per page, saved to ${dir}`}
          </Text>
        </div>
      </div>
      <FooterBar>
        <button type="button" onClick={onStartOver} className="shrink-0 outline-none">
          <Text variant="small" color="tertiary" className="hover:text-primary">
            {saved ? "Split another" : "Start over"}
          </Text>
        </button>
        {saved ? (
          <MacButton onClick={onReveal}>
            <FolderOpenIcon className="size-4" />
            Reveal in Finder
          </MacButton>
        ) : (
          <MacButton variant="accent" onClick={onSave}>
            Save {count} Files
          </MacButton>
        )}
      </FooterBar>
    </div>
  );
}
