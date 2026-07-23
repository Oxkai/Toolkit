/**
 * Hidden worker window entry point — invoked from the menu-bar tray for
 * background PDF operations that don't need the main window open.
 * Reads `op`/`path` from the query string, processes the file entirely in
 * this renderer (same pdf-ops as the main window), saves the result next
 * to the source file, then reports back to the backend over IPC.
 */
import { compress, pdfToImages } from "../lib/pdf-ops";
import {
  readFiles,
  getSaveInfo,
  save,
  saveImages,
  notifyWorkerComplete,
  notifyWorkerFailed,
  base64ToUint8Array,
  uint8ArrayToBase64,
  formatBytes,
} from "../lib/bridge";

const params = new URLSearchParams(window.location.search);
const op = params.get("op");
const path = params.get("path");

console.log("[worker]", { op, path });

async function run(): Promise<void> {
  if (!path || (op !== "compress" && op !== "pdf2img")) {
    const message = "Worker window opened without a valid operation.";
    console.log("[worker] error", { message, op, path });
    await notifyWorkerFailed(message);
    return;
  }

  try {
    const [file] = await readFiles([path]);
    if (!file) {
      throw new Error("Could not read the source file.");
    }
    const bytes = base64ToUint8Array(file.dataBase64);

    if (op === "compress") {
      console.log("[worker] compress start", { path });
      const result = await compress(bytes, 0.6);
      const saveInfo = await getSaveInfo(path, "_compressed", "pdf");
      const saved = await save({ fullPath: saveInfo.fullPath, dataBase64: uint8ArrayToBase64(result) });
      console.log("[worker] compress done", { fullPath: saved.fullPath, size: result.length });
      await notifyWorkerComplete(saved.fullPath, `Compressed to ${formatBytes(result.length)}`);
      return;
    }

    console.log("[worker] pdf2img start", { path });
    const images = await pdfToImages(bytes, { format: "png", scale: 2 });
    const saveInfo = await getSaveInfo(path, "", "pdf");
    const baseName = saveInfo.filename.replace(/\.pdf$/i, "");
    const saved = await saveImages({ dir: saveInfo.dir, baseName, images });
    console.log("[worker] pdf2img done", { count: images.length, dir: saved.dir });
    await notifyWorkerComplete(
      saved.paths[0] ?? saveInfo.dir,
      `Converted ${images.length} page${images.length === 1 ? "" : "s"} to images`,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Something went wrong.";
    console.log("[worker] error", { error });
    await notifyWorkerFailed(message);
  }
}

void run();
