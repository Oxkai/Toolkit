import { useCallback, useState } from "react";
import PptxGenJS from "pptxgenjs";
import { CheckIcon, FolderOpenIcon, DownloadIcon } from "./sf-icons";
import { Text } from "@glaze/core/components";
import { pdfToImages } from "../../lib/pdf-ops";
import { save, saveAs, reveal } from "../../lib/bridge";
import { useStepBack } from "./nav";
import { useSinglePdf, ToolShell, EmptyDrop, FooterBar, WorkingView, GREEN, MacButton, PdfPreviewButton } from "./tool-common";

function dirname(filePath: string): string {
  const normalized = filePath.replace(/\/+$/, "");
  const index = normalized.lastIndexOf("/");
  return index > 0 ? normalized.slice(0, index) : normalized;
}

interface Out {
  base64: string;
  name: string;
  dir: string;
  slides: number;
}

export function PdfToPptxPane() {
  const { doc, loading, error, isDragOver, dropHandlers, browse, reset } = useSinglePdf("_slides");
  const [phase, setPhase] = useState<"idle" | "working" | "done">("idle");
  const [progress, setProgress] = useState(0);
  const [out, setOut] = useState<Out | null>(null);
  const [savedPath, setSavedPath] = useState<string | null>(null);

  const convert = useCallback(async () => {
    if (!doc) {
      return;
    }
    setPhase("working");
    setProgress(0);
    try {
      const images = await pdfToImages(doc.bytes, { format: "png", scale: 2 }, setProgress);
      const pptx = new PptxGenJS();
      pptx.defineLayout({ name: "PDFPAGE", width: 8.5, height: 11 });
      pptx.layout = "PDFPAGE";
      for (const img of images) {
        pptx.addSlide().addImage({ data: `image/png;base64,${img.dataBase64}`, x: 0, y: 0, w: "100%", h: "100%" });
      }
      const base64 = (await pptx.write({ outputType: "base64" })) as string;
      setOut({ base64, name: `${doc.name.replace(/\.pdf$/i, "")}.pptx`, dir: doc.dir, slides: images.length });
      setSavedPath(null);
      setPhase("done");
    } catch {
      setPhase("idle");
    }
  }, [doc]);

  const startOver = useCallback(() => {
    reset();
    setOut(null);
    setSavedPath(null);
    setProgress(0);
    setPhase("idle");
  }, [reset]);

  // This pane builds its own result screen, so it wires Back itself: one step
  // to the convert screen with the PDF still loaded.
  const backToIdle = useCallback(() => setPhase("idle"), []);
  useStepBack(phase === "done", backToIdle);

  const quickSave = useCallback(async () => {
    if (!out) {
      return;
    }
    const s = await save({ fullPath: `${out.dir}/${out.name}`, dataBase64: out.base64 });
    setSavedPath(s.fullPath);
  }, [out]);
  const exportAs = useCallback(async () => {
    if (!out) {
      return;
    }
    const chosen = await saveAs(`${out.dir}/${out.name}`);
    if (chosen) {
      const s = await save({ fullPath: chosen, dataBase64: out.base64 });
      setSavedPath(s.fullPath);
    }
  }, [out]);

  return (
    <ToolShell title="PDF to PowerPoint" isDragOver={isDragOver} dropHandlers={dropHandlers}>
      {phase === "working" ? (
        <WorkingView label={`Building slides… ${Math.round(progress * 100)}%`} />
      ) : phase === "done" && out ? (
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
            <span
              className="flex size-[52px] items-center justify-center rounded-full"
              style={{ backgroundColor: savedPath ? GREEN : "#ff9500" }}
            >
              {savedPath ? (
                <CheckIcon className="size-6 text-white" strokeWidth={2.5} />
              ) : (
                <DownloadIcon className="size-6 text-white" strokeWidth={2} />
              )}
            </span>
            <div className="flex flex-col items-center gap-1">
              <Text as="h2" variant="large-strong">
                {out.slides} {out.slides === 1 ? "slide" : "slides"} ready
              </Text>
              <Text variant="small" color="secondary" truncate className="max-w-[360px]">
                {savedPath ? `Saved to ${dirname(savedPath)}` : `${out.name} · one slide per page`}
              </Text>
            </div>
          </div>
          <FooterBar>
            <button type="button" onClick={startOver} className="shrink-0 outline-none">
              <Text variant="small" color="tertiary" className="hover:text-primary">
                Convert another
              </Text>
            </button>
            {savedPath ? (
              <MacButton onClick={() => void reveal(savedPath)}>
                <FolderOpenIcon className="size-4" />
                Reveal in Finder
              </MacButton>
            ) : (
              <div className="flex items-center gap-2">
                <MacButton onClick={quickSave}>Save</MacButton>
                <MacButton variant="accent" onClick={exportAs}>
                  <DownloadIcon className="size-4" />
                  Save As…
                </MacButton>
              </div>
            )}
          </FooterBar>
        </div>
      ) : doc ? (
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex flex-1 flex-col items-center justify-center gap-5 px-8 text-center">
            <img
              src={doc.thumbnail}
              alt=""
              className="w-[130px] rounded-[8px] bg-white shadow-[var(--sc-shadow-preview)] ring-1 ring-black/20"
              draggable={false}
            />
            <Text variant="small" color="secondary">
              {doc.pageCount} {doc.pageCount === 1 ? "page" : "pages"} → one slide each
            </Text>
          </div>
          <FooterBar>
            <Text variant="small" color="tertiary">
              {doc.pageCount} slides
            </Text>
            <div className="flex shrink-0 items-center gap-2">
              <PdfPreviewButton bytes={doc.bytes} title={doc.name} />
              <MacButton variant="accent" onClick={convert}>
                Create PowerPoint
              </MacButton>
            </div>
          </FooterBar>
        </div>
      ) : (
        <EmptyDrop onBrowse={browse} loading={loading} error={error} isDragOver={isDragOver} tool="PDF to PowerPoint" hint="PDF documents" />
      )}
    </ToolShell>
  );
}
