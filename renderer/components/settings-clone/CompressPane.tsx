import { useCallback, useState } from "react";
import { Loader2Icon } from "./sf-icons";
import { Text, SegmentedControl, SegmentedControlItem } from "@glaze/core/components";
import { useFileDrop, type DroppedEntry } from "../../lib/use-file-drop";
import { getPageCount, renderThumbnail, compress } from "../../lib/pdf-ops";
import { readFiles, getSaveInfo, base64ToUint8Array, pickFiles, formatBytes } from "../../lib/bridge";
import { ToolShell, EmptyDrop, FooterBar, ToolResultView, WorkingView, MacButton, PdfPreviewButton } from "./tool-common";

const LEVELS = [
  { id: "extreme", label: "Extreme", quality: 0.4, hint: "Smallest file, softer quality" },
  { id: "recommended", label: "Recommended", quality: 0.62, hint: "Best balance of size and quality" },
  { id: "less", label: "Less", quality: 0.85, hint: "Highest quality, larger file" },
] as const;

interface Doc {
  bytes: Uint8Array;
  name: string;
  size: number;
  pageCount: number;
  dir: string;
  suggested: string;
  thumbnail: string;
}
type Phase = "empty" | "ready" | "working" | "done";

export function CompressPane() {
  const [doc, setDoc] = useState<Doc | null>(null);
  const [level, setLevel] = useState<string>("recommended");
  const [phase, setPhase] = useState<Phase>("empty");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [out, setOut] = useState<Uint8Array | null>(null);

  const loadPdf = useCallback(async (entry: { file?: File; path: string }) => {
    const nameForCheck = (entry.path || entry.file?.name || "").toLowerCase();
    if (!nameForCheck.endsWith(".pdf")) {
      setError("Compress needs a PDF file.");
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
        getSaveInfo(path, "_compressed", "pdf"),
        renderThumbnail(bytes, 0, 320),
      ]);
      setDoc({ bytes, name, size, pageCount, dir: info.dir, suggested: info.filename, thumbnail });
      setPhase("ready");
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

  const runCompress = useCallback(async () => {
    if (!doc) {
      return;
    }
    const quality = LEVELS.find((l) => l.id === level)?.quality ?? 0.62;
    setPhase("working");
    setProgress(0);
    try {
      const bytes = await compress(doc.bytes, quality, setProgress);
      setOut(bytes);
      setPhase("done");
    } catch {
      setError("Compression failed. Please try again.");
      setPhase("ready");
    }
  }, [doc, level]);

  const startOver = useCallback(() => {
    setDoc(null);
    setOut(null);
    setError(null);
    setProgress(0);
    setPhase("empty");
  }, []);

  // Back returns to the quality controls with the PDF still loaded.
  const backToReady = useCallback(() => {
    setError(null);
    setPhase("ready");
  }, []);

  const subtitle = (() => {
    if (!doc || !out) {
      return "";
    }
    const pct = Math.round((1 - out.length / doc.size) * 100);
    const change = pct > 0 ? `${pct}% smaller` : "already optimized";
    return `${formatBytes(doc.size)} → ${formatBytes(out.length)} · ${change}`;
  })();

  return (
    <ToolShell title="Compress PDF" isDragOver={isDragOver} dropHandlers={dropHandlers}>
      {phase === "empty" ? (
        <EmptyDrop onBrowse={browse} loading={loading} error={error} isDragOver={isDragOver} tool="Compress PDF" hint="PDF documents" />
      ) : phase === "working" ? (
        <WorkingView label={`Compressing… ${Math.round(progress * 100)}%`} />
      ) : phase === "done" && out && doc ? (
        <ToolResultView
          bytes={out}
          suggestedName={doc.suggested}
          dir={doc.dir}
          subtitle={subtitle}
          onStartOver={startOver}
          onBack={backToReady}
          startOverLabel="Compress another"
          savedLabel="Compress another"
          allowCompress={false}
        />
      ) : doc ? (
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex flex-1 flex-col items-center justify-center gap-5 px-8">
            <img
              src={doc.thumbnail}
              alt=""
              className="w-[130px] rounded-[8px] bg-white shadow-[var(--sc-shadow-preview)] ring-1 ring-black/20"
              draggable={false}
            />
            <div className="flex flex-col items-center gap-1 text-center">
              <Text as="h2" variant="large-strong" truncate className="max-w-[340px]">
                {doc.name}
              </Text>
              <Text variant="small" color="secondary">
                {doc.pageCount} pages · {formatBytes(doc.size)}
              </Text>
            </div>

            <div className="flex flex-col items-center gap-2">
              <SegmentedControl value={level} onValueChange={setLevel} size="small">
                {LEVELS.map((l) => (
                  <SegmentedControlItem key={l.id} value={l.id}>
                    {l.label}
                  </SegmentedControlItem>
                ))}
              </SegmentedControl>
              <Text variant="small" color="tertiary">
                {LEVELS.find((l) => l.id === level)?.hint}
              </Text>
            </div>
          </div>

          <FooterBar>
            <Text variant="small" color="tertiary">
              Original · {formatBytes(doc.size)}
            </Text>
            <div className="flex shrink-0 items-center gap-2">
              <PdfPreviewButton bytes={doc.bytes} title={doc.name} />
              <MacButton variant="accent" onClick={runCompress}>
                Compress PDF
              </MacButton>
            </div>
          </FooterBar>
        </div>
      ) : (
        <div className="flex h-full items-center justify-center">
          <Loader2Icon className="size-5 animate-spin text-tertiary" />
        </div>
      )}
    </ToolShell>
  );
}
