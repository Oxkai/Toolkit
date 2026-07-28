/**
 * Pure PDF/image processing functions. Everything here runs fully offline in
 * the renderer - no network access, no backend round trip for byte crunching.
 */

import * as pdfjsLib from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { PDFDocument, StandardFonts, rgb, degrees, type PDFImage } from "pdf-lib";
import type { ImageFormat } from "./types";

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(",")[1] ?? "";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function isPngBytes(bytes: Uint8Array): boolean {
  return bytes.length > 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
}

/** Number of pages in a PDF document. */
export async function getPageCount(bytes: Uint8Array): Promise<number> {
  console.log("[pdf-ops:getPageCount]", { byteLength: bytes.length });
  const doc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  try {
    return doc.numPages;
  } finally {
    await doc.destroy();
  }
}

/** Render a single PDF page to a PNG data URL, scaled to targetWidth. */
export async function renderThumbnail(bytes: Uint8Array, pageIndex: number, targetWidth: number): Promise<string> {
  const doc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  try {
    const page = await doc.getPage(pageIndex + 1);
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = targetWidth / baseViewport.width;
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(viewport.width));
    canvas.height = Math.max(1, Math.ceil(viewport.height));
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D context unavailable");
    }
    await page.render({ canvasContext: ctx, viewport }).promise;
    return canvas.toDataURL("image/png");
  } finally {
    await doc.destroy();
  }
}

/**
 * Render every page of a PDF to a PNG data URL (opening the document once).
 * Reports progress per page; far cheaper than calling renderThumbnail per page.
 */
export async function renderAllThumbnails(
  bytes: Uint8Array,
  targetWidth: number,
  onEach?: (index: number, dataUrl: string) => void,
): Promise<string[]> {
  const doc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  try {
    const out: string[] = [];
    for (let i = 0; i < doc.numPages; i++) {
      const page = await doc.getPage(i + 1);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: targetWidth / base.width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("Canvas 2D context unavailable");
      }
      await page.render({ canvasContext: ctx, viewport }).promise;
      const dataUrl = canvas.toDataURL("image/png");
      out.push(dataUrl);
      onEach?.(i, dataUrl);
    }
    return out;
  } finally {
    await doc.destroy();
  }
}

/** Concatenate PDFs in the given order into a single PDF. */
export async function merge(items: Uint8Array[]): Promise<Uint8Array> {
  console.log("[pdf-ops:merge]", { count: items.length });
  const outDoc = await PDFDocument.create();
  for (const bytes of items) {
    const srcDoc = await PDFDocument.load(bytes);
    const copiedPages = await outDoc.copyPages(srcDoc, srcDoc.getPageIndices());
    for (const page of copiedPages) {
      outDoc.addPage(page);
    }
  }
  return outDoc.save();
}

/**
 * Structural repair: reload a malformed/damaged PDF with pdf-lib's recovery
 * options and rewrite a clean, normalized file (rebuilt xref, no object
 * streams). Fixes many "won't open" PDFs; throws if the file is too corrupt to
 * parse at all.
 */
export async function repair(bytes: Uint8Array): Promise<Uint8Array> {
  console.log("[pdf-ops:repair]", { byteLength: bytes.length });
  const doc = await PDFDocument.load(bytes, {
    ignoreEncryption: true,
    throwOnInvalidObject: false,
    updateMetadata: false,
  });
  return doc.save({ useObjectStreams: false });
}

/** Rotate every page by `deg` (added to any existing rotation). */
export async function rotatePdf(bytes: Uint8Array, deg: number): Promise<Uint8Array> {
  console.log("[pdf-ops:rotatePdf]", { deg });
  const doc = await PDFDocument.load(bytes);
  for (const page of doc.getPages()) {
    const current = page.getRotation().angle;
    page.setRotation(degrees(((current + deg) % 360 + 360) % 360));
  }
  return doc.save();
}

export type NumberPosition = "bottom-center" | "bottom-right" | "bottom-left" | "top-center" | "top-right" | "top-left";

