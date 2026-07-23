import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { LayersIcon, ScissorsIcon, ShrinkIcon, ImagesIcon, FileStackIcon, ChevronLeftIcon } from "lucide-react";
import { Toolbar, ToolbarContent, ToolbarTitle, ScrollArea, Button, Text } from "@glaze/core/components";

import { ToolGrid } from "../components/ToolGrid";
import { DropZone } from "../components/DropZone";
import { ThumbnailGrid, type GridItem } from "../components/ThumbnailGrid";
import { ActionBar, type ActionBarAction } from "../components/ActionBar";
import { CompressControls } from "../components/CompressControls";
import { SplitControls } from "../components/SplitControls";
import { ConvertControls } from "../components/ConvertControls";
import { ResultView, type ChainSuggestion } from "../components/ResultView";
import { ProgressBar } from "../components/ProgressBar";
import { ErrorState } from "../components/ErrorState";

import {
  getPageCount,
  renderThumbnail,
  merge,
  extractPages,
  extractSeparate,
  compress,
  pdfToImages,
  imagesToPdf,
} from "../lib/pdf-ops";
import {
  readFiles,
  getSaveInfo,
  save,
  saveImages,
  reveal,
  copyToClipboard,
  pickFiles,
  saveAs,
  base64ToUint8Array,
  uint8ArrayToBase64,
  formatBytes,
} from "../lib/bridge";
import type { SplitMode } from "../components/SplitControls";
import type { DroppedEntry } from "../lib/use-file-drop";
import type { ImageFormat, LoadedFile, PageEntry, ResultInfo, ToolId } from "../lib/types";

type Phase = "home" | "empty" | "ready" | "processing" | "done" | "error";

const THUMB_WIDTH = 240;

// Per-tool context shown on the drop screen and in the toolbar title.
const TOOL_META: Record<ToolId, { title: string; dropHint: string; icon: LucideIcon }> = {
  merge: { title: "Merge PDF", dropHint: "Drop the PDFs you want to combine, or click to choose.", icon: LayersIcon },
  split: { title: "Split PDF", dropHint: "Drop a PDF to pick the pages to extract, or click to choose.", icon: ScissorsIcon },
  compress: { title: "Compress PDF", dropHint: "Drop a PDF to shrink, or click to choose.", icon: ShrinkIcon },
  convert: {
    title: "Convert PDF",
    dropHint: "Drop a PDF (→ images) or images (→ PDF), or click to choose.",
    icon: ImagesIcon,
  },
};

// After files arrive, decide whether we can jump straight into the tool the
// user picked from the grid, or fall back to the suggested-action bar.
function resolveActiveTool(intended: ToolId | null, files: LoadedFile[]): ToolId | null {
  if (!intended || files.length === 0) {
    return null;
  }
  const singlePdf = files.length === 1 && files[0].kind === "pdf";
  const allImages = files.every((file) => file.kind === "image");
  const allPdf = files.every((file) => file.kind === "pdf");
  switch (intended) {
    case "merge":
      return allPdf ? "merge" : null;
    case "split":
      return singlePdf ? "split" : null;
    case "compress":
      return singlePdf ? "compress" : null;
    case "convert":
      return singlePdf || allImages ? "convert" : null;
    default:
      return null;
  }
}

/** Parse a 1-based page range string like "1-3, 7, 10" into a set of zero-based indices. */
function parsePageRange(text: string, totalPages: number): Set<number> {
  const set = new Set<number>();
  for (const part of text.split(",")) {
    const token = part.trim();
    if (!token) {
      continue;
    }
    const range = token.match(/^(\d+)\s*-\s*(\d+)$/);
    if (range) {
      let start = parseInt(range[1], 10);
      let end = parseInt(range[2], 10);
      if (start > end) {
        [start, end] = [end, start];
      }
      for (let page = start; page <= end; page++) {
        if (page >= 1 && page <= totalPages) {
          set.add(page - 1);
        }
      }
    } else if (/^\d+$/.test(token)) {
      const page = parseInt(token, 10);
      if (page >= 1 && page <= totalPages) {
        set.add(page - 1);
      }
    }
  }
  return set;
}

