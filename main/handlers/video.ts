/**
 * Video Toolkit Handlers — thin wrappers over the system ffmpeg / ffprobe
 * binaries. Unlike the PDF tools, video files are far too large to round-trip
 * through base64, so these work entirely on filesystem paths: the renderer
 * hands over the input path, ffmpeg writes the output next to it, and we return
 * the resulting path + size for a Reveal-in-Finder result screen.
 */

import { existsSync } from "node:fs";
import { stat, readFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, basename, extname } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { logger } from "@glaze/core/backend";

const execFileP = promisify(execFile);
const BIG = 1024 * 1024 * 64;

/** Resolve a Homebrew/system binary (GUI apps often lack Homebrew on PATH). */
function bin(name: "ffmpeg" | "ffprobe"): string {
  for (const p of [`/opt/homebrew/bin/${name}`, `/usr/local/bin/${name}`, `/usr/bin/${name}`]) {
    if (existsSync(p)) {
      return p;
    }
  }
  return name;
}

async function runFfmpeg(args: string[]): Promise<void> {
  try {
    await execFileP(bin("ffmpeg"), ["-y", "-hide_banner", "-loglevel", "error", ...args], { maxBuffer: BIG });
  } catch (error) {
    const e = error as { code?: string; stderr?: string; message?: string };
    logger.error("video", "ffmpeg failed", error);
    if (e.code === "ENOENT") {
      throw new Error("FFMPEG_MISSING");
    }
    throw new Error(String(e.stderr ?? e.message ?? "ffmpeg failed").trim().slice(-400));
  }
}

interface Stream {
  codec_type?: string;
  width?: number;
  height?: number;
  duration?: string;
}

interface Probe {
  duration: number;
  width: number;
  height: number;
  size: number;
  hasAudio: boolean;
  hasVideo: boolean;
  format: string;
}

async function probeFile(path: string): Promise<Probe> {
  const { stdout } = await execFileP(
    bin("ffprobe"),
    ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", path],
    { maxBuffer: 1024 * 1024 * 16 },
  );
  const json = JSON.parse(stdout) as { streams?: Stream[]; format?: { duration?: string; size?: string; format_name?: string } };
  const streams = json.streams ?? [];
  const v = streams.find((s) => s.codec_type === "video");
  const a = streams.find((s) => s.codec_type === "audio");
  return {
    duration: Number(json.format?.duration ?? v?.duration ?? 0) || 0,
    width: Number(v?.width ?? 0) || 0,
    height: Number(v?.height ?? 0) || 0,
    size: Number(json.format?.size ?? 0) || 0,
    hasAudio: Boolean(a),
    hasVideo: Boolean(v),
    format: String(json.format?.format_name ?? "").split(",")[0] || extname(path).slice(1),
  };
}

/** Extract a single JPEG frame as a data URL (for a poster preview). */
async function poster(path: string, atSec: number): Promise<string> {
  const out = join(tmpdir(), `vpost_${Date.now()}_${Math.random().toString(36).slice(2)}.jpg`);
  try {
    await runFfmpeg(["-ss", String(Math.max(0, atSec)), "-i", path, "-frames:v", "1", "-vf", "scale=640:-1", out]);
    const buf = await readFile(out);
    return `data:image/jpeg;base64,${buf.toString("base64")}`;
  } catch {
    return "";
  } finally {
    await unlink(out).catch(() => {});
  }
}

/** Pick an output path next to the source, avoiding collisions. */
function uniqueOut(dir: string, base: string, suffix: string, ext: string): string {
  let candidate = join(dir, `${base}${suffix}.${ext}`);
  let i = 2;
  while (existsSync(candidate)) {
    candidate = join(dir, `${base}${suffix}-${i}.${ext}`);
    i += 1;
  }
  return candidate;
}

function num(o: Record<string, unknown>, key: string, fallback: number): number {
  const n = Number(o[key]);
  return Number.isFinite(n) ? n : fallback;
}

