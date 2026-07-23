import { BrowserWindow, logger } from "@glaze/core/backend";
import { getPreloadPath, getWindowUrl } from "./window-paths.js";

export type WorkerOp = "compress" | "pdf2img";

let workerWindow: BrowserWindow | null = null;

/**
 * Open a hidden worker window that runs a single PDF operation in the
 * renderer (compress or convert-to-images), then reports back via the
 * worker:complete / worker:failed IPC channels.
 */
export async function openWorkerWindow(op: WorkerOp, filePath: string): Promise<void> {
  console.log("[worker]", { action: "open", op, filePath });

  if (workerWindow && !workerWindow.isDestroyed()) {
    workerWindow.destroy();
  }

  workerWindow = new BrowserWindow({
    windowKey: "worker",
    width: 480,
    height: 360,
    show: false,
    skipTaskbar: true,
    webPreferences: {
      preload: getPreloadPath(),
    },
  });

  workerWindow.on("closed", () => {
    workerWindow = null;
  });

  const baseUrl = await getWindowUrl("worker-window.html");
  const query = `op=${encodeURIComponent(op)}&path=${encodeURIComponent(filePath)}`;
  const url = `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}${query}`;

  logger.info("worker", "Loading worker window URL", { url });
  console.log("[worker]", { action: "loadURL", url });

  await workerWindow.loadURL(url);
}

export function getWorkerWindow(): BrowserWindow | null {
  return workerWindow;
}

export function destroyWorkerWindow(): void {
  console.log("[worker]", { action: "destroy" });
  if (workerWindow && !workerWindow.isDestroyed()) {
    workerWindow.destroy();
  }
  workerWindow = null;
}