/** Stamp page numbers onto every page. */
export async function addPageNumbers(
  bytes: Uint8Array,
  opts: { position: NumberPosition; start: number; fontSize: number; withTotal: boolean },
): Promise<Uint8Array> {
  console.log("[pdf-ops:addPageNumbers]", opts);
  const doc = await PDFDocument.load(bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length;
  const margin = 28;
  pages.forEach((page, i) => {
    const label = opts.withTotal ? `${opts.start + i} / ${opts.start + total - 1}` : `${opts.start + i}`;
    const { width, height } = page.getSize();
    const tw = font.widthOfTextAtSize(label, opts.fontSize);
    const top = opts.position.startsWith("top");
    const y = top ? height - margin - opts.fontSize : margin;
    let x = margin;
    if (opts.position.endsWith("center")) {
      x = (width - tw) / 2;
    } else if (opts.position.endsWith("right")) {
      x = width - margin - tw;
    }
    page.drawText(label, { x, y, size: opts.fontSize, font, color: rgb(0.15, 0.15, 0.15) });
  });
  return doc.save();
}

/** Stamp a repeating/centered text watermark onto every page. */
export async function watermarkText(
  bytes: Uint8Array,
  opts: { text: string; fontSize: number; opacity: number; diagonal: boolean },
): Promise<Uint8Array> {
  console.log("[pdf-ops:watermarkText]", { fontSize: opts.fontSize, opacity: opts.opacity, diagonal: opts.diagonal });
  const doc = await PDFDocument.load(bytes);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    const size = opts.fontSize;
    const tw = font.widthOfTextAtSize(opts.text, size);
    const angle = opts.diagonal ? 45 : 0;
    const rad = (angle * Math.PI) / 180;
    // Center the (rotated) text on the page.
    const cx = width / 2;
    const cy = height / 2;
    const x = cx - (tw / 2) * Math.cos(rad) + (size / 2) * Math.sin(rad);
    const y = cy - (tw / 2) * Math.sin(rad) - (size / 2) * Math.cos(rad);
    page.drawText(opts.text, {
      x,
      y,
      size,
      font,
      color: rgb(0.5, 0.5, 0.5),
      opacity: opts.opacity,
      rotate: degrees(angle),
    });
  }
  return doc.save();
}

/** Crop every page by the given margins (fractions 0–0.45 of width/height). */
export async function cropPdf(
  bytes: Uint8Array,
  margins: { top: number; right: number; bottom: number; left: number },
): Promise<Uint8Array> {
  console.log("[pdf-ops:cropPdf]", margins);
  const doc = await PDFDocument.load(bytes);
  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    const l = width * margins.left;
    const r = width * margins.right;
    const t = height * margins.top;
    const b = height * margins.bottom;
    page.setCropBox(l, b, Math.max(1, width - l - r), Math.max(1, height - t - b));
  }
  return doc.save();
}

/** Build a new PDF containing only the given zero-based page indices, in the given order. */
export async function extractPages(bytes: Uint8Array, zeroBasedIndices: number[]): Promise<Uint8Array> {
  console.log("[pdf-ops:extractPages]", { indices: zeroBasedIndices });
  const srcDoc = await PDFDocument.load(bytes);
  const outDoc = await PDFDocument.create();
  const copiedPages = await outDoc.copyPages(srcDoc, zeroBasedIndices);
  for (const page of copiedPages) {
    outDoc.addPage(page);
  }
  return outDoc.save();
}

export interface OrganizePageSpec {
  index: number;
  rotation: number;
}

/** Build a new PDF from ordered source-page references, with optional per-page rotation. */
export async function organizePages(bytes: Uint8Array, specs: OrganizePageSpec[]): Promise<Uint8Array> {
  console.log("[pdf-ops:organizePages]", { count: specs.length });
  const srcDoc = await PDFDocument.load(bytes);
  const outDoc = await PDFDocument.create();
  for (const spec of specs) {
    const [page] = await outDoc.copyPages(srcDoc, [spec.index]);
    const current = page.getRotation().angle;
    page.setRotation(degrees(((current + spec.rotation) % 360 + 360) % 360));
    outDoc.addPage(page);
  }
  return outDoc.save();
}

/**
 * Split into one single-page PDF per given zero-based page index. Loads the
 * source once and returns a byte payload per page, in the given order.
 */
export async function extractSeparate(
  bytes: Uint8Array,
  zeroBasedIndices: number[],
  onProgress?: (progress: number) => void,
): Promise<Array<{ index: number; bytes: Uint8Array }>> {
  console.log("[pdf-ops:extractSeparate]", { indices: zeroBasedIndices });
  const srcDoc = await PDFDocument.load(bytes);
  const results: Array<{ index: number; bytes: Uint8Array }> = [];
  for (let k = 0; k < zeroBasedIndices.length; k++) {
    const index = zeroBasedIndices[k];
    const outDoc = await PDFDocument.create();
    const [page] = await outDoc.copyPages(srcDoc, [index]);
    outDoc.addPage(page);
    results.push({ index, bytes: await outDoc.save() });
    onProgress?.((k + 1) / zeroBasedIndices.length);
  }
  return results;
}

