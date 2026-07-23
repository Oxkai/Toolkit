/**
 * Pure PDF/image processing functions. Everything here runs fully offline in
 * the renderer - no network access, no backend round trip for byte crunching.
 */

import * as pdfjsLib from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { PDFDocument, type PDFImage } from "pdf-lib";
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