async function buildLoadedFile(name: string, path: string | null, size: number, bytes: Uint8Array): Promise<LoadedFile> {
  const isPdf = name.toLowerCase().endsWith(".pdf");
  if (isPdf) {
    const pageCount = await getPageCount(bytes);
    const thumbnail = await renderThumbnail(bytes, 0, THUMB_WIDTH);
    return { id: crypto.randomUUID(), name, path, size, kind: "pdf", bytes, pageCount, thumbnail };
  }
  const isPng = name.toLowerCase().endsWith(".png");
  const mime = isPng ? "image/png" : "image/jpeg";
  const thumbnail = `data:${mime};base64,${uint8ArrayToBase64(bytes)}`;
  return { id: crypto.randomUUID(), name, path, size, kind: "image", bytes, pageCount: 1, thumbnail };
}

export function HomeView() {
  const shouldReduceMotion = useReducedMotion();

  const [phase, setPhase] = useState<Phase>("home");
  const [files, setFiles] = useState<LoadedFile[]>([]);
  const [activeTool, setActiveTool] = useState<ToolId | null>(null);
  const [intendedTool, setIntendedTool] = useState<ToolId | null>(null);

  const [pages, setPages] = useState<PageEntry[]>([]);
  const [splitMode, setSplitMode] = useState<SplitMode>("single");

  const [quality, setQuality] = useState(0.6);
  const [estimatedSize, setEstimatedSize] = useState<number | null>(null);
  const [isEstimating, setIsEstimating] = useState(false);

  const [convertFormat, setConvertFormat] = useState<ImageFormat>("png");
  const [convertScale, setConvertScale] = useState(2);
  const [convertQuality, setConvertQuality] = useState(0.92);

  const [progress, setProgress] = useState<number | null>(null);
  const [processingLabel, setProcessingLabel] = useState("Working…");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<ResultInfo | null>(null);

  const singlePdf = files.length === 1 && files[0].kind === "pdf" ? files[0] : null;
  const allImages = files.length > 0 && files.every((file) => file.kind === "image");
  const allPdf = files.length > 0 && files.every((file) => file.kind === "pdf");

  // ── Ingestion ────────────────────────────────────────────────────────
  const ingestFiles = useCallback(
    async (loaded: LoadedFile[]) => {
      setResult(null);
      setErrorMessage(null);
      setFiles((prev) => {
        const next = [...prev, ...loaded];
        setActiveTool(resolveActiveTool(intendedTool, next));
        return next;
      });
      setPhase("ready");
    },
    [intendedTool],
  );

  // ── Tool grid selection ──────────────────────────────────────────────
  const selectTool = useCallback((tool: ToolId) => {
    console.log("[HomeView:selectTool]", { tool });
    setIntendedTool(tool);
    setFiles([]);
    setPages([]);
    setResult(null);
    setActiveTool(null);
    setErrorMessage(null);
    setPhase("empty");
  }, []);

  const handleDroppedEntries = useCallback(
    async (entries: DroppedEntry[]) => {
      console.log("[HomeView:drop]", { count: entries.length });
      try {
        const loaded = await Promise.all(
          entries.map(async (entry) => {
            const buffer = await entry.file.arrayBuffer();
            return buildLoadedFile(entry.file.name, entry.path || null, entry.file.size, new Uint8Array(buffer));
          }),
        );
        await ingestFiles(loaded);
      } catch (error) {
        console.log("[HomeView:drop] error", { error });
        setErrorMessage("Some of those files couldn't be read. They may be corrupted or an unsupported format.");
        setPhase("error");
      }
    },
    [ingestFiles],
  );

  const handlePick = useCallback(async () => {
    console.log("[HomeView:pick]", {});
    try {
      const paths = await pickFiles();
      if (paths.length === 0) {
        return;
      }
      const results = await readFiles(paths);
      const loaded = await Promise.all(
        results.map((item) => buildLoadedFile(item.name, item.path, item.size, base64ToUint8Array(item.dataBase64))),
      );
      await ingestFiles(loaded);
    } catch (error) {
      console.log("[HomeView:pick] error", { error });
      setErrorMessage("We couldn't open those files. They may be corrupted or an unsupported format.");
      setPhase("error");
    }
  }, [ingestFiles]);

  // ── File-level grid (merge / combine-images order) ──────────────────
  const fileGridItems: GridItem[] = useMemo(
    () =>
      files.map((file) => ({
        id: file.id,
        thumbnail: file.thumbnail,
        label: file.name,
        sublabel: file.kind === "pdf" ? `${file.pageCount} pages` : "Image",
      })),
    [files],
  );

  const handleFileReorder = useCallback((next: GridItem[]) => {
    setFiles((prev) => {
      const byId = new Map(prev.map((file) => [file.id, file]));
      return next.map((item) => byId.get(item.id)).filter((file): file is LoadedFile => Boolean(file));
    });
  }, []);

  const handleRemoveFile = useCallback((id: string) => {
    console.log("[HomeView:removeFile]", { id });
    setFiles((prev) => {
      const next = prev.filter((file) => file.id !== id);
      if (next.length === 0) {
        setActiveTool(null);
        setPhase("empty");
      }
      return next;
    });
  }, []);

  // ── Page-level grid (split + convert PDF→images) ─────────────────────
  useEffect(() => {
    if ((activeTool !== "split" && activeTool !== "convert") || !singlePdf) {
      return;
    }
    let cancelled = false;
    setPages([{ index: 0, thumbnail: singlePdf.thumbnail, included: true }]);
    (async () => {
      for (let i = 1; i < singlePdf.pageCount; i++) {
        if (cancelled) {
          return;
        }
        const thumbnail = await renderThumbnail(singlePdf.bytes, i, THUMB_WIDTH);
        if (cancelled) {
          return;
        }
        setPages((prev) => [...prev, { index: i, thumbnail, included: true }]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeTool, singlePdf]);

  const pageGridItems: GridItem[] = useMemo(
    () =>
      pages.map((page) => ({
        id: String(page.index),
        thumbnail: page.thumbnail,
        label: `Page ${page.index + 1}`,
        selected: page.included,
      })),
    [pages],
  );

  const handlePageReorder = useCallback((next: GridItem[]) => {
    setPages((prev) => {
      const byId = new Map(prev.map((page) => [String(page.index), page]));
      return next.map((item) => byId.get(item.id)).filter((page): page is PageEntry => Boolean(page));
    });
  }, []);

  const handlePageToggle = useCallback((id: string) => {
    setPages((prev) => prev.map((page) => (String(page.index) === id ? { ...page, included: !page.included } : page)));
  }, []);

  const handleSelectAllPages = useCallback(
    () => setPages((prev) => prev.map((page) => ({ ...page, included: true }))),
    [],
  );
  const handleSelectNoPages = useCallback(
    () => setPages((prev) => prev.map((page) => ({ ...page, included: false }))),
    [],
  );
  const handleApplyRange = useCallback((text: string) => {
    console.log("[HomeView:applyRange]", { text });
    setPages((prev) => {
      const set = parsePageRange(text, prev.length);
      if (set.size === 0) {
        return prev;
      }
      return prev.map((page) => ({ ...page, included: set.has(page.index) }));
    });
  }, []);

  const selectedPageCount = pages.filter((page) => page.included).length;

  // ── Compress live estimate ───────────────────────────────────────────
  useEffect(() => {
    if (activeTool !== "compress" || !singlePdf) {
      return;
    }
    setIsEstimating(true);
    const handle = setTimeout(() => {
      compress(singlePdf.bytes, quality)
        .then((bytes) => setEstimatedSize(bytes.length))
        .catch((error: unknown) => console.log("[HomeView:compress-estimate] error", { error }))
        .finally(() => setIsEstimating(false));
    }, 350);
    return () => clearTimeout(handle);
  }, [activeTool, quality, singlePdf]);

  // ── Actions ───────────────────────────────────────────────────────────
  const runMerge = useCallback(async () => {
    console.log("[HomeView:merge] start", { count: files.length });
    setProcessingLabel("Merging…");
    setPhase("processing");
    setProgress(null);
    try {
      const beforeSize = files.reduce((sum, file) => sum + file.size, 0);
      const beforePages = files.reduce((sum, file) => sum + file.pageCount, 0);
      const bytes = await merge(files.map((file) => file.bytes));
      const afterPages = await getPageCount(bytes);
      const saveInfo = await getSaveInfo(files[0].path, "_merged", "pdf");
      const saved = await save({ fullPath: saveInfo.fullPath, dataBase64: uint8ArrayToBase64(bytes) });
      setResult({
        kind: "pdf",
        bytes,
        fileName: saveInfo.filename,
        sourcePath: files[0].path,
        beforeSize,
        afterSize: bytes.length,
        beforePages,
        afterPages,
        savedFullPath: saved.fullPath,
        savedDir: saveInfo.dir,
        toolUsed: "merge",
      });
      setPhase("done");
      console.log("[HomeView:merge] done", { fullPath: saved.fullPath });
    } catch (error) {
      console.log("[HomeView:merge] error", { error });
      setErrorMessage("Couldn't merge these PDFs. Make sure none of them are password-protected or corrupted.");
      setPhase("error");
    }
  }, [files]);

  const runSplit = useCallback(async () => {
    if (!singlePdf) {
      return;
    }
    const indices = pages.filter((page) => page.included).map((page) => page.index);
    console.log("[HomeView:split] start", { indices, splitMode });
    setPhase("processing");
    try {
      if (splitMode === "separate") {
        setProcessingLabel("Splitting into separate files…");
        setProgress(0);
        const parts = await extractSeparate(singlePdf.bytes, indices, (p) => setProgress(p));
        const dirInfo = await getSaveInfo(singlePdf.path, "", "pdf");
        const savedPaths: string[] = [];
        let afterSize = 0;
        for (const part of parts) {
          const info = await getSaveInfo(singlePdf.path, `_page_${part.index + 1}`, "pdf");
          const saved = await save({ fullPath: info.fullPath, dataBase64: uint8ArrayToBase64(part.bytes) });
          savedPaths.push(saved.fullPath);
          afterSize += part.bytes.length;
        }
        setResult({
          kind: "pdf",
          fileName: `${parts.length} pages split into separate files`,
          sourcePath: singlePdf.path,
          beforeSize: singlePdf.size,
          afterSize,
          beforePages: singlePdf.pageCount,
          afterPages: parts.length,
          savedDir: dirInfo.dir,
          savedPaths,
          toolUsed: "split",
        });
        setPhase("done");
        console.log("[HomeView:split] done separate", { savedPaths });
        return;
      }

      setProcessingLabel("Extracting pages…");
      setProgress(null);
      const bytes = await extractPages(singlePdf.bytes, indices);
      const afterPages = await getPageCount(bytes);
      const saveInfo = await getSaveInfo(singlePdf.path, "_extracted", "pdf");
      const saved = await save({ fullPath: saveInfo.fullPath, dataBase64: uint8ArrayToBase64(bytes) });
      setResult({
        kind: "pdf",
        bytes,
        fileName: saveInfo.filename,
        sourcePath: singlePdf.path,
        beforeSize: singlePdf.size,
        afterSize: bytes.length,
        beforePages: singlePdf.pageCount,
        afterPages,
        savedFullPath: saved.fullPath,
        savedDir: saveInfo.dir,
        toolUsed: "split",
      });
      setPhase("done");
      console.log("[HomeView:split] done", { fullPath: saved.fullPath });
    } catch (error) {
      console.log("[HomeView:split] error", { error });
      setErrorMessage("Couldn't extract those pages. Try selecting a different set of pages.");
      setPhase("error");
    }
  }, [singlePdf, pages, splitMode]);

  const runCompress = useCallback(async () => {
    if (!singlePdf) {
      return;
    }
    console.log("[HomeView:compress] start", { quality });
    setProcessingLabel("Compressing…");
    setPhase("processing");
    setProgress(0);
    try {
      const bytes = await compress(singlePdf.bytes, quality, (p) => setProgress(p));
      const saveInfo = await getSaveInfo(singlePdf.path, "_compressed", "pdf");
      const saved = await save({ fullPath: saveInfo.fullPath, dataBase64: uint8ArrayToBase64(bytes) });
      setResult({
        kind: "pdf",
        bytes,
        fileName: saveInfo.filename,
        sourcePath: singlePdf.path,
        beforeSize: singlePdf.size,
        afterSize: bytes.length,
        beforePages: singlePdf.pageCount,
        afterPages: singlePdf.pageCount,
        savedFullPath: saved.fullPath,
        savedDir: saveInfo.dir,
        toolUsed: "compress",
      });
      setPhase("done");
      console.log("[HomeView:compress] done", { fullPath: saved.fullPath });
    } catch (error) {
      console.log("[HomeView:compress] error", { error });
      setErrorMessage("Couldn't compress this PDF.");
      setPhase("error");
    }
  }, [singlePdf, quality]);

  const runCompressEachBatch = useCallback(async () => {
    console.log("[HomeView:compress-batch] start", { count: files.length });
    setProcessingLabel("Compressing each PDF…");
    setPhase("processing");
    setProgress(0);
    try {
      const beforeSize = files.reduce((sum, file) => sum + file.size, 0);
      const beforePages = files.reduce((sum, file) => sum + file.pageCount, 0);
      const savedPaths: string[] = [];
      let afterSize = 0;
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const bytes = await compress(file.bytes, 0.6);
        afterSize += bytes.length;
        const saveInfo = await getSaveInfo(file.path, "_compressed", "pdf");
        const saved = await save({ fullPath: saveInfo.fullPath, dataBase64: uint8ArrayToBase64(bytes) });
        savedPaths.push(saved.fullPath);
        setProgress((i + 1) / files.length);
      }
      setResult({
        kind: "pdf",
        fileName: `${files.length} PDFs compressed`,
        sourcePath: files[0].path,
        beforeSize,
        afterSize,
        beforePages,
        afterPages: beforePages,
        savedFullPath: savedPaths[0],
        savedDir: savedPaths[0]?.slice(0, savedPaths[0].lastIndexOf("/")),
        savedPaths,
        toolUsed: "compress",
      });
      setPhase("done");
      console.log("[HomeView:compress-batch] done", { savedPaths });
    } catch (error) {
      console.log("[HomeView:compress-batch] error", { error });
      setErrorMessage("Couldn't compress those PDFs.");
      setPhase("error");
    }
  }, [files]);

  const runConvert = useCallback(async () => {
    console.log("[HomeView:convert] start", { convertFormat, convertScale, count: files.length });
    setProcessingLabel(singlePdf ? "Converting to images…" : "Combining into a PDF…");
    setPhase("processing");
    setProgress(0);
    try {
      if (singlePdf) {
        const selectedIndices = pages.filter((page) => page.included).map((page) => page.index);
        const images = await pdfToImages(
          singlePdf.bytes,
          { format: convertFormat, scale: convertScale, quality: convertQuality, pages: selectedIndices },
          (p) => setProgress(p),
        );
        const saveInfo = await getSaveInfo(singlePdf.path, "", "pdf");
        const baseName = saveInfo.filename.replace(/\.pdf$/i, "");
        const saved = await saveImages({ dir: saveInfo.dir, baseName, images });
        const afterSize = images.reduce((sum, image) => sum + base64ToUint8Array(image.dataBase64).length, 0);
        setResult({
          kind: "images",
          imageFiles: images,
          fileName: `${baseName} (${images.length} images)`,
          sourcePath: singlePdf.path,
          beforeSize: singlePdf.size,
          afterSize,
          beforePages: singlePdf.pageCount,
          afterPages: images.length,
          savedDir: saved.dir,
          savedPaths: saved.paths,
          toolUsed: "convert",
        });
      } else {
        const beforeSize = files.reduce((sum, file) => sum + file.size, 0);
        const bytes = await imagesToPdf(files.map((file) => file.bytes), files.map((file) => file.name));
        const saveInfo = await getSaveInfo(files[0].path, "_combined", "pdf");
        const saved = await save({ fullPath: saveInfo.fullPath, dataBase64: uint8ArrayToBase64(bytes) });
        setResult({
          kind: "pdf",
          bytes,
          fileName: saveInfo.filename,
          sourcePath: files[0].path,
          beforeSize,
          afterSize: bytes.length,
          beforePages: files.length,
          afterPages: files.length,
          savedFullPath: saved.fullPath,
          savedDir: saveInfo.dir,
          toolUsed: "convert",
        });
      }
      setPhase("done");
      console.log("[HomeView:convert] done", {});
    } catch (error) {
      console.log("[HomeView:convert] error", { error });
      setErrorMessage("Couldn't convert those files.");
      setPhase("error");
    }
  }, [files, singlePdf, pages, convertFormat, convertScale, convertQuality]);

  // ── Save flow (result actions) ───────────────────────────────────────
  const resultPrimaryPath = result?.savedFullPath ?? result?.savedPaths?.[0] ?? null;

  const handleReveal = useCallback(() => {
    if (!resultPrimaryPath) {
      return;
    }
    void reveal(resultPrimaryPath);
  }, [resultPrimaryPath]);

  const handleCopy = useCallback(() => {
    if (!resultPrimaryPath) {
      return;
    }
    void copyToClipboard(resultPrimaryPath);
  }, [resultPrimaryPath]);

  const handleSaveAs = useCallback(async () => {
    if (!result || !result.bytes) {
      return;
    }
    const defaultPath = result.savedFullPath ?? `${result.savedDir ?? ""}/${result.fileName}`;
    const target = await saveAs(defaultPath);
    if (!target) {
      return;
    }
    const saved = await save({ fullPath: target, dataBase64: uint8ArrayToBase64(result.bytes) });
    setResult((prev) =>
      prev
        ? { ...prev, savedFullPath: saved.fullPath, savedDir: saved.fullPath.slice(0, saved.fullPath.lastIndexOf("/")) }
        : prev,
    );
  }, [result]);

  // ── The chain ─────────────────────────────────────────────────────────
  const continueWithResultAs = useCallback(
    async (nextTool: ToolId) => {
      if (!result || !result.bytes) {
        return;
      }
      console.log("[HomeView:chain]", { nextTool });
      const thumbnail = await renderThumbnail(result.bytes, 0, THUMB_WIDTH);
      const chained: LoadedFile = {
        id: crypto.randomUUID(),
        name: result.fileName,
        path: result.savedFullPath ?? null,
        size: result.afterSize,
        kind: "pdf",
        bytes: result.bytes,
        pageCount: result.afterPages,
        thumbnail,
      };
      setFiles([chained]);
      setResult(null);
      setActiveTool(nextTool);
      setQuality(0.6);
      setEstimatedSize(null);
      setPhase("ready");
    },
    [result],
  );

  const chainSuggestions: ChainSuggestion[] = useMemo(() => {
    if (!result || result.kind !== "pdf" || !result.bytes) {
      return [];
    }
    const suggestions: ChainSuggestion[] = [];
    if (result.toolUsed !== "compress") {
      suggestions.push({ id: "compress", label: "Compress this too?", onClick: () => continueWithResultAs("compress") });
    }
    if (result.toolUsed !== "split") {
      suggestions.push({ id: "split", label: "Split this?", onClick: () => continueWithResultAs("split") });
    }
    return suggestions;
  }, [result, continueWithResultAs]);

  const resetAll = useCallback(() => {
    console.log("[HomeView:reset]", {});
    setFiles([]);
    setPages([]);
    setResult(null);
    setActiveTool(null);
    setIntendedTool(null);
    setErrorMessage(null);
    setProgress(null);
    setEstimatedSize(null);
    setQuality(0.6);
    setSplitMode("single");
    setConvertQuality(0.92);
    setPhase("home");
  }, []);

  const handleRetry = useCallback(() => {
    setErrorMessage(null);
    setPhase(files.length > 0 ? "ready" : "home");
  }, [files.length]);

  // ── Suggested action(s) ──────────────────────────────────────────────
  const actionBarConfig = useMemo((): { prompt: string; primaryId?: string; actions: ActionBarAction[] } | null => {
    if (files.length === 0) {
      return null;
    }
    if (allPdf && files.length >= 2) {
      return {
        prompt: `Merge these ${files.length} PDFs?`,
        primaryId: "merge",
        actions: [
          { id: "merge", label: "Merge", icon: <LayersIcon className="size-4" />, onClick: () => setActiveTool("merge") },
          {
            id: "compress-batch",
            label: "Compress each",
            icon: <ShrinkIcon className="size-4" />,
            onClick: () => void runCompressEachBatch(),
          },
        ],
      };
    }
    if (singlePdf) {
      return {
        prompt: "What would you like to do?",
        actions: [
          { id: "split", label: "Split", icon: <ScissorsIcon className="size-4" />, onClick: () => setActiveTool("split") },
          { id: "compress", label: "Compress", icon: <ShrinkIcon className="size-4" />, onClick: () => setActiveTool("compress") },
          { id: "convert", label: "Convert", icon: <ImagesIcon className="size-4" />, onClick: () => setActiveTool("convert") },
        ],
      };
    }
    if (allImages) {
      return {
        prompt: files.length > 1 ? `Combine these ${files.length} images into a PDF?` : "Combine into a PDF?",
        primaryId: "convert",
        actions: [
          { id: "convert", label: "Combine into PDF", icon: <FileStackIcon className="size-4" />, onClick: () => setActiveTool("convert") },
        ],
      };
    }
    return { prompt: "Mixed files aren't supported yet — try dropping just PDFs, or just images.", actions: [] };
  }, [files.length, allPdf, allImages, singlePdf, runCompressEachBatch]);

  const fadeTransition = shouldReduceMotion ? { duration: 0 } : { duration: 0.22, ease: "easeOut" as const };

  const currentToolId = activeTool ?? intendedTool;
  const headerTitle = currentToolId ? TOOL_META[currentToolId].title : "PDF Toolkit";
  const dropMeta = intendedTool ? TOOL_META[intendedTool] : null;

  const showPageGrid = (activeTool === "split" || activeTool === "convert") && Boolean(singlePdf);
  const mergeTotalPages = files.reduce((sum, file) => sum + file.pageCount, 0);
  const mergeTotalSize = files.reduce((sum, file) => sum + file.size, 0);

  return (
    <div className="flex h-full flex-col">
      <Toolbar>
        <ToolbarContent>
          {phase !== "home" ? (
            <Button variant="transparent" onClick={resetAll} aria-label="Back to tools" className="-ml-2 gap-1">
              <ChevronLeftIcon className="size-4" />
              Tools
            </Button>
          ) : null}
          <ToolbarTitle>{headerTitle}</ToolbarTitle>
        </ToolbarContent>
      </Toolbar>

      <div className="flex-1 overflow-hidden">
        <AnimatePresence mode="wait">
          {phase === "home" ? (
            <motion.div
              key="home"
              className="h-full"
              initial={shouldReduceMotion ? undefined : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0 }}
              transition={fadeTransition}
            >
              <ToolGrid onSelect={selectTool} onFiles={handleDroppedEntries} />
            </motion.div>
          ) : null}

          {phase === "empty" ? (
            <motion.div
              key="empty"
              className="h-full"
              initial={shouldReduceMotion ? undefined : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0 }}
              transition={fadeTransition}
            >
              <DropZone
                onFiles={handleDroppedEntries}
                onPick={handlePick}
                title={dropMeta?.title}
                description={dropMeta?.dropHint}
                icon={dropMeta?.icon}
                ariaLabel={dropMeta ? `${dropMeta.title}: ${dropMeta.dropHint}` : undefined}
              />
            </motion.div>
          ) : null}

          {phase === "error" ? (
            <motion.div
              key="error"
              className="flex h-full items-center justify-center p-8"
              initial={shouldReduceMotion ? undefined : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0 }}
              transition={fadeTransition}
            >
              <ErrorState message={errorMessage ?? "Something went wrong."} onRetry={handleRetry} onStartOver={resetAll} />
            </motion.div>
          ) : null}

          {phase === "processing" ? (
            <motion.div
              key="processing"
              className="flex h-full items-center justify-center p-8"
              initial={shouldReduceMotion ? undefined : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0 }}
              transition={fadeTransition}
            >
              <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-card bg-well p-8">
                <Text variant="strong">{processingLabel}</Text>
                {progress != null ? (
                  <ProgressBar progress={progress} label={processingLabel} />
                ) : (
                  <Text variant="small" color="secondary">
                    This will just take a moment.
                  </Text>
                )}
              </div>
            </motion.div>
          ) : null}

          {phase === "done" && result ? (
            <motion.div
              key="done"
              className="flex h-full items-center justify-center overflow-auto p-8"
              initial={shouldReduceMotion ? undefined : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0 }}
              transition={fadeTransition}
            >
              <div className="w-full max-w-lg">
                <ResultView
                  result={result}
                  onReveal={handleReveal}
                  onCopy={handleCopy}
                  onSaveAs={handleSaveAs}
                  chainSuggestions={chainSuggestions}
                  onFinish={resetAll}
                />
              </div>
            </motion.div>
          ) : null}

          {phase === "ready" ? (
            <motion.div
              key="ready"
              className="h-full"
              initial={shouldReduceMotion ? undefined : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0 }}
              transition={fadeTransition}
            >
              <ScrollArea className="h-full">
                <div className="flex flex-col gap-6 p-6">
                  {showPageGrid ? (
                    <ThumbnailGrid
                      items={pageGridItems}
                      onReorder={handlePageReorder}
                      selectable
                      onToggle={handlePageToggle}
                      ariaLabel="Pages"
                    />
                  ) : (
                    <ThumbnailGrid
                      items={fileGridItems}
                      onReorder={handleFileReorder}
                      reorderable={files.length > 1}
                      onRemove={files.length > 1 ? handleRemoveFile : undefined}
                      ariaLabel="Files"
                    />
                  )}

                  {activeTool === null && actionBarConfig ? (
                    <ActionBar prompt={actionBarConfig.prompt} actions={actionBarConfig.actions} primaryId={actionBarConfig.primaryId} />
                  ) : null}

                  {activeTool === "merge" ? (
                    <div className="flex w-full flex-wrap items-center justify-between gap-3 rounded-card bg-well p-4">
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <Text variant="strong">Merge {files.length} files</Text>
                        <Text variant="small" color="secondary">
                          {mergeTotalPages} pages · {formatBytes(mergeTotalSize)} · drag to reorder, × to remove
                        </Text>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button variant="filled" onClick={() => void handlePick()} aria-label="Add more files">
                          Add Files
                        </Button>
                        <Button variant="filled" onClick={() => setActiveTool(null)} aria-label="Cancel merge">
                          Cancel
                        </Button>
                        <Button
                          variant="accent"
                          onClick={() => void runMerge()}
                          disabled={files.length < 2}
                          aria-label="Merge PDFs now"
                        >
                          Merge Now
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  {activeTool === "split" && singlePdf ? (
                    <SplitControls
                      totalPages={singlePdf.pageCount}
                      selectedCount={selectedPageCount}
                      mode={splitMode}
                      onModeChange={setSplitMode}
                      onSelectAll={handleSelectAllPages}
                      onSelectNone={handleSelectNoPages}
                      onApplyRange={handleApplyRange}
                      onExtract={() => void runSplit()}
                      onCancel={() => setActiveTool(null)}
                    />
                  ) : null}

                  {activeTool === "compress" && singlePdf ? (
                    <CompressControls
                      quality={quality}
                      onQualityChange={setQuality}
                      originalSize={singlePdf.size}
                      estimatedSize={estimatedSize}
                      isEstimating={isEstimating}
                      onApply={() => void runCompress()}
                      onCancel={() => setActiveTool(null)}
                    />
                  ) : null}

                  {activeTool === "convert" ? (
                    <ConvertControls
                      mode={singlePdf ? "pdfToImages" : "imagesToPdf"}
                      format={convertFormat}
                      onFormatChange={setConvertFormat}
                      scale={convertScale}
                      onScaleChange={setConvertScale}
                      quality={convertQuality}
                      onQualityChange={setConvertQuality}
                      totalPages={singlePdf ? singlePdf.pageCount : files.length}
                      selectedCount={singlePdf ? selectedPageCount : files.length}
                      onSelectAll={handleSelectAllPages}
                      onSelectNone={handleSelectNoPages}
                      onConvert={() => void runConvert()}
                      onCancel={() => setActiveTool(null)}
                    />
                  ) : null}
                </div>
              </ScrollArea>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  );
}
