/**
 * Menu-bar Tray - quick actions for PDF Toolkit.
 */

import { app, dialog, logger, Menu, Tray } from "@glaze/core/backend";

import { openWorkerWindow, type WorkerOp } from "./windows/worker-window.js";

let tray: Tray | null = null;

async function pickFileAndOpenWorker(op: WorkerOp): Promise<void> {
  console.log("[tray]", { action: "pickFile", op });
  try {
    const result = await dialog.showOpenDialog({
      properties: ["openFile"],
      filters: [{ name: "PDF", extensions: ["pdf"] }],
    });

    if (result.canceled || result.filePaths.length === 0) {
      return;
    }

    await openWorkerWindow(op, result.filePaths[0]);
  } catch (error) {
    console.log("[tray] pickFile error", { error });
    logger.error("tray", "Failed to pick file for tray action", error);
  }
}

/**
 * Create the menu-bar tray icon and its context menu. `showMainWindow`
 * should show the existing main window, or create it if none exists.
 */
export function initTray(showMainWindow: () => void | Promise<void>): Tray {
  tray = new Tray("doc.on.doc");
  tray.setToolTip("PDF Toolkit");

  const menu = Menu.buildFromTemplate([
    {
      label: "Open PDF Toolkit",
      click: () => {
        void showMainWindow();
      },
    },
    { type: "separator" },
    {
      label: "Compress a PDF…",
      click: () => {
        void pickFileAndOpenWorker("compress");
      },
    },
    {
      label: "Convert PDF to Images…",
      click: () => {
        void pickFileAndOpenWorker("pdf2img");
      },
    },
    { type: "separator" },
    {
      label: "Quit",
      click: () => app.quit(),
    },
  ]);

  tray.setContextMenu(menu);

  tray.on("click", () => {
    void showMainWindow();
  });

  logger.info("tray", "Tray initialized");
  return tray;
}

export function getTray(): Tray | null {
  return tray;
}
