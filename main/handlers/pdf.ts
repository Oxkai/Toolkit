/**
 * PDF Toolkit Handlers - file IO, clipboard, and worker-window IPC methods.
 *
 * All PDF processing (merge/split/compress/convert byte manipulation) happens
 * in the renderer. These handlers only do file IO, native shell/clipboard
 * access, notifications, and hidden worker-window lifecycle.
 */

import { logger, Notification, shell } from "@glaze/core/backend";

import { pdfService } from "../services/pdf-service.js";
import { destroyWorkerWindow } from "../windows/worker-window.js";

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

export interface WorkerCompleteRequest {
  fullPath: string;
  summary?: string;
}

export interface WorkerFailedRequest {
  message: string;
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

function assertWorkerCompleteRequest(req: unknown): WorkerCompleteRequest {
  if (
    !isRecord(req) ||
    typeof req.fullPath !== "string" ||
    (req.summary !== undefined && typeof req.summary !== "string")
  ) {
    throw new Error("worker:complete requires { fullPath: string, summary?: string }");
  }
  return { fullPath: req.fullPath, summary: req.summary };
}

function assertWorkerFailedRequest(req: unknown): WorkerFailedRequest {
  if (!isRecord(req) || typeof req.message !== "string") {
    throw new Error("worker:failed requires { message: string }");
  }
  return { message: req.message };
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

  async workerComplete(req: unknown) {
    console.log("[worker]", { action: "complete", req });
    try {
      const { fullPath, summary } = assertWorkerCompleteRequest(req);

      const notification = new Notification({
        title: "PDF Toolkit",
        body: summary || "Done",
        actions: [{ type: "button", text: "Reveal in Finder" }],
      });

      notification.on("action", (_details, actionIndex) => {
        if (actionIndex === 0) {
          shell.showItemInFolder(fullPath);
        }
      });
      notification.on("click", () => {
        shell.showItemInFolder(fullPath);
      });

      notification.show();

      destroyWorkerWindow();

      return { ok: true as const };
    } catch (error) {
      console.log("[worker] complete error", { error });
      logger.error("pdf", "worker:complete failed", error);
      throw error;
    }
  },

  async workerFailed(req: unknown) {
    console.log("[worker]", { action: "failed", req });
    try {
      const { message } = assertWorkerFailedRequest(req);

      const notification = new Notification({
        title: "PDF Toolkit",
        body: message,
        urgency: "critical",
      });
      notification.show();

      destroyWorkerWindow();

      return { ok: true as const };
    } catch (error) {
      console.log("[worker] failed error", { error });
      logger.error("pdf", "worker:failed failed", error);
      throw error;
    }
  },
};
