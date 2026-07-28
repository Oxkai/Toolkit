/**
 * PDF Toolkit Handlers — file IO, clipboard, and document conversion.
 *
 * In-app PDF editing happens in the renderer; these handlers cover file IO,
 * native shell/clipboard access, and the qpdf-backed protect/unlock paths.
 * The Finder Quick Actions are separate — see services/quick-actions.ts.
 */

import { writeFile, unlink, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { logger, BrowserWindow } from "@glaze/core/backend";
import { pdfService } from "../services/pdf-service.js";

const execFileP = promisify(execFile);

/** Resolve the qpdf binary (GUI apps often lack Homebrew on PATH). */
function qpdfBin(): string {
  for (const p of ["/opt/homebrew/bin/qpdf", "/usr/local/bin/qpdf", "/usr/bin/qpdf"]) {
    if (existsSync(p)) {
      return p;
    }
  }
  return "qpdf";
}

/** Run qpdf, tolerating warning exit codes (3) that still produce valid output. */
async function runQpdf(args: string[], outPath: string): Promise<Buffer> {
  try {
    await execFileP(qpdfBin(), args);
  } catch (error) {
    const e = error as { code?: number; stderr?: string; message?: string };
    const msg = String(e.stderr ?? e.message ?? "");
    if (/invalid password/i.test(msg)) {
      throw new Error("WRONG_PASSWORD");
    }
    if (/no such file|not found|ENOENT/i.test(msg) && !existsSync(outPath)) {
      throw new Error("QPDF_MISSING");
    }
    // Exit code 3 = warnings; output is still written.
    if (e.code !== 3 && !existsSync(outPath)) {
      throw error;
    }
  }
  return readFile(outPath);
}


function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

export interface ReadFilesRequest {
  paths: string[];
}

export interface GetSaveInfoRequest {
  sourcePath: string | null;
  suffix: string;
  ext: string;
}

export interface SaveRequest {
  fullPath?: string;
  dir?: string;
  filename?: string;
  dataBase64: string;
}

export interface SaveImagesRequest {
  dir: string;
  baseName: string;
  images: Array<{ dataBase64: string; ext: string }>;
}

export interface RevealRequest {
  path: string;
}

export interface CopyToClipboardRequest {
  path: string;
}

function assertReadFilesRequest(req: unknown): ReadFilesRequest {
  if (!isRecord(req) || !isStringArray(req.paths)) {
    throw new Error("pdf:readFiles requires { paths: string[] }");
  }
  return { paths: req.paths };
}

function assertGetSaveInfoRequest(req: unknown): GetSaveInfoRequest {
  if (
    !isRecord(req) ||
    (req.sourcePath !== null && typeof req.sourcePath !== "string") ||
    typeof req.suffix !== "string" ||
    typeof req.ext !== "string"
  ) {
    throw new Error(
      "pdf:getSaveInfo requires { sourcePath: string | null, suffix: string, ext: string }"
    );
  }
  return { sourcePath: req.sourcePath, suffix: req.suffix, ext: req.ext };
}

function assertSaveRequest(req: unknown): SaveRequest {
  if (
    !isRecord(req) ||
    typeof req.dataBase64 !== "string" ||
    (req.fullPath !== undefined && typeof req.fullPath !== "string") ||
    (req.dir !== undefined && typeof req.dir !== "string") ||
    (req.filename !== undefined && typeof req.filename !== "string")
  ) {
    throw new Error(
      "pdf:save requires { dataBase64: string, fullPath?: string, dir?: string, filename?: string }"
    );
  }
  return {
    fullPath: req.fullPath,
    dir: req.dir,
    filename: req.filename,
    dataBase64: req.dataBase64,
  };
}

function assertSaveImagesRequest(req: unknown): SaveImagesRequest {
  if (
    !isRecord(req) ||
    typeof req.dir !== "string" ||
    typeof req.baseName !== "string" ||
    !Array.isArray(req.images) ||
    !req.images.every(
      (item) =>
        isRecord(item) && typeof item.dataBase64 === "string" && typeof item.ext === "string"
    )
  ) {
    throw new Error(
      "pdf:saveImages requires { dir: string, baseName: string, images: Array<{ dataBase64: string, ext: string }> }"
    );
  }
  return {
    dir: req.dir,
    baseName: req.baseName,
    images: req.images as Array<{ dataBase64: string; ext: string }>,
  };
}

function assertRevealRequest(req: unknown): RevealRequest {
  if (!isRecord(req) || typeof req.path !== "string") {
    throw new Error("pdf:reveal requires { path: string }");
  }
  return { path: req.path };
}

function assertCopyToClipboardRequest(req: unknown): CopyToClipboardRequest {
  if (!isRecord(req) || typeof req.path !== "string") {
    throw new Error("pdf:copyToClipboard requires { path: string }");
  }
  return { path: req.path };
}

export const pdfHandlers = {
  async readFiles(req: unknown) {
    console.log("[pdf:readFiles]", { req });
    try {
      const { paths } = assertReadFilesRequest(req);
      return await pdfService.readFiles(paths);
    } catch (error) {
      console.log("[pdf:readFiles] error", { error });
      logger.error("pdf", "readFiles failed", error);
      throw error;
    }
  },

  async getSaveInfo(req: unknown) {
    console.log("[pdf:getSaveInfo]", { req });
    try {
      const { sourcePath, suffix, ext } = assertGetSaveInfoRequest(req);
      return await pdfService.getSaveInfo(sourcePath, suffix, ext);
    } catch (error) {
      console.log("[pdf:getSaveInfo] error", { error });
      logger.error("pdf", "getSaveInfo failed", error);
      throw error;
    }
  },

  async save(req: unknown) {
    console.log("[pdf:save]", { req: isRecord(req) ? { ...req, dataBase64: "<omitted>" } : req });
    try {
      const parsed = assertSaveRequest(req);
      return await pdfService.save(parsed);
    } catch (error) {
      console.log("[pdf:save] error", { error });
      logger.error("pdf", "save failed", error);
      throw error;
    }
  },

  async saveImages(req: unknown) {
    console.log("[pdf:saveImages]", {
      req: isRecord(req) ? { ...req, images: `<${(req.images as unknown[])?.length ?? 0} images>` } : req,
    });
    try {
      const { dir, baseName, images } = assertSaveImagesRequest(req);
      return await pdfService.saveImages(dir, baseName, images);
    } catch (error) {
      console.log("[pdf:saveImages] error", { error });
      logger.error("pdf", "saveImages failed", error);
      throw error;
    }
  },

  async reveal(req: unknown) {
    console.log("[pdf:reveal]", { req });
    try {
      const { path } = assertRevealRequest(req);
      pdfService.reveal(path);
      return { ok: true as const };
    } catch (error) {
      console.log("[pdf:reveal] error", { error });
      logger.error("pdf", "reveal failed", error);
      throw error;
    }
  },

  async copyToClipboard(req: unknown) {
    console.log("[pdf:copyToClipboard]", { req });
    try {
      const { path } = assertCopyToClipboardRequest(req);
      const mode = await pdfService.copyToClipboard(path);
      return { mode };
    } catch (error) {
      console.log("[pdf:copyToClipboard] error", { error });
      logger.error("pdf", "copyToClipboard failed", error);
      throw error;
    }
  },

  /** Load a web page in a hidden window and print it to a PDF (returns base64). */
  async htmlToPdf(req: unknown) {
    if (!isRecord(req) || typeof req.url !== "string" || !req.url.trim()) {
      throw new Error("pdf:htmlToPdf requires { url: string }");
    }
    let url = req.url.trim();
    if (!/^https?:\/\//i.test(url)) {
      url = `https://${url}`;
    }
    console.log("[pdf:htmlToPdf]", { url });
    const win = new BrowserWindow({
      windowKey: "html-to-pdf",
      show: false,
      width: 900,
      height: 1200,
      webPreferences: {},
    });
    try {
      await win.loadURL(url);
      // Let fonts / layout settle before capturing.
      await new Promise((resolve) => setTimeout(resolve, 700));
      const data = await win.webContents.printToPDF({ printBackground: true, pageSize: "A4" });
      return { dataBase64: data.toString("base64") };
    } catch (error) {
      logger.error("pdf", "pdf:htmlToPdf failed", error);
      throw error;
    } finally {
      win.destroy();
    }
  },

  /** Render an in-memory HTML string to a PDF (returns base64). Used by Word/Excel → PDF. */
  async htmlContentToPdf(req: unknown) {
    if (!isRecord(req) || typeof req.html !== "string") {
      throw new Error("pdf:htmlContentToPdf requires { html: string }");
    }
    console.log("[pdf:htmlContentToPdf]", { length: req.html.length });
    const tmp = join(tmpdir(), `pdftk-${Date.now()}-${Math.random().toString(36).slice(2)}.html`);
    await writeFile(tmp, req.html, "utf8");
    const win = new BrowserWindow({
      windowKey: "html-content-to-pdf",
      show: false,
      width: 900,
      height: 1200,
      webPreferences: {},
    });
    try {
      await win.loadFile(tmp);
      await new Promise((resolve) => setTimeout(resolve, 300));
      const data = await win.webContents.printToPDF({ printBackground: true, pageSize: "A4" });
      return { dataBase64: data.toString("base64") };
    } catch (error) {
      logger.error("pdf", "pdf:htmlContentToPdf failed", error);
      throw error;
    } finally {
      win.destroy();
      await unlink(tmp).catch(() => {});
    }
  },

  /** Encrypt a PDF with a password (256-bit AES) via qpdf. */
  async protect(req: unknown) {
    if (!isRecord(req) || typeof req.dataBase64 !== "string" || typeof req.password !== "string" || !req.password) {
      throw new Error("pdf:protect requires { dataBase64, password }");
    }
    console.log("[pdf:protect]");
    const inPath = join(tmpdir(), `pdftk-in-${Date.now()}.pdf`);
    const outPath = join(tmpdir(), `pdftk-out-${Date.now()}.pdf`);
    await writeFile(inPath, Buffer.from(req.dataBase64, "base64"));
    try {
      const out = await runQpdf(
        ["--encrypt", `--user-password=${req.password}`, `--owner-password=${req.password}`, "--bits=256", "--", inPath, outPath],
        outPath,
      );
      return { dataBase64: out.toString("base64") };
    } finally {
      await unlink(inPath).catch(() => {});
      await unlink(outPath).catch(() => {});
    }
  },

  /** Remove password protection from a PDF via qpdf (needs the password). */
  async unlock(req: unknown) {
    if (!isRecord(req) || typeof req.dataBase64 !== "string") {
      throw new Error("pdf:unlock requires { dataBase64, password? }");
    }
    console.log("[pdf:unlock]");
    const inPath = join(tmpdir(), `pdftk-in-${Date.now()}.pdf`);
    const outPath = join(tmpdir(), `pdftk-out-${Date.now()}.pdf`);
    await writeFile(inPath, Buffer.from(req.dataBase64, "base64"));
    const args = ["--decrypt"];
    if (typeof req.password === "string" && req.password) {
      args.push(`--password=${req.password}`);
    }
    args.push(inPath, outPath);
    try {
      const out = await runQpdf(args, outPath);
      return { dataBase64: out.toString("base64") };
    } finally {
      await unlink(inPath).catch(() => {});
      await unlink(outPath).catch(() => {});
    }
  },
};