/**
 * Recompress every page as a JPEG raster at the given quality (0..1) and
 * rebuild a PDF at the original page dimensions.
 */
export async function compress(
  bytes: Uint8Array,
  quality: number,
  onProgress?: (progress: number) => void,
): Promise<Uint8Array> {
  console.log("[pdf-ops:compress]", { quality });
  const srcDoc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  try {
    const outDoc = await PDFDocument.create();
    const numPages = srcDoc.numPages;
    const RASTER_SCALE = 1.5;

    for (let i = 0; i < numPages; i++) {
      const page = await srcDoc.getPage(i + 1);
      const rasterViewport = page.getViewport({ scale: RASTER_SCALE });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.ceil(rasterViewport.width));
      canvas.height = Math.max(1, Math.ceil(rasterViewport.height));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("Canvas 2D context unavailable");
      }
      await page.render({ canvasContext: ctx, viewport: rasterViewport }).promise;

      const jpegBytes = dataUrlToUint8Array(canvas.toDataURL("image/jpeg", quality));
      const jpegImage = await outDoc.embedJpg(jpegBytes);

      const originalViewport = page.getViewport({ scale: 1 });
      const outPage = outDoc.addPage([originalViewport.width, originalViewport.height]);
      outPage.drawImage(jpegImage, {
        x: 0,
        y: 0,
        width: originalViewport.width,
        height: originalViewport.height,
      });

      onProgress?.((i + 1) / numPages);
    }

    return outDoc.save();
  } finally {
    await srcDoc.destroy();
  }
}

/** Render every page of a PDF to a raster image, returning base64 payloads (no data-url prefix). */
export async function pdfToImages(
  bytes: Uint8Array,
  options: { format: ImageFormat; scale: number; quality?: number; pages?: number[] },
  onProgress?: (progress: number) => void,
): Promise<Array<{ dataBase64: string; ext: string; page: number }>> {
  console.log("[pdf-ops:pdfToImages]", { format: options.format, scale: options.scale, pageCount: options.pages?.length });
  const doc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  try {
    const results: Array<{ dataBase64: string; ext: string; page: number }> = [];
    const mimeType = options.format === "png" ? "image/png" : "image/jpeg";
    const ext = options.format === "png" ? "png" : "jpg";
    const jpegQuality = options.quality ?? 0.92;
    const indices =
      options.pages && options.pages.length > 0
        ? options.pages.slice().sort((a, b) => a - b)
        : Array.from({ length: doc.numPages }, (_, i) => i);

    for (let k = 0; k < indices.length; k++) {
      const index = indices[k];
      const page = await doc.getPage(index + 1);
      const viewport = page.getViewport({ scale: options.scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("Canvas 2D context unavailable");
      }
      await page.render({ canvasContext: ctx, viewport }).promise;

      const dataUrl = options.format === "jpeg" ? canvas.toDataURL(mimeType, jpegQuality) : canvas.toDataURL(mimeType);
      const dataBase64 = dataUrl.split(",")[1] ?? "";
      results.push({ dataBase64, ext, page: index });
      onProgress?.((k + 1) / indices.length);
    }

    return results;
  } finally {
    await doc.destroy();
  }
}

/** Build a PDF with one page per image, each page sized to the image's native dimensions. */
export async function imagesToPdf(images: Uint8Array[], names: string[]): Promise<Uint8Array> {
  console.log("[pdf-ops:imagesToPdf]", { count: images.length, names });
  const outDoc = await PDFDocument.create();

  for (let i = 0; i < images.length; i++) {
    const bytes = images[i];
    const name = (names[i] ?? "").toLowerCase();
    let image: PDFImage;

    const looksLikePng = isPngBytes(bytes) || name.endsWith(".png");
    if (looksLikePng) {
      image = await outDoc.embedPng(bytes);
    } else {
      image = await outDoc.embedJpg(bytes);
    }

    const page = outDoc.addPage([image.width, image.height]);
    page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
  }

  return outDoc.save();
}
