import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertCircleIcon, Music2Icon, PlayIcon, PauseIcon } from "./sf-icons";
import {
  Text,
  Slider,
  Callout,
  SegmentedControl,
  SegmentedControlItem,
} from "@glaze/core/components";
import { videoProcess, formatBytes, type VideoResult } from "../../lib/bridge";
import { ToolShell, EmptyDrop, WorkingView, FooterBar, MacButton } from "./tool-common";
import { useSingleVideo, VideoResultView, fmtTime, type LoadedVideo } from "./video-common";

/* ── shared building blocks ─────────────────────────────────────────────── */

function runMessage(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/FFMPEG_MISSING/.test(m)) {
    return "FFmpeg isn't installed. Install it with: brew install ffmpeg";
  }
  return "Couldn't process this video. Try a different file or setting.";
}

function metaLine(video: LoadedVideo): string {
  const parts: string[] = [];
  if (video.hasVideo && video.width) {
    parts.push(`${video.width}×${video.height}`);
  }
  if (video.duration) {
    parts.push(fmtTime(video.duration));
  }
  parts.push(formatBytes(video.size));
  return parts.join(" · ");
}

/** Poster + metadata header with a scrollable controls area and pinned footer. */
function Stage({
  video,
  posterOverlay,
  footer,
  children,
}: {
  video: LoadedVideo;
  posterOverlay?: ReactNode;
  footer: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="mx-auto flex w-full max-w-[520px] flex-col items-center gap-5">
          {video.hasVideo && video.posterUrl ? (
            <div
              className="relative overflow-hidden rounded-[10px] bg-black shadow-[var(--sc-shadow-preview)] ring-1 ring-black/30"
              style={{
                width: "min(340px, 100%)",
                aspectRatio: video.width && video.height ? `${video.width} / ${video.height}` : "16 / 9",
              }}
            >
              <img src={video.posterUrl} alt="" className="size-full object-cover" draggable={false} />
              {posterOverlay}
            </div>
          ) : (
            <div className="flex size-[120px] items-center justify-center rounded-[14px] bg-control-subtle">
              <Music2Icon className="size-12 text-tertiary" />
            </div>
          )}

          <div className="flex flex-col items-center gap-0.5 text-center">
            <Text variant="strong" truncate className="max-w-[380px]">
              {video.name}
            </Text>
            <Text variant="small" color="tertiary">
              {metaLine(video)}
            </Text>
          </div>

          <div className="flex w-full flex-col gap-3">{children}</div>
        </div>
      </div>
      {footer}
    </div>
  );
}

function Controls({ children }: { children: ReactNode }) {
  return <div className="flex w-full flex-col gap-4 rounded-[12px] bg-sc-card p-4">{children}</div>;
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <Text variant="small" color="secondary">
          {label}
        </Text>
        {hint ? (
          <Text variant="small" color="tertiary">
            {hint}
          </Text>
        ) : null}
      </div>
      {children}
    </div>
  );
}

function ActionButton({ label, disabled, onClick }: { label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <MacButton variant="accent" disabled={disabled} onClick={onClick}>
      {label}
    </MacButton>
  );
}

function ErrorNote({ message }: { message: string | null }) {
  if (!message) {
    return null;
  }
  return (
    <Callout color="red" icon={<AlertCircleIcon className="size-4" />} className="text-left">
      {message}
    </Callout>
  );
}

/**
 * Every video pane shares this exact state machine: empty → edit → working →
 * result. `render` supplies only the tool-specific editing UI; the result and
 * working screens are identical across all six tools.
 */
