import { useCallback, useState } from "react";
import { Text, SegmentedControl, SegmentedControlItem } from "@glaze/core/components";
import { useFileDrop, type DroppedEntry } from "../../lib/use-file-drop";
import { getPageCount, renderThumbnail, pdfToImages } from "../../lib/pdf-ops";
import { readFiles, getSaveInfo, saveImages, reveal, base64ToUint8Array, pickFiles, pickFolder } from "../../lib/bridge";
import type { ImageFormat } from "../../lib/types";
import { ToolShell, EmptyDrop, FooterBar, FolderResultView, WorkingView, MacButton, PdfPreviewButton } from "./tool-common";

interface Doc {
  bytes: Uint8Array;
  base: string;
  pageCount: number;
  dir: string;
  thumbnail: string;
}
type Phase = "empty" | "ready" | "working" | "done";

export function PdfToJpgPane() {
  const [doc, setDoc] = useState<Doc | null>(null);
  const [format, setFormat] = useState<ImageFormat>("jpeg");
  const [phase, setPhase] = useState<Phase>("empty");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [images, setImages] = useState<Array<{ dataBase64: string; ext: string }>>([]);
  const [savedDir, setSavedDir] = useState<string | null>(null);

  const loadPdf = useCallback(async (entry: { file?: File; path: string }) => {
    const nameForCheck = (entry.path || entry.file?.name || "").toLowerCase();
    if (!nameForCheck.endsWith(".pdf")) {
      setError("PDF to Images needs a PDF file.");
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
      const [pageCount, info, thumbnail] = await Promise.all([
        getPageCount(bytes),
        getSaveInfo(path, "", "jpg"),
        renderThumbnail(bytes, 0, 320),
      ]);
      setDoc({ bytes, base: name.replace(/\.pdf$/i, ""), pageCount, dir: info.dir, thumbnail });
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

  const convert = useCallback(async () => {
    if (!doc) {
      return;
    }
    setPhase("working");
    setProgress(0);
    try {
      const results = await pdfToImages(doc.bytes, { format, scale: 2, quality: 0.92 }, setProgress);
      setImages(results.map((r) => ({ dataBase64: r.dataBase64, ext: r.ext })));
      setSavedDir(null);
      setPhase("done");
    } catch {
      setError("Conversion failed. Please try again.");
      setPhase("ready");
    }
  }, [doc, format]);

  const saveAll = useCallback(async () => {
    if (!doc) {
      return;
    }
    const targetDir = await pickFolder(doc.dir);
    if (!targetDir) {
      return;
    }
    const res = await saveImages({ dir: targetDir, baseName: doc.base, images });
    setSavedDir(res.dir);
  }, [doc, images]);

  const startOver = useCallback(() => {
    setDoc(null);
    setImages([]);
    setSavedDir(null);
    setError(null);
    setProgress(0);
    setPhase("empty");
  }, []);

  // Back returns to the format controls with the PDF still loaded.
  const backToReady = useCallback(() => {
    setError(null);
    setPhase("ready");
  }, []);

  const ext = format === "png" ? "PNGs" : "JPGs";

  return (
    <ToolShell title="PDF to Images" isDragOver={isDragOver} dropHandlers={dropHandlers}>
      {phase === "empty" ? (
        <EmptyDrop onBrowse={browse} loading={loading} error={error} isDragOver={isDragOver} tool="PDF to Images" hint="PDF documents" />
      ) : phase === "working" ? (
        <WorkingView label={`Converting… ${Math.round(progress * 100)}%`} />
      ) : phase === "done" && doc ? (
        <FolderResultView
          count={images.length}
          noun={format === "png" ? "images" : "images"}
          dir={doc.dir}
          savedDir={savedDir}
          onSave={saveAll}
          onReveal={() => savedDir && void reveal(savedDir)}
          onStartOver={startOver}
          onBack={backToReady}
          startOverLabel="Convert another"
          saveLabel="Save as Folder…"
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
            <Text variant="small" color="secondary">
              {doc.pageCount} {doc.pageCount === 1 ? "page" : "pages"} → one image per page
            </Text>
            <div className="flex flex-col items-center gap-2">
              <SegmentedControl value={format} onValueChange={(v) => setFormat(v as ImageFormat)} size="small">
                <SegmentedControlItem value="jpeg">JPG</SegmentedControlItem>
                <SegmentedControlItem value="png">PNG</SegmentedControlItem>
              </SegmentedControl>
              <Text variant="small" color="tertiary">
                {format === "png" ? "Lossless, larger files" : "Smaller files, great for photos"}
              </Text>
            </div>
          </div>
          <FooterBar>
            <Text variant="small" color="tertiary">
              {doc.pageCount} {doc.pageCount === 1 ? "image" : "images"}
            </Text>
            <div className="flex shrink-0 items-center gap-2">
              <PdfPreviewButton bytes={doc.bytes} title="PDF to Images preview" />
              <MacButton variant="accent" onClick={convert}>
                Convert to {ext}
              </MacButton>
            </div>
          </FooterBar>
        </div>
      ) : null}
    </ToolShell>
  );
}
