/**
 * Menu-bar Tray — quick actions for PDF Toolkit.
 *
 * Runs the same generated ops script the Finder Quick Actions use, so a file
 * compressed from here and one compressed from the right-click menu go through
 * identical code.
 */

import { execFile } from "node:child_process";

import { app, dialog, logger, Menu, Tray } from "@glaze/core/backend";

import { opsScriptPath } from "./services/quick-actions.js";

let tray: Tray | null = null;

async function pickFileAndRun(op: string, filters: Array<{ name: string; extensions: string[] }>): Promise<void> {
  try {
    const result = await dialog.showOpenDialog({
      properties: ["openFile", "multiSelections"],
      filters,
    });

    if (result.canceled || result.filePaths.length === 0) {
      return;
    }

    // Detached: the script notifies on its own, so there's nothing to wait for.
    execFile("/bin/zsh", [opsScriptPath(), op, ...result.filePaths], (error) => {
      if (error) {
        logger.error("tray", "Operation failed to start", { op, error });
      }
    });
  } catch (error) {
    logger.error("tray", "Failed to pick files for tray action", error);
  }
}

const PDF_FILTER = [{ name: "PDF", extensions: ["pdf"] }];
const IMAGE_FILTER = [
  { name: "Images", extensions: ["jpg", "jpeg", "png", "webp", "heic", "heif", "tiff", "gif", "bmp"] },
];

/**
 * Create the menu-bar tray icon and its context menu. `showMainWindow` should
 * show the existing main window, or create it if none exists.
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
      label: "Compress PDF…",
      click: () => {
        void pickFileAndRun("compress", PDF_FILTER);
      },
    },
    {
      label: "Merge PDFs…",
      click: () => {
        void pickFileAndRun("merge", PDF_FILTER);
      },
    },
    {
      label: "Split PDF…",
      click: () => {
        void pickFileAndRun("split", PDF_FILTER);
      },
    },
    {
      label: "PDF to JPG…",
      click: () => {
        void pickFileAndRun("tojpg", PDF_FILTER);
      },
    },
    { type: "separator" },
    {
      label: "Compress Image…",
      click: () => {
        void pickFileAndRun("img-compress", IMAGE_FILTER);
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
