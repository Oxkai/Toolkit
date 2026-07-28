/**
 * Handler Registration
 *
 * Register all your IPC handlers here
 */

import * as path from "path";
import { fileURLToPath } from "url";

import { appHandlers } from "./app.js";
import { pdfHandlers } from "./pdf.js";
import { videoHandlers } from "./video.js";
import { imageHandlers } from "./image.js";
import { getSettingsWindow, openSettingsWindow } from "../windows/settings-window.js";
import { ACTIONS, installAction, installedOps, isAvailable, removeAction, refreshServicesMenu, findAction, toolStatus } from "../services/quick-actions.js";

import { ipcMain, logger } from "@glaze/core/backend";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function registerHandlers(): void {
  logger.info("handlers", "Registering IPC handlers...");

  // Register app handlers using ipcMain API
  ipcMain.handle("app:getInfo", async (_event) => {
    return await appHandlers.getInfo();
  });

  // Return the .glaze project path (used for deep links back to the host)
  // __dirname = build/main, so two levels up is the app root
  ipcMain.handle("app:getProjectPath", async () => {
    return path.join(__dirname, "..", "..");
  });

  // Settings window handlers
  ipcMain.handle("window:openSettings", async (_event) => {
    await openSettingsWindow();
  });

  ipcMain.handle("window:closeSettings", async (_event) => {
    getSettingsWindow()?.close();
  });

  // PDF Toolkit handlers — file IO, clipboard, and document conversion
  ipcMain.handle("pdf:readFiles", async (_event, req) => {
    return await pdfHandlers.readFiles(req);
  });

  ipcMain.handle("pdf:getSaveInfo", async (_event, req) => {
    return await pdfHandlers.getSaveInfo(req);
  });

  ipcMain.handle("pdf:save", async (_event, req) => {
    return await pdfHandlers.save(req);
  });

  ipcMain.handle("pdf:saveImages", async (_event, req) => {
    return await pdfHandlers.saveImages(req);
  });

  ipcMain.handle("pdf:reveal", async (_event, req) => {
    return await pdfHandlers.reveal(req);
  });

  ipcMain.handle("pdf:copyToClipboard", async (_event, req) => {
    return await pdfHandlers.copyToClipboard(req);
  });

  ipcMain.handle("pdf:htmlToPdf", async (_event, req) => {
    return await pdfHandlers.htmlToPdf(req);
  });

  ipcMain.handle("pdf:htmlContentToPdf", async (_event, req) => {
    return await pdfHandlers.htmlContentToPdf(req);
  });

  ipcMain.handle("pdf:protect", async (_event, req) => {
    return await pdfHandlers.protect(req);
  });

  ipcMain.handle("pdf:unlock", async (_event, req) => {
    return await pdfHandlers.unlock(req);
  });

  // Video Toolkit handlers — ffmpeg-backed, filesystem-path based.
  ipcMain.handle("video:probe", async (_event, req) => {
    return await videoHandlers.probe(req);
  });

  ipcMain.handle("video:process", async (_event, req) => {
    return await videoHandlers.process(req);
  });

  // Image Toolkit handlers — sips/cwebp-backed format conversion.
  ipcMain.handle("image:probe", async (_event, req) => {
    return await imageHandlers.probe(req);
  });

  ipcMain.handle("image:process", async (_event, req) => {
    return await imageHandlers.process(req);
  });

  // Quick Actions — list/install/remove the Services-menu entries.
  ipcMain.handle("quickActions:list", async () => {
    const installed = new Set(await installedOps());
    return {
      tools: toolStatus(),
      actions: ACTIONS.map((action) => ({
        op: action.op,
        title: action.title,
        group: action.group,
        requiresBin: action.requiresBin,
        installed: installed.has(action.op),
        available: isAvailable(action),
      })),
    };
  });

  ipcMain.handle("quickActions:set", async (_event, req) => {
    const { op, enabled } = (req ?? {}) as { op?: string; enabled?: boolean };
    const action = op ? findAction(op) : undefined;
    if (!action) {
      throw new Error(`Unknown Quick Action: ${op}`);
    }
    if (enabled) {
      await installAction(action);
    } else {
      await removeAction(action);
    }
    await refreshServicesMenu();
    return { ok: true as const };
  });

  logger.info("handlers", "✓ IPC handlers registered");
}
