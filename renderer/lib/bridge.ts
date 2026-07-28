/**
 * Typed wrappers over window.glazeAPI for the PDF Toolkit backend channels.
 */

export interface ReadFilesResultItem {
  path: string;
  name: string;
  size: number;
  dataBase64: string;
}

export interface SaveInfoResult {
  dir: string;
  filename: string;
  fullPath: string;
}

export interface SaveResult {
  fullPath: string;
}

export interface SaveImagesResult {
  dir: string;
  paths: string[];
}

function invoke<T>(channel: string, payload?: unknown): Promise<T> {
  return window.glazeAPI.glaze.ipc.invoke<T>(channel, payload);
}

export async function readFiles(paths: string[]): Promise<ReadFilesResultItem[]> {
  console.log("[bridge:pdf:readFiles]", { paths });
  return invoke<ReadFilesResultItem[]>("pdf:readFiles", { paths });
}

export async function getSaveInfo(sourcePath: string | null, suffix: string, ext: string): Promise<SaveInfoResult> {
  console.log("[bridge:pdf:getSaveInfo]", { sourcePath, suffix, ext });
  return invoke<SaveInfoResult>("pdf:getSaveInfo", { sourcePath, suffix, ext });
}

export async function save(params: {
  fullPath?: string;
  dir?: string;
  filename?: string;
  dataBase64: string;
}): Promise<SaveResult> {
  console.log("[bridge:pdf:save]", { hasFullPath: Boolean(params.fullPath) });
  return invoke<SaveResult>("pdf:save", params);
}

export async function saveImages(params: {
  dir: string;
  baseName: string;
  images: Array<{ dataBase64: string; ext: string }>;
}): Promise<SaveImagesResult> {
  console.log("[bridge:pdf:saveImages]", { count: params.images.length });
  return invoke<SaveImagesResult>("pdf:saveImages", params);
}

export async function htmlToPdf(url: string): Promise<{ dataBase64: string }> {
  console.log("[bridge:pdf:htmlToPdf]", { url });
  return invoke<{ dataBase64: string }>("pdf:htmlToPdf", { url });
}

export async function htmlContentToPdf(html: string): Promise<{ dataBase64: string }> {
  console.log("[bridge:pdf:htmlContentToPdf]", { length: html.length });
  return invoke<{ dataBase64: string }>("pdf:htmlContentToPdf", { html });
}

export async function protectPdf(dataBase64: string, password: string): Promise<{ dataBase64: string }> {
  console.log("[bridge:pdf:protect]");
  return invoke<{ dataBase64: string }>("pdf:protect", { dataBase64, password });
}

export async function unlockPdf(dataBase64: string, password: string): Promise<{ dataBase64: string }> {
  console.log("[bridge:pdf:unlock]");
  return invoke<{ dataBase64: string }>("pdf:unlock", { dataBase64, password });
}

export async function reveal(path: string): Promise<{ ok: boolean }> {
  console.log("[bridge:pdf:reveal]", { path });
  return invoke<{ ok: boolean }>("pdf:reveal", { path });
}

export async function copyToClipboard(path: string): Promise<{ mode: string }> {
  console.log("[bridge:pdf:copyToClipboard]", { path });
  return invoke<{ mode: string }>("pdf:copyToClipboard", { path });
}

/* ── Video Toolkit (ffmpeg, filesystem-path based) ───────────────────────── */

export interface VideoInfo {
  name: string;
  duration: number;
  width: number;
  height: number;
  size: number;
  hasAudio: boolean;
  hasVideo: boolean;
  format: string;
  posterUrl: string;
}

export interface VideoResult {
  outputPath: string;
  dir: string;
  size: number;
  name: string;
}

/** Read a video's metadata + a poster frame (data URL) via ffprobe/ffmpeg. */
export async function videoProbe(path: string): Promise<VideoInfo> {
  console.log("[bridge:video:probe]", { path });
  return invoke<VideoInfo>("video:probe", { path });
}

/** Run an ffmpeg operation; the output is written next to the source file. */
export async function videoProcess(
  op: "trim" | "crop" | "compress" | "convert" | "extract-audio" | "gif",
  inputPath: string,
  options: Record<string, unknown>,
): Promise<VideoResult> {
  console.log("[bridge:video:process]", { op, inputPath });
  return invoke<VideoResult>("video:process", { op, inputPath, options });
}

/* ── Image Toolkit (sips/cwebp, filesystem-path based) ───────────────────── */

export interface ImageInfo {
  name: string;
  width: number;
  height: number;
  size: number;
  format: string;
  posterUrl: string;
}

export interface ImageResult {
  outputPath: string;
  dir: string;
  size: number;
  name: string;
}

/** Read an image's metadata + a downscaled PNG preview (works for HEIC/RAW). */
export async function imageProbe(path: string): Promise<ImageInfo> {
  console.log("[bridge:image:probe]", { path });
  return invoke<ImageInfo>("image:probe", { path });
}

/** Convert an image to another format; output is written next to the source. */
export async function imageConvert(inputPath: string, ext: string): Promise<ImageResult> {
  console.log("[bridge:image:process]", { inputPath, ext });
  return invoke<ImageResult>("image:process", { inputPath, ext });
}

/** Resolve a filesystem path for a Finder-dropped File, if the host provides one. */
export function getDroppedFilePath(file: File): string {
  return window.glazeAPI.webUtils.getPathForFile(file) || "";
}

/** Open the native file picker for PDFs and images. Returns [] if canceled. */
export async function pickFiles(): Promise<string[]> {
  const result = await window.glazeAPI.dialog.showOpenDialog({
    properties: ["openFile", "multiSelections"],
    filters: [
      { name: "PDFs and Images", extensions: ["pdf", "png", "jpg", "jpeg"] },
      { name: "PDF", extensions: ["pdf"] },
      { name: "Images", extensions: ["png", "jpg", "jpeg"] },
    ],
  });
  if (result.canceled) {
    return [];
  }
  return result.filePaths;
}

/** Open the native file picker filtered to specific extensions. Returns [] if canceled. */
export async function pickFilesWith(name: string, extensions: string[]): Promise<string[]> {
  const result = await window.glazeAPI.dialog.showOpenDialog({
    properties: ["openFile", "multiSelections"],
    filters: [{ name, extensions }],
  });
  if (result.canceled) {
    return [];
  }
  return result.filePaths;
}

/** Open the native folder picker. Returns null if canceled. */
export async function pickFolder(defaultPath?: string): Promise<string | null> {
  const result = await window.glazeAPI.dialog.showOpenDialog({
    properties: ["openDirectory", "createDirectory"],
    defaultPath,
  });
  if (result.canceled || !result.filePaths[0]) {
    return null;
  }
  return result.filePaths[0];
}

/** Open the native save dialog. Returns null if canceled. */
export async function saveAs(defaultPath: string): Promise<string | null> {
  const result = await window.glazeAPI.dialog.showSaveDialog({ defaultPath });
  if (result.canceled || !result.filePath) {
    return null;
  }
  return result.filePath;
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) {
    return "0 B";
  }
  const units = ["B", "KB", "MB", "GB"];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, exponent);
  const formatted = exponent === 0 ? String(value) : value < 10 ? value.toFixed(1) : value.toFixed(0);
  return `${formatted} ${units[exponent]}`;
}
