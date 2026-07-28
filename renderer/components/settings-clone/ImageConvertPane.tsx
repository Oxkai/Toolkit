import { useCallback, useState } from "react";
import { CheckIcon, FolderOpenIcon, XIcon, Loader2Icon } from "./sf-icons";
import { Text, SegmentedControl, SegmentedControlItem, Button } from "@glaze/core/components";
import { useFileDrop, type DroppedEntry } from "../../lib/use-file-drop";
import {
  imageProbe,
  imageConvert,
  reveal,
  pickFilesWith,
  formatBytes,
  type ImageInfo,
} from "../../lib/bridge";
import { ToolShell, EmptyDrop, FooterBar, WorkingView, MacButton, GREEN } from "./tool-common";
import { useStepBack } from "./nav";

const IMAGE_EXTS = [
  "jpg", "jpeg", "png", "webp", "heic", "heif", "tiff", "tif", "gif", "bmp",
  "jp2", "jxl", "psd", "cr2", "nef", "arw", "dng", "raw",
];
const IMAGE_RE = /\.(jpe?g|png|webp|heic|heif|tiff?|gif|bmp|jp2|jxl|psd|cr2|nef|arw|dng|raw)$/i;

interface Item extends ImageInfo {
  id: string;
  path: string;
}
type Phase = "edit" | "working" | "done";

function convMessage(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/CWEBP_MISSING/.test(m)) {
    return "WebP encoder not found. Install it with: brew install webp";
  }
  return "Couldn't convert one or more images. Try a different format.";
}

export function ImageConvertPane() {
  const [items, setItems] = useState<Item[]>([]);
  const [phase, setPhase] = useState<Phase>("edit");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ext, setExt] = useState("jpg");
  const [progress, setProgress] = useState(0);
  const [savedDir, setSavedDir] = useState<string | null>(null);

  const addPaths = useCallback(async (paths: string[]) => {
    const valid = paths.filter((p) => IMAGE_RE.test(p));
    if (valid.length === 0) {
      setError("Drop image files (JPG, PNG, HEIC, WEBP, TIFF…).");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const probed = await Promise.all(
        valid.map(async (path) => {
          const info = await imageProbe(path);
          return { ...info, id: crypto.randomUUID(), path };
        }),
      );
      setItems((prev) => [...prev, ...probed]);
    } catch {
      setError("Couldn't read one or more images.");
    } finally {
      setLoading(false);
    }
  }, []);

  const onFiles = useCallback(
    (entries: DroppedEntry[]) => void addPaths(entries.map((e) => e.path).filter(Boolean)),
    [addPaths],
  );
  const { isDragOver, dropHandlers } = useFileDrop(onFiles);
  const browse = useCallback(async () => {
    const paths = await pickFilesWith("Image", IMAGE_EXTS);
    if (paths.length > 0) {
      await addPaths(paths);
    }
  }, [addPaths]);

  const removeItem = (id: string) => setItems((prev) => prev.filter((i) => i.id !== id));
  const totalSize = items.reduce((s, i) => s + i.size, 0);

  const convertAll = useCallback(async () => {
    if (items.length === 0) {
      return;
    }
    setPhase("working");
    setProgress(0);
    setError(null);
    try {
      let lastDir = "";
      for (let i = 0; i < items.length; i++) {
        const r = await imageConvert(items[i].path, ext);
        lastDir = r.dir;
        setProgress((i + 1) / items.length);
      }
      setSavedDir(lastDir);
      setPhase("done");
    } catch (e) {
      setError(convMessage(e));
      setPhase("edit");
    }
  }, [items, ext]);

  const startOver = useCallback(() => {
    setItems([]);
    setSavedDir(null);
    setError(null);
    setProgress(0);
    setPhase("edit");
  }, []);

  // Back returns to the image list with the dropped images still loaded.
  const backToEdit = useCallback(() => {
    setError(null);
    setPhase("edit");
  }, []);

  return (
    <ToolShell title="Convert Image" isDragOver={isDragOver} dropHandlers={dropHandlers}>
      {phase === "working" ? (
        <WorkingView label={`Converting to ${ext.toUpperCase()}… ${Math.round(progress * 100)}%`} />
      ) : phase === "done" && savedDir ? (
        <BatchResult count={items.length} ext={ext} dir={savedDir} onStartOver={startOver} onBack={backToEdit} />
      ) : items.length === 0 ? (
        <EmptyDrop onBrowse={browse} loading={loading} error={error} isDragOver={isDragOver} tool="Convert Image" action="Browse Images" hint="JPEG, PNG, HEIC, TIFF, and WebP formats" />
      ) : (
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex-1 overflow-y-auto px-5 py-5">
            <div className="mx-auto flex w-full max-w-[640px] flex-col gap-3">
              <Text as="h2" variant="large-strong" className="px-1">
                {items.length} {items.length === 1 ? "image" : "images"}
              </Text>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(110px,1fr))] gap-3">
                {items.map((item) => (
                  <ImageCard key={item.id} item={item} onRemove={() => removeItem(item.id)} />
                ))}
                <button
                  type="button"
                  onClick={browse}
                  className="group flex aspect-square flex-col items-center justify-center gap-1.5 rounded-[8px] bg-control-subtle text-center outline-none transition-colors hover:bg-control"
                >
                  {loading ? (
                    <Loader2Icon className="size-5 animate-spin text-secondary" />
                  ) : (
                    <Text variant="small" color="tertiary">
                      Add more
                    </Text>
                  )}
                </button>
              </div>
            </div>
          </div>
          <FooterBar>
            <div className="flex items-center gap-3">
              <Text variant="small" color="tertiary">
                {items.length} {items.length === 1 ? "image" : "images"} · {formatBytes(totalSize)}
              </Text>
              <SegmentedControl value={ext} onValueChange={(v) => setExt(v)} size="small">
                <SegmentedControlItem value="jpg">JPG</SegmentedControlItem>
                <SegmentedControlItem value="png">PNG</SegmentedControlItem>
                <SegmentedControlItem value="webp">WEBP</SegmentedControlItem>
                <SegmentedControlItem value="heic">HEIC</SegmentedControlItem>
                <SegmentedControlItem value="tiff">TIFF</SegmentedControlItem>
              </SegmentedControl>
            </div>
            <MacButton variant="accent" disabled={items.length === 0} onClick={convertAll}>
              Convert to {ext.toUpperCase()}
            </MacButton>
          </FooterBar>
        </div>
      )}
    </ToolShell>
  );
}

