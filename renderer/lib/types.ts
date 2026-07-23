/**
 * Shared types for the PDF Toolkit renderer flow.
 */

export type FileKind = "pdf" | "image";

export interface LoadedFile {
  id: string;
  name: string;
  /** Absolute path on disk, or null for files that only exist in memory (e.g. a chained result). */
  path: string | null;
  size: number;
  kind: FileKind;
  bytes: Uint8Array;
  /** 1 for images; real page count for PDFs. */
  pageCount: number;
  /** Data URL preview - first page for PDFs, the image itself for images. */
  thumbnail: string;
}

export type ToolId = "merge" | "split" | "compress" | "convert";

export type ImageFormat = "png" | "jpeg";

export interface ResultInfo {
  kind: "pdf" | "images";
  /** PDF byte payload, present when kind === "pdf". */
  bytes?: Uint8Array;
  /** Image payloads, present when kind === "images". */
  imageFiles?: Array<{ dataBase64: string; ext: string }>;
  fileName: string;
  sourcePath: string | null;
  beforeSize: number;
  afterSize: number;
  beforePages: number;
  afterPages: number;
  savedFullPath?: string;
  savedDir?: string;
  savedPaths?: string[];
  toolUsed: ToolId;
}

export interface PageEntry {
  /** Zero-based index into the original PDF. */
  index: number;
  thumbnail: string;
  included: boolean;
}
