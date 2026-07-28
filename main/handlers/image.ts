/**
 * Image Toolkit Handlers — convert between image formats using the built-in
 * macOS `sips` tool (reads JPG/PNG/HEIC/HEIF/TIFF/GIF/BMP/RAW…, writes
 * JPG/PNG/HEIC/TIFF/GIF/BMP) plus `cwebp` for WEBP output, which sips can't
 * write. Filesystem-path based like the video handler, so large HEIC/RAW files
 * never round-trip through base64.
 */

import { existsSync } from "node:fs";
import { stat, readFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, basename, extname } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { logger } from "@glaze/core/backend";

const execFileP = promisify(execFile);

function sipsBin(): string {
  return existsSync("/usr/bin/sips") ? "/usr/bin/sips" : "sips";
}

function cwebpBin(): string {
  for (const p of ["/opt/homebrew/bin/cwebp", "/usr/local/bin/cwebp", "/usr/bin/cwebp"]) {
    if (existsSync(p)) {
      return p;
    }
  }
  return "cwebp";
}

/** Read pixel dimensions via `sips -g`. */
async function probeDims(path: string): Promise<{ width: number; height: number }> {
  const { stdout } = await execFileP(sipsBin(), ["-g", "pixelWidth", "-g", "pixelHeight", path]);
  const w = /pixelWidth:\s*(\d+)/.exec(stdout);
  const h = /pixelHeight:\s*(\d+)/.exec(stdout);
  return { width: w ? Number(w[1]) : 0, height: h ? Number(h[1]) : 0 };
}

/** A downscaled PNG preview as a data URL (works for HEIC/RAW that the renderer can't decode). */
async function poster(path: string): Promise<string> {
  const out = join(tmpdir(), `imgp_${Date.now()}_${Math.random().toString(36).slice(2)}.png`);
  try {
    await execFileP(sipsBin(), ["-Z", "640", "-s", "format", "png", "--out", out, path]);
    const buf = await readFile(out);
    return `data:image/png;base64,${buf.toString("base64")}`;
  } catch {
    return "";
  } finally {
    await unlink(out).catch(() => {});
  }
}

function uniqueOut(dir: string, base: string, ext: string): string {
  let candidate = join(dir, `${base}.${ext}`);
  let i = 2;
  while (existsSync(candidate)) {
    candidate = join(dir, `${base}-${i}.${ext}`);
    i += 1;
  }
  return candidate;
}

export const imageHandlers = {
  async probe(req: unknown) {
    const { path } = (req ?? {}) as { path?: string };
    if (!path || !existsSync(path)) {
      throw new Error("File not found");
    }
    const { width, height } = await probeDims(path).catch(() => ({ width: 0, height: 0 }));
    const st = await stat(path);
    const posterUrl = await poster(path);
    return {
      name: basename(path),
      width,
      height,
      size: st.size,
      format: extname(path).slice(1).toLowerCase() || "image",
      posterUrl,
    };
  },

  async process(req: unknown) {
    const r = (req ?? {}) as { inputPath?: string; ext?: string };
    const inputPath = String(r.inputPath ?? "");
    const ext = String(r.ext ?? "").toLowerCase();
    if (!inputPath || !existsSync(inputPath)) {
      throw new Error("File not found");
    }
    const dir = dirname(inputPath);
    const base = basename(inputPath, extname(inputPath));
    const out = uniqueOut(dir, base, ext);

    try {
      if (ext === "webp") {
        // sips can't write webp: decode to a temp PNG, then encode with cwebp.
        const tmp = join(tmpdir(), `imgc_${Date.now()}.png`);
        await execFileP(sipsBin(), ["-s", "format", "png", "--out", tmp, inputPath]);
        try {
          await execFileP(cwebpBin(), ["-quiet", "-q", "90", tmp, "-o", out], { maxBuffer: 1024 * 1024 * 16 });
        } finally {
          await unlink(tmp).catch(() => {});
        }
      } else {
        const fmt = ext === "jpg" ? "jpeg" : ext === "tif" ? "tiff" : ext;
        await execFileP(sipsBin(), ["-s", "format", fmt, "--out", out, inputPath], { maxBuffer: 1024 * 1024 * 16 });
      }
    } catch (error) {
      const e = error as { code?: string; stderr?: string; message?: string };
      logger.error("image", "convert failed", error);
      if (e.code === "ENOENT") {
        throw new Error(ext === "webp" ? "CWEBP_MISSING" : "SIPS_MISSING");
      }
      throw new Error(String(e.stderr ?? e.message ?? "conversion failed").trim().slice(-300));
    }

    const st = await stat(out);
    return { outputPath: out, dir, size: st.size, name: basename(out) };
  },
};