function ImageCard({ item, onRemove }: { item: Item; onRemove: () => void }) {
  return (
    <div className="group relative flex flex-col items-center gap-1.5" style={{ backgroundColor: "transparent" }}>
      <div className="relative w-full overflow-hidden rounded-[6px] bg-sc-media-plate ring-1 ring-black/20" style={{ aspectRatio: "1 / 1" }}>
        {item.posterUrl ? (
          <img src={item.posterUrl} alt="" className="size-full object-cover" draggable={false} />
        ) : (
          <div className="flex size-full items-center justify-center">
            <Loader2Icon className="size-4 animate-spin text-tertiary" />
          </div>
        )}
        <Button
          variant="transparent"
          size="small"
          iconOnly
          className="!absolute right-1 top-1 !size-5 !rounded-full bg-black/50 text-white opacity-0 transition-opacity group-hover:opacity-100"
          aria-label={`Remove ${item.name}`}
          onClick={onRemove}
        >
          <XIcon className="size-3" />
        </Button>
      </div>
      <span className="flex w-full flex-col items-center">
        <Text variant="small" truncate className="max-w-full">
          {item.name}
        </Text>
        <Text variant="small" color="tertiary">
          {item.format.toUpperCase()}
        </Text>
      </span>
    </div>
  );
}

function BatchResult({
  count,
  ext,
  dir,
  onStartOver,
  onBack,
}: {
  count: number;
  ext: string;
  dir: string;
  onStartOver: () => void;
  /** One step back to the image list, keeping what was dropped. */
  onBack: () => void;
}) {
  useStepBack(true, onBack);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
        <span className="flex size-[72px] items-center justify-center rounded-full" style={{ backgroundColor: GREEN }}>
          <CheckIcon className="size-9 text-white" />
        </span>
        <div className="flex flex-col gap-1">
          <Text variant="large-strong">
            {count} {count === 1 ? "image" : "images"} converted
          </Text>
          <Text variant="small" color="secondary">
            Saved as {ext.toUpperCase()} in the source folder.
          </Text>
        </div>
        <MacButton onClick={() => void reveal(dir)}>
          <FolderOpenIcon className="size-4" />
          Reveal in Finder
        </MacButton>
      </div>
      <FooterBar>
        <Text variant="small" color="tertiary" truncate className="min-w-0 flex-1">
          Saved to {dir}
        </Text>
        <MacButton variant="accent" onClick={onStartOver}>
          Convert more
        </MacButton>
      </FooterBar>
    </div>
  );
}
