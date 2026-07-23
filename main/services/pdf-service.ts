/**
 * PDF Toolkit Service - file IO helpers backing the pdf:* IPC handlers.
 *
 * All PDF processing (merge, compress, image conversion, etc.) happens in the
 * renderer. This service only reads/writes bytes on disk and resolves paths.
 */

import * as fs from "fs/promises";
import * as path from "path";

import { app, clipboard, shell } from "@glaze/core/backend";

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

export interface SaveImagesInput {
  dataBase64: string;
  ext: string;
}

export interface SaveImagesResult {
  dir: string;
  paths: string[];
}

/** Check whether a path already exists on disk. */
async function pathExists(candidate: string): Promise<boolean> {
  try {
    await fs.access(candidate);
    return true;
  } catch {
    return false;
  }
}

/**
 * Given a desired full path, return a path guaranteed not to collide with an
 * existing file by appending " 2", " 3", etc. before the extension.
 */
async function ensureUniqueFilePath(desiredFullPath: string): Promise<string> {
  if (!(await pathExists(desiredFullPath))) {
    return desiredFullPath;
  }

  const dir = path.dirname(desiredFullPath);
  const ext = path.extname(desiredFullPath);
  const base = path.basename(desiredFullPath, ext);

  let counter = 2;
  let candidate = path.join(dir, `${base} ${counter}${ext}`);
  while (await pathExists(candidate)) {
    counter += 1;
    candidate = path.join(dir, `${base} ${counter}${ext}`);
  }
  return candidate;
}

export const pdfService = {
  async readFiles(paths: string[]): Promise<ReadFilesResultItem[]> {
    const results: ReadFilesResultItem[] = [];
    for (const filePath of paths) {
      const stat = await fs.stat(filePath);
      const buffer = await fs.readFile(filePath);
      results.push({
        path: filePath,
        name: path.basename(filePath),
        size: stat.size,
        dataBase64: buffer.toString("base64"),
      });
    }
    return results;
  },

  async getSaveInfo(
    sourcePath: string | null,
    suffix: string,
    ext: string
  ): Promise<SaveInfoResult> {
    const dir = sourcePath ? path.dirname(sourcePath) : app.getPath("downloads");
    const baseName = sourcePath
      ? path.basename(sourcePath, path.extname(sourcePath))
      : "PDF-Toolkit";
    const filename = `${baseName}${suffix}.${ext}`;
    const desiredFullPath = path.join(dir, filename);
    const fullPath = await ensureUniqueFilePath(desiredFullPath);

    return {
      dir,
      filename: path.basename(fullPath),
      fullPath,
    };
  },

  async save(options: {
    fullPath?: string;
    dir?: string;
    filename?: string;
    dataBase64: string;
  }): Promise<SaveResult> {
    const buffer = Buffer.from(options.dataBase64, "base64");

    let targetPath: string;
    if (options.fullPath) {
      targetPath = options.fullPath;
    } else {
      if (!options.dir || !options.filename) {
        throw new Error(
          "pdf:save requires either fullPath, or both dir and filename"
        );
      }
      const desiredFullPath = path.join(options.dir, options.filename);
      targetPath = await ensureUniqueFilePath(desiredFullPath);
    }

    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, buffer);

    return { fullPath: targetPath };
  },

  async saveImages(
    dir: string,
    baseName: string,
    images: SaveImagesInput[]
  ): Promise<SaveImagesResult> {
    const padLength = String(images.length).length;
    const paths: string[] = [];

    for (let i = 0; i < images.length; i++) {
      const image = images[i];
      const index = String(i + 1).padStart(padLength, "0");
      const filename = `${baseName}_${index}.${image.ext}`;
      const desiredFullPath = path.join(dir, filename);
      const targetPath = await ensureUniqueFilePath(desiredFullPath);
      const buffer = Buffer.from(image.dataBase64, "base64");
      await fs.writeFile(targetPath, buffer);
      paths.push(targetPath);
    }

    return { dir, paths };
  },

  reveal(filePath: string): void {
    shell.showItemInFolder(filePath);
  },

  async copyToClipboard(filePath: string): Promise<"file" | "path"> {
    if (typeof clipboard.writeFilePaths === "function") {
      try {
        await clipboard.writeFilePaths([filePath]);
        return "file";
      } catch {
        // Fall through to text fallback below.
      }
    }
    clipboard.writeText(filePath);
    return "path";
  },
};