function useVideoTool() {
  const v = useSingleVideo();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<VideoResult | null>(null);
  const [runErr, setRunErr] = useState<string | null>(null);

  const run = async (
    op: Parameters<typeof videoProcess>[0],
    options: Record<string, unknown>,
  ) => {
    if (!v.video) {
      return;
    }
    setBusy(true);
    setRunErr(null);
    try {
      const r = await videoProcess(op, v.video.path, options);
      setResult(r);
    } catch (e) {
      setRunErr(runMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const startOver = () => {
    setResult(null);
    setRunErr(null);
    v.reset();
  };

  // Back drops the result but keeps the loaded video, so the toolbar arrow
  // returns to this tool's options instead of all the way to the drop zone.
  const backToOptions = () => {
    setResult(null);
    setRunErr(null);
  };

  return { v, busy, result, runErr, run, startOver, backToOptions };
}

/* ── 1. Trim ─────────────────────────────────────────────────────────────── */

export function TrimVideoPane() {
  const { v, busy, result, runErr, run, startOver, backToOptions } = useVideoTool();

  return (
    <ToolShell title="Trim Video" isDragOver={v.isDragOver} dropHandlers={v.dropHandlers}>
      {result ? (
        <VideoResultView result={result} beforeSize={v.video?.size ?? 0} onStartOver={startOver} onBack={backToOptions} />
      ) : busy ? (
        <WorkingView label="Trimming video…" />
      ) : !v.video ? (
        <EmptyDrop onBrowse={v.browse} loading={v.loading} error={v.error} isDragOver={v.isDragOver} tool="Trim Video" action="Browse Video" hint="MP4, MOV, M4V, AVI, and MKV formats" />
      ) : (
        <TrimEditor
          key={v.video.path}
          video={v.video}
          error={runErr}
          onTrim={(start, end) => void run("trim", { start, end })}
        />
      )}
    </ToolShell>
  );
}

/** Build a playable file:// URL from an absolute path (encodes spaces etc.). */
function fileUrl(p: string): string {
  return "file://" + p.split("/").map(encodeURIComponent).join("/");
}

/**
 * A proper trimmer: a full-width playable video on top, and a timeline with
 * draggable handles on both ends to chop the clip. Dragging a handle scrubs the
 * frame; the playhead tracks playback and playback stops at the out-point so you
 * preview exactly what you'll keep.
 */
function TrimEditor({
  video,
  error,
  onTrim,
}: {
  video: LoadedVideo;
  error: string | null;
  onTrim: (start: number, end: number) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [duration, setDuration] = useState(video.duration || 0.001);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(video.duration || 0.001);
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [drag, setDrag] = useState<null | "start" | "end" | "seek">(null);
  const [loadFailed, setLoadFailed] = useState(false);

  // Latest values for the window drag listeners (avoids stale closures).
  const s = useRef({ start, end, duration });
  s.current = { start, end, duration };

  const seek = (t: number) => {
    const c = Math.max(0, Math.min(t, s.current.duration));
    const vid = videoRef.current;
    if (vid) {
      vid.currentTime = c;
    }
    setCurrent(c);
  };

  const pxToTime = (clientX: number) => {
    const el = trackRef.current;
    if (!el) {
      return 0;
    }
    const r = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    return ratio * s.current.duration;
  };

  useEffect(() => {
    if (!drag) {
      return;
    }
    const onMove = (e: PointerEvent) => {
      const t = pxToTime(e.clientX);
      const st = s.current;
      if (drag === "start") {
        const ns = Math.max(0, Math.min(t, st.end - 0.1));
        setStart(ns);
        seek(ns);
      } else if (drag === "end") {
        const ne = Math.min(st.duration, Math.max(t, st.start + 0.1));
        setEnd(ne);
        seek(ne);
      } else {
        seek(t);
      }
    };
    const onUp = () => setDrag(null);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [drag]);

  const togglePlay = () => {
    const vid = videoRef.current;
    if (!vid) {
      return;
    }
    if (playing) {
      vid.pause();
      return;
    }
    if (current < start || current >= end - 0.03) {
      seek(start);
    }
    void vid.play();
  };

  const onTimeUpdate = () => {
    const vid = videoRef.current;
    if (!vid) {
      return;
    }
    if (vid.currentTime >= s.current.end) {
      vid.pause();
      seek(s.current.end);
      return;
    }
    setCurrent(vid.currentTime);
  };

  const pct = (t: number) => `${(t / duration) * 100}%`;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Player — sits in the same padded, rounded frame as the drop box. */}
      <div className="min-h-0 flex-1 p-3">
        <div className="relative h-full overflow-hidden rounded-[12px] bg-black">
        {loadFailed ? (
          <div className="absolute inset-0 flex items-center justify-center px-6 text-center">
            <Text variant="small" color="tertiary">
              Couldn't load a preview for this format — you can still set the trim points below.
            </Text>
          </div>
        ) : (
          <video
            ref={videoRef}
            src={fileUrl(video.path)}
            className="absolute inset-0 size-full object-contain"
            playsInline
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              if (isFinite(d) && d > 0) {
                setDuration(d);
                setEnd((prev) => (prev <= 0 || prev > d ? d : prev));
              }
            }}
            onTimeUpdate={onTimeUpdate}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onError={() => setLoadFailed(true)}
            onClick={togglePlay}
          />
        )}
        {!playing && !loadFailed ? (
          <button
            type="button"
            onClick={togglePlay}
            className="absolute inset-0 flex items-center justify-center"
            aria-label="Play"
          >
            <span className="flex size-14 items-center justify-center rounded-full bg-black/45 ring-1 ring-white/20 backdrop-blur-sm transition-transform hover:scale-105">
              <PlayIcon className="ml-1 size-7 text-white" fill="currentColor" />
            </span>
          </button>
        ) : null}
        </div>
      </div>

      {/* Transport + timeline */}
      <div className="shrink-0 border-t border-separator px-4 pb-3 pt-3">
        <div className="mb-2.5 flex items-center gap-3">
          <button
            type="button"
            onClick={togglePlay}
            className="flex size-8 items-center justify-center rounded-full bg-control text-primary transition-colors hover:bg-control-active"
            aria-label={playing ? "Pause" : "Play"}
          >
            {playing ? (
              <PauseIcon className="size-4" fill="currentColor" />
            ) : (
              <PlayIcon className="ml-0.5 size-4" fill="currentColor" />
            )}
          </button>
          <Text variant="small" color="secondary">
            {fmtTime(current)} / {fmtTime(duration)}
          </Text>
          <span className="ml-auto">
            <Text variant="small" color="tertiary">
              Keeping {fmtTime(start)} – {fmtTime(end)}
            </Text>
          </span>
        </div>

        {/* Timeline with dual trim handles. */}
        <div
          ref={trackRef}
          className="relative h-12 cursor-pointer select-none overflow-hidden rounded-[8px] bg-sc-raised"
          onPointerDown={(e) => {
            setDrag("seek");
            seek(pxToTime(e.clientX));
          }}
        >
          {/* Dim the trimmed-away regions. */}
          <div className="pointer-events-none absolute inset-y-0 left-0 bg-black/55" style={{ width: pct(start) }} />
          <div className="pointer-events-none absolute inset-y-0 right-0 bg-black/55" style={{ left: pct(end) }} />
          {/* Kept region outline. */}
          <div
            className="pointer-events-none absolute inset-y-0 border-y-2 border-[#0a84ff]"
            style={{ left: pct(start), right: `calc(100% - ${pct(end)})` }}
          />
          {/* Playhead. */}
          <div className="pointer-events-none absolute inset-y-0 w-[2px] bg-foreground" style={{ left: pct(current) }} />
          {/* Left handle. */}
          <div
            onPointerDown={(e) => {
              e.stopPropagation();
              setDrag("start");
            }}
            className="absolute inset-y-0 -ml-2 flex w-4 cursor-ew-resize items-center justify-center rounded-l-[6px] bg-[#0a84ff]"
            style={{ left: pct(start) }}
          >
            <span className="h-4 w-[2px] rounded-full bg-white/85" />
          </div>
          {/* Right handle. */}
          <div
            onPointerDown={(e) => {
              e.stopPropagation();
              setDrag("end");
            }}
            className="absolute inset-y-0 -ml-2 flex w-4 cursor-ew-resize items-center justify-center rounded-r-[6px] bg-[#0a84ff]"
            style={{ left: pct(end) }}
          >
            <span className="h-4 w-[2px] rounded-full bg-white/85" />
          </div>
        </div>
      </div>

      {/* Footer action */}
      <FooterBar>
        <Text variant="small" color="tertiary">
          Clip length {fmtTime(Math.max(0, end - start))}
        </Text>
        <div className="flex items-center gap-3">
          {error ? (
            <Text variant="small" className="text-support-red">
              {error}
            </Text>
          ) : null}
          <ActionButton label="Trim Video" disabled={end - start < 0.1} onClick={() => onTrim(start, end)} />
        </div>
      </FooterBar>
    </div>
  );
}

/* ── 2. Crop ─────────────────────────────────────────────────────────────── */

export function CropVideoPane() {
  const { v, busy, result, runErr, run, startOver, backToOptions } = useVideoTool();
  const [x, setX] = useState(0);
  const [y, setY] = useState(0);
  const [w, setW] = useState(0);
  const [h, setH] = useState(0);

  useEffect(() => {
    if (v.video) {
      setX(0);
      setY(0);
      setW(v.video.width);
      setH(v.video.height);
    }
  }, [v.video]);

  const vw = v.video?.width ?? 0;
  const vh = v.video?.height ?? 0;

  return (
    <ToolShell title="Crop Video" isDragOver={v.isDragOver} dropHandlers={v.dropHandlers}>
      {result ? (
        <VideoResultView result={result} beforeSize={v.video?.size ?? 0} onStartOver={startOver} onBack={backToOptions} />
      ) : busy ? (
        <WorkingView label="Cropping video…" />
      ) : !v.video ? (
        <EmptyDrop onBrowse={v.browse} loading={v.loading} error={v.error} isDragOver={v.isDragOver} tool="Crop Video" action="Browse Video" hint="MP4, MOV, M4V, AVI, and MKV formats" />
      ) : (
        <Stage
          video={v.video}
          posterOverlay={
            <div
              className="pointer-events-none absolute border-2 border-[#0a84ff]"
              style={{
                left: `${(x / vw) * 100}%`,
                top: `${(y / vh) * 100}%`,
                width: `${(w / vw) * 100}%`,
                height: `${(h / vh) * 100}%`,
                boxShadow: "0 0 0 100vmax rgba(0,0,0,0.45)",
              }}
            />
          }
          footer={
            <FooterBar>
              <Text variant="small" color="tertiary">
                Output {Math.round(w)}×{Math.round(h)}
              </Text>
              <ActionButton
                label="Crop Video"
                disabled={w < 16 || h < 16}
                onClick={() => void run("crop", { x, y, w, h })}
              />
            </FooterBar>
          }
        >
          <Controls>
            <Field label="Width" hint={`${Math.round(w)} px`}>
              <Slider variant="filled" size="small" min={16} max={vw} step={2} value={[w]} onValueChange={(vals) => setW(Math.min(vals[0] ?? w, vw - x))} />
            </Field>
            <Field label="Height" hint={`${Math.round(h)} px`}>
              <Slider variant="filled" size="small" min={16} max={vh} step={2} value={[h]} onValueChange={(vals) => setH(Math.min(vals[0] ?? h, vh - y))} />
            </Field>
            <Field label="X offset" hint={`${Math.round(x)} px`}>
              <Slider variant="filled" size="small" min={0} max={Math.max(0, vw - 16)} step={2} value={[x]} onValueChange={(vals) => setX(Math.min(vals[0] ?? x, vw - w))} />
            </Field>
            <Field label="Y offset" hint={`${Math.round(y)} px`}>
              <Slider variant="filled" size="small" min={0} max={Math.max(0, vh - 16)} step={2} value={[y]} onValueChange={(vals) => setY(Math.min(vals[0] ?? y, vh - h))} />
            </Field>
          </Controls>
          <ErrorNote message={runErr} />
        </Stage>
      )}
    </ToolShell>
  );
}

/* ── 3. Compress ─────────────────────────────────────────────────────────── */

export function CompressVideoPane() {
  const { v, busy, result, runErr, run, startOver, backToOptions } = useVideoTool();
  const [quality, setQuality] = useState(55);
  const crf = Math.round(32 - (quality / 100) * 14); // 100% → CRF 18, 0% → CRF 32

  return (
    <ToolShell title="Compress Video" isDragOver={v.isDragOver} dropHandlers={v.dropHandlers}>
      {result ? (
        <VideoResultView result={result} beforeSize={v.video?.size ?? 0} note={`H.264 · CRF ${crf}`} onStartOver={startOver} onBack={backToOptions} />
      ) : busy ? (
        <WorkingView label="Compressing video…" />
      ) : !v.video ? (
        <EmptyDrop onBrowse={v.browse} loading={v.loading} error={v.error} isDragOver={v.isDragOver} tool="Compress Video" action="Browse Video" hint="MP4, MOV, M4V, AVI, and MKV formats" />
      ) : (
        <Stage
          video={v.video}
          footer={
            <FooterBar>
              <Text variant="small" color="tertiary">
                H.264 · CRF {crf}
              </Text>
              <ActionButton label="Compress Video" onClick={() => void run("compress", { crf })} />
            </FooterBar>
          }
        >
          <Controls>
            <Field label="Quality" hint={`${quality}%`}>
              <Slider variant="filled" size="small" min={0} max={100} step={5} value={[quality]} onValueChange={(vals) => setQuality(vals[0] ?? quality)} />
              <div className="flex justify-between">
                <Text variant="small" color="tertiary">
                  Smaller file
                </Text>
                <Text variant="small" color="tertiary">
                  Better quality
                </Text>
              </div>
            </Field>
          </Controls>
          <ErrorNote message={runErr} />
        </Stage>
      )}
    </ToolShell>
  );
}

/* ── 4. Convert ──────────────────────────────────────────────────────────── */

export function ConvertVideoPane() {
  const { v, busy, result, runErr, run, startOver, backToOptions } = useVideoTool();
  const [ext, setExt] = useState("mp4");

  return (
    <ToolShell title="Convert Video" isDragOver={v.isDragOver} dropHandlers={v.dropHandlers}>
      {result ? (
        <VideoResultView result={result} beforeSize={v.video?.size ?? 0} onStartOver={startOver} onBack={backToOptions} />
      ) : busy ? (
        <WorkingView label={`Converting to ${ext.toUpperCase()}…`} />
      ) : !v.video ? (
        <EmptyDrop onBrowse={v.browse} loading={v.loading} error={v.error} isDragOver={v.isDragOver} tool="Convert Video" action="Browse Video" hint="MP4, MOV, M4V, AVI, and MKV formats" />
      ) : (
        <Stage
          video={v.video}
          footer={
            <FooterBar>
              <Text variant="small" color="tertiary">
                From {v.video.format.toUpperCase()}
              </Text>
              <ActionButton label={`Convert to ${ext.toUpperCase()}`} onClick={() => void run("convert", { ext })} />
            </FooterBar>
          }
        >
          <Controls>
            <Field label="Convert to">
              <SegmentedControl value={ext} onValueChange={(val) => setExt(val)} size="small">
                <SegmentedControlItem value="mp4">MP4</SegmentedControlItem>
                <SegmentedControlItem value="mov">MOV</SegmentedControlItem>
                <SegmentedControlItem value="mkv">MKV</SegmentedControlItem>
                <SegmentedControlItem value="webm">WEBM</SegmentedControlItem>
              </SegmentedControl>
            </Field>
          </Controls>
          <ErrorNote message={runErr} />
        </Stage>
      )}
    </ToolShell>
  );
}

/* ── 5. Extract Audio ────────────────────────────────────────────────────── */

export function ExtractAudioPane() {
  const { v, busy, result, runErr, run, startOver, backToOptions } = useVideoTool();
  const [ext, setExt] = useState("mp3");
  const noAudio = Boolean(v.video && !v.video.hasAudio);

  return (
    <ToolShell title="Extract Audio" isDragOver={v.isDragOver} dropHandlers={v.dropHandlers}>
      {result ? (
        <VideoResultView result={result} beforeSize={v.video?.size ?? 0} isAudio onStartOver={startOver} onBack={backToOptions} startOverLabel="Extract another" />
      ) : busy ? (
        <WorkingView label="Extracting audio…" />
      ) : !v.video ? (
        <EmptyDrop onBrowse={v.browse} loading={v.loading} error={v.error} isDragOver={v.isDragOver} tool="Extract Audio" action="Browse Video" hint="MP4, MOV, M4V, AVI, and MKV formats" />
      ) : (
        <Stage
          video={v.video}
          footer={
            <FooterBar>
              <Text variant="small" color="tertiary">
                {noAudio ? "No audio track" : `${ext.toUpperCase()} audio`}
              </Text>
              <ActionButton label="Extract Audio" disabled={noAudio} onClick={() => void run("extract-audio", { ext })} />
            </FooterBar>
          }
        >
          <Controls>
            <Field label="Audio format">
              <SegmentedControl value={ext} onValueChange={(val) => setExt(val)} size="small">
                <SegmentedControlItem value="mp3">MP3</SegmentedControlItem>
                <SegmentedControlItem value="m4a">M4A</SegmentedControlItem>
                <SegmentedControlItem value="wav">WAV</SegmentedControlItem>
              </SegmentedControl>
            </Field>
            {noAudio ? (
              <Text variant="small" color="tertiary">
                This video has no audio track to extract.
              </Text>
            ) : null}
          </Controls>
          <ErrorNote message={runErr} />
        </Stage>
      )}
    </ToolShell>
  );
}

/* ── 6. Video → GIF ──────────────────────────────────────────────────────── */

export function VideoToGifPane() {
  const { v, busy, result, runErr, run, startOver, backToOptions } = useVideoTool();
  const [fps, setFps] = useState(12);
  const [width, setWidth] = useState(480);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);

  useEffect(() => {
    if (v.video) {
      setStart(0);
      setEnd(Math.min(v.video.duration, 5));
    }
  }, [v.video]);

  const long = end - start > 10;

  return (
    <ToolShell title="Video to GIF" isDragOver={v.isDragOver} dropHandlers={v.dropHandlers}>
      {result ? (
        <VideoResultView result={result} beforeSize={v.video?.size ?? 0} onStartOver={startOver} onBack={backToOptions} startOverLabel="Make another" />
      ) : busy ? (
        <WorkingView label="Rendering GIF…" />
      ) : !v.video ? (
        <EmptyDrop onBrowse={v.browse} loading={v.loading} error={v.error} isDragOver={v.isDragOver} tool="Video to GIF" action="Browse Video" hint="MP4, MOV, M4V, AVI, and MKV formats" />
      ) : (
        <Stage
          video={v.video}
          footer={
            <FooterBar>
              <Text variant="small" color="tertiary">
                {fmtTime(Math.max(0, end - start))} · {fps} fps · {width}px
              </Text>
              <ActionButton label="Create GIF" disabled={end - start < 0.1} onClick={() => void run("gif", { fps, width, start, end })} />
            </FooterBar>
          }
        >
          <Controls>
            <Field label="Start" hint={fmtTime(start)}>
              <Slider variant="filled" size="small" min={0} max={v.video.duration} step={0.1} value={[start]} onValueChange={(vals) => setStart(Math.min(vals[0] ?? 0, end - 0.1))} />
            </Field>
            <Field label="End" hint={fmtTime(end)}>
              <Slider variant="filled" size="small" min={0} max={v.video.duration} step={0.1} value={[end]} onValueChange={(vals) => setEnd(Math.max(vals[0] ?? 0, start + 0.1))} />
            </Field>
            <Field label="Frame rate" hint={`${fps} fps`}>
              <Slider variant="filled" size="small" min={5} max={24} step={1} value={[fps]} onValueChange={(vals) => setFps(vals[0] ?? fps)} />
            </Field>
            <Field label="Width">
              <SegmentedControl value={String(width)} onValueChange={(val) => setWidth(Number(val))} size="small">
                <SegmentedControlItem value="240">240</SegmentedControlItem>
                <SegmentedControlItem value="360">360</SegmentedControlItem>
                <SegmentedControlItem value="480">480</SegmentedControlItem>
                <SegmentedControlItem value="640">640</SegmentedControlItem>
              </SegmentedControl>
            </Field>
            {long ? (
              <Text variant="small" color="tertiary">
                Long clips make large GIFs — keep it short for a smaller file.
              </Text>
            ) : null}
          </Controls>
          <ErrorNote message={runErr} />
        </Stage>
      )}
    </ToolShell>
  );
}
