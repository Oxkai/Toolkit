/**
 * Handler Registration
 *
 * Register all your IPC handlers here
 */

import * as path from "path";
import { fileURLToPath } from "url";

import { appHandlers } from "./app.js";
import { pdfHandlers } from "./pdf.js";
import { getSettingsWindow, openSettingsWindow } from "../windows/settings-window.js";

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

  // PDF Toolkit handlers - file IO, clipboard, and worker-window lifecycle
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

  ipcMain.handle("worker:complete", async (_event, req) => {
    return await pdfHandlers.workerComplete(req);
  });

  ipcMain.handle("worker:failed", async (_event, req) => {
    return await pdfHandlers.workerFailed(req);
  });

  logger.info("handlers", "✓ IPC handlers registered");
}
