import { useCallback, useEffect, useState } from "react";
import { CheckIcon, FolderOpenIcon, CopyIcon, Music2Icon, PlayIcon } from "./sf-icons";
import { Text } from "@glaze/core/components";
import { useFileDrop, type DroppedEntry } from "../../lib/use-file-drop";
import {
  videoProbe,
  reveal,
  copyToClipboard,
  pickFilesWith,
  formatBytes,
  type VideoInfo,
  type VideoResult,
} from "../../lib/bridge";
import { GREEN, FooterBar, MacButton } from "./tool-common";
import { useStepBack } from "./nav";

const VIDEO_EXTS = ["mp4", "mov", "m4v", "webm", "mkv", "avi", "gif", "wmv", "flv"];

export type LoadedVideo = VideoInfo & { path: string };

/** Format seconds as m:ss (or h:mm:ss). */
export function fmtTime(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(ss).padStart(2, "0")}`;
}

/** Load + probe a single video (drop or picker). Mirrors useSinglePdf. */
export function useSingleVideo() {
  const [video, setVideo] = useState<LoadedVideo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (path: string) => {
    if (!path) {
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const info = await videoProbe(path);
      setVideo({ ...info, path });
    } catch {
      setError("Couldn't read that video. Try a different file.");
    } finally {
      setLoading(false);
    }
  }, []);

  const onFiles = useCallback(
    (entries: DroppedEntry[]) => {
      const entry = entries.find((e) => e.path);
      if (entry) {
        void load(entry.path);
      }
    },
    [load],
  );

  const { isDragOver, dropHandlers } = useFileDrop(onFiles);

  const browse = useCallback(async () => {
    const paths = await pickFilesWith("Video", VIDEO_EXTS);
    if (paths[0]) {
      void load(paths[0]);
    }
  }, [load]);

  const reset = useCallback(() => {
    setVideo(null);
    setError(null);
  }, []);

  return { video, loading, error, isDragOver, dropHandlers, browse, reset };
}

/* ── shared result screen (one output file, already written to disk) ─────── */

/**
 * The shared "done" screen for every video tool. Because ffmpeg has already
 * written the output next to the source, this is a saved state from the start:
 * a poster preview, a before → after size line, and Reveal / Copy actions.
 */
export function VideoResultView({
  result,
  beforeSize,
  isAudio = false,
  note,
  onStartOver,
  onBack,
  startOverLabel = "Do another",
}: {
  result: VideoResult;
  beforeSize: number;
  isAudio?: boolean;
  note?: string;
  onStartOver: () => void;
  /** One step back to this tool's options, keeping the loaded video. */
  onBack?: () => void;
  startOverLabel?: string;
}) {
  useStepBack(true, onBack ?? onStartOver);
  const [info, setInfo] = useState<VideoInfo | null>(null);

  useEffect(() => {
    let alive = true;
    void videoProbe(result.outputPath)
      .then((i) => {
        if (alive) {
          setInfo(i);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [result.outputPath]);

  const showPoster = !isAudio && Boolean(info?.posterUrl);
  const delta = beforeSize > 0 ? Math.round((1 - result.size / beforeSize) * 100) : 0;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8">
        <div className="relative">
          {showPoster ? (
            <img
              src={info?.posterUrl}
              alt=""
              className="max-h-[240px] w-auto max-w-[380px] rounded-[10px] bg-black object-contain shadow-[var(--sc-shadow-preview)] ring-1 ring-black/30"
              draggable={false}
            />
          ) : (
            <div className="flex size-[150px] items-center justify-center rounded-[14px] bg-control-subtle">
              <Music2Icon className="size-14 text-tertiary" />
            </div>
          )}
          {showPoster ? (
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <span className="flex size-12 items-center justify-center rounded-full bg-black/45 ring-1 ring-white/20 backdrop-blur-sm">
                <PlayIcon className="ml-0.5 size-6 text-white" fill="currentColor" />
              </span>
            </span>
          ) : null}
          <span
            className="absolute -bottom-2 -right-2 flex size-7 items-center justify-center rounded-full ring-[3px] ring-sc-window"
            style={{ backgroundColor: GREEN }}
          >
            <CheckIcon className="size-4 text-white" strokeWidth={3} />
          </span>
        </div>

        <div className="flex flex-col items-center gap-1 text-center">
          <Text variant="large-strong" truncate className="max-w-[360px]">
            {result.name}
          </Text>
          <Text variant="small" color="secondary">
            {formatBytes(beforeSize)} → {formatBytes(result.size)}
            {delta > 0 ? ` · ${delta}% smaller` : ""}
          </Text>
          {note ? (
            <Text variant="small" color="tertiary">
              {note}
            </Text>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <MacButton onClick={() => void reveal(result.outputPath)}>
            <FolderOpenIcon className="size-4" />
            Reveal in Finder
          </MacButton>
          <MacButton onClick={() => void copyToClipboard(result.outputPath)}>
            <CopyIcon className="size-4" />
            Copy
          </MacButton>
        </div>
      </div>

      <FooterBar>
        <Text variant="small" color="tertiary" truncate className="min-w-0 flex-1">
          Saved to {result.dir}
        </Text>
        <MacButton variant="accent" onClick={onStartOver}>
          {startOverLabel}
        </MacButton>
      </FooterBar>
    </div>
  );
}