export const videoHandlers = {
  async probe(req: unknown) {
    const { path } = (req ?? {}) as { path?: string };
    if (!path || !existsSync(path)) {
      throw new Error("File not found");
    }
    const info = await probeFile(path);
    const posterUrl = info.hasVideo ? await poster(path, info.duration > 2 ? 1 : info.duration / 2) : "";
    return { ...info, name: basename(path), posterUrl };
  },

  async process(req: unknown) {
    const r = (req ?? {}) as { op?: string; inputPath?: string; options?: Record<string, unknown> };
    const op = String(r.op ?? "");
    const inputPath = String(r.inputPath ?? "");
    const options = r.options ?? {};
    if (!inputPath || !existsSync(inputPath)) {
      throw new Error("File not found");
    }
    const dir = dirname(inputPath);
    const base = basename(inputPath, extname(inputPath));

    // GIF is a two-pass palette pipeline; handle and return early.
    if (op === "gif") {
      const fps = num(options, "fps", 12);
      const width = num(options, "width", 480);
      const hasRange = options.start != null && options.end != null;
      const start = num(options, "start", 0);
      const dur = Math.max(0.1, num(options, "end", 0) - start);
      const range = hasRange ? ["-ss", String(start), "-t", String(dur)] : [];
      const filters = `fps=${fps},scale=${width}:-1:flags=lanczos`;
      const palette = join(tmpdir(), `pal_${Date.now()}.png`);
      const outPath = uniqueOut(dir, base, "", "gif");
      await runFfmpeg([...range, "-i", inputPath, "-vf", `${filters},palettegen`, palette]);
      await runFfmpeg([...range, "-i", inputPath, "-i", palette, "-lavfi", `${filters} [x]; [x][1:v] paletteuse`, outPath]);
      await unlink(palette).catch(() => {});
      const st = await stat(outPath);
      return { outputPath: outPath, dir, size: st.size, name: basename(outPath) };
    }

    let outPath = "";
    const args: string[] = [];
    const H264 = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-movflags", "+faststart"];

    switch (op) {
      case "trim": {
        const start = num(options, "start", 0);
        const dur = Math.max(0.1, num(options, "end", 0) - start);
        outPath = uniqueOut(dir, base, "_trimmed", "mp4");
        // Input-seek is fast; re-encode keeps the cut frame-accurate.
        args.push("-ss", String(start), "-i", inputPath, "-t", String(dur), ...H264, "-c:a", "aac", outPath);
        break;
      }
      case "crop": {
        const w = Math.round(num(options, "w", 0));
        const h = Math.round(num(options, "h", 0));
        const x = Math.round(num(options, "x", 0));
        const y = Math.round(num(options, "y", 0));
        outPath = uniqueOut(dir, base, "_cropped", "mp4");
        args.push("-i", inputPath, "-vf", `crop=${w}:${h}:${x}:${y}`, ...H264, "-c:a", "copy", outPath);
        break;
      }
      case "compress": {
        const crf = num(options, "crf", 28);
        outPath = uniqueOut(dir, base, "_compressed", "mp4");
        args.push("-i", inputPath, "-c:v", "libx264", "-preset", "medium", "-crf", String(crf), "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", outPath);
        break;
      }
      case "convert": {
        const ext = String(options.ext ?? "mp4");
        outPath = uniqueOut(dir, base, "_converted", ext);
        if (ext === "webm") {
          args.push("-i", inputPath, "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "32", "-c:a", "libopus", outPath);
        } else {
          args.push("-i", inputPath, ...H264, "-c:a", "aac", outPath);
        }
        break;
      }
      case "extract-audio": {
        const ext = String(options.ext ?? "mp3");
        outPath = uniqueOut(dir, base, "", ext);
        if (ext === "wav") {
          args.push("-i", inputPath, "-vn", "-c:a", "pcm_s16le", outPath);
        } else if (ext === "m4a") {
          args.push("-i", inputPath, "-vn", "-c:a", "aac", "-b:a", "192k", outPath);
        } else {
          args.push("-i", inputPath, "-vn", "-c:a", "libmp3lame", "-q:a", "2", outPath);
        }
        break;
      }
      default:
        throw new Error(`Unknown op: ${op}`);
    }

    await runFfmpeg(args);
    const st = await stat(outPath);
    return { outputPath: outPath, dir, size: st.size, name: basename(outPath) };
  },
};
