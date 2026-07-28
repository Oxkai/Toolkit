import { useCallback, useState } from "react";
import { Reorder } from "framer-motion";
import { GripVerticalIcon, XIcon } from "./sf-icons";
import { Button, Text } from "@glaze/core/components";
import { cn } from "@glaze/core/utils";
import { useFileDrop, type DroppedEntry } from "../../lib/use-file-drop";
import { imagesToPdf } from "../../lib/pdf-ops";
import { readFiles, getSaveInfo, base64ToUint8Array, pickFiles, formatBytes } from "../../lib/bridge";
import { ToolShell, EmptyDrop, FooterBar, ToolResultView, WorkingView, CARD, MacButton, ADD_MORE_WELL } from "./tool-common";
import { springSoft } from "../../lib/motion";

const IMAGE_RE = /\.(png|jpe?g)$/i;

interface ScanItem {
  id: string;
  name: string;
  path: string | null;
  size: number;
  bytes: Uint8Array;
  url: string;
}
type Phase = "edit" | "working" | "done";

function makeUrl(bytes: Uint8Array, name: string): string {
  const type = /\.png$/i.test(name) ? "image/png" : "image/jpeg";
  return URL.createObjectURL(new Blob([bytes.buffer as ArrayBuffer], { type }));
}

function ImagesToPdfPane({ title, suffix }: { title: string; suffix: string }) {
  const [items, setItems] = useState<ScanItem[]>([]);
  const [phase, setPhase] = useState<Phase>("edit");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [out, setOut] = useState<{ bytes: Uint8Array; dir: string; suggested: string } | null>(null);

  const addEntries = useCallback(async (entries: Array<{ file?: File; path: string }>) => {
    setError(null);
    setLoading(true);
    try {
      const loaded: ScanItem[] = [];
      let skipped = 0;
      for (const entry of entries) {
        const nameForCheck = entry.path || entry.file?.name || "";
        if (!IMAGE_RE.test(nameForCheck)) {
          skipped++;
          continue;
        }
        let bytes: Uint8Array;
        let name: string;
        let size: number;
        let path: string | null;
        if (entry.path) {
          const [r] = await readFiles([entry.path]);
          bytes = base64ToUint8Array(r.dataBase64);
          name = r.name;
          size = r.size;
          path = r.path;
        } else if (entry.file) {
          bytes = new Uint8Array(await entry.file.arrayBuffer());
          name = entry.file.name;
          size = entry.file.size;
          path = null;
        } else {
          continue;
        }
        loaded.push({ id: crypto.randomUUID(), name, path, size, bytes, url: makeUrl(bytes, name) });
      }
      if (loaded.length === 0) {
        setError(skipped > 0 ? "Create PDF accepts JPG or PNG images." : "Nothing to add.");
        return;
      }
      setItems((prev) => [...prev, ...loaded]);
    } catch {
      setError("Couldn't read one or more images.");
    } finally {
      setLoading(false);
    }
  }, []);

  const onFiles = useCallback((entries: DroppedEntry[]) => void addEntries(entries), [addEntries]);
  const { isDragOver, dropHandlers } = useFileDrop(onFiles);
  const browse = useCallback(async () => {
    const paths = await pickFiles();
    if (paths.length > 0) {
      await addEntries(paths.map((path) => ({ path })));
    }
  }, [addEntries]);

  const removeItem = (id: string) => setItems((prev) => prev.filter((i) => i.id !== id));
  const totalSize = items.reduce((s, i) => s + i.size, 0);

  const create = useCallback(async () => {
    if (items.length === 0) {
      return;
    }
    setPhase("working");
    try {
      const bytes = await imagesToPdf(items.map((i) => i.bytes), items.map((i) => i.name));
      const firstPath = items.find((i) => i.path)?.path ?? null;
      const info = await getSaveInfo(firstPath, suffix, "pdf");
      setOut({ bytes, dir: info.dir, suggested: info.filename });
      setPhase("done");
    } catch {
      setError("Couldn't create the PDF. Please try again.");
      setPhase("edit");
    }
  }, [items, suffix]);

  const startOver = useCallback(() => {
    setItems([]);
    setOut(null);
    setError(null);
    setPhase("edit");
  }, []);

  // Back returns to the image list with the dropped images still loaded.
  const backToEdit = useCallback(() => {
    setError(null);
    setPhase("edit");
  }, []);

  return (
    <ToolShell title={title} isDragOver={isDragOver} dropHandlers={dropHandlers}>
      {phase === "working" ? (
        <WorkingView label="Creating PDF…" />
      ) : phase === "done" && out ? (
        <ToolResultView
          bytes={out.bytes}
          suggestedName={out.suggested}
          dir={out.dir}
          subtitle={`${items.length} ${items.length === 1 ? "image" : "images"} · one page each`}
          onStartOver={startOver}
          onBack={backToEdit}
          startOverLabel="Create another"
          savedLabel="Create another"
        />
      ) : items.length === 0 ? (
        <EmptyDrop onBrowse={browse} loading={loading} error={error} isDragOver={isDragOver} tool={title} action="Browse Images" hint="JPEG, PNG, HEIC, TIFF, and WebP formats" />
      ) : (
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex-1 overflow-y-auto px-5 py-5">
            <div className="mx-auto flex min-h-full w-full max-w-[600px] flex-col gap-2.5">
              <Text as="h2" variant="large-strong" className="px-1">
                {items.length} {items.length === 1 ? "image" : "images"}
              </Text>

              <Reorder.Group
                axis="y"
                values={items}
                onReorder={setItems}
                className="flex flex-col overflow-hidden rounded-[12px]"
                style={{ backgroundColor: CARD }}
              >
                {items.map((item, index) => (
                  <ImageRow
                    key={item.id}
                    item={item}
                    last={index === items.length - 1}
                    onRemove={() => removeItem(item.id)}
                  />
                ))}
              </Reorder.Group>

              <Text variant="small" color="tertiary" className="px-1">
                Drag to reorder · each image becomes one page, top to bottom.
              </Text>

              <button
                type="button"
                onClick={browse}
                className={cn(ADD_MORE_WELL, "mt-1 min-h-[110px] flex-1")}
              >
                <Text variant="small" color="secondary">
                  Add more images
                </Text>
                <Text variant="small" color="tertiary">
                  Drop JPG or PNG here, or click
                </Text>
              </button>
            </div>
          </div>

          <FooterBar>
            <Text variant="small" color="tertiary">
              {items.length} {items.length === 1 ? "image" : "images"} · {formatBytes(totalSize)}
            </Text>
            <MacButton variant="accent" disabled={items.length === 0} onClick={create}>
              Create PDF
            </MacButton>
          </FooterBar>
        </div>
      )}
    </ToolShell>
  );
}

export function JpgToPdfPane() {
  return <ImagesToPdfPane title="Create PDF" suffix="" />;
}

function ImageRow({ item, last, onRemove }: { item: ScanItem; last: boolean; onRemove: () => void }) {
  return (
    <Reorder.Item
      value={item}
      id={item.id}
      whileDrag={{ scale: 1.01, boxShadow: "var(--sc-shadow-drag)", zIndex: 1 }}
      transition={springSoft}
      style={{ backgroundColor: CARD }}
      className="relative select-none"
    >
      <div className={cn("flex h-[58px] items-center gap-3 px-3 pr-2", last ? "" : "border-b border-separator")}>
        <GripVerticalIcon className="size-[18px] shrink-0 cursor-grab text-quaternary transition-colors hover:text-secondary active:cursor-grabbing" />
        <span className="h-[44px] w-[44px] shrink-0 overflow-hidden rounded-[4px] bg-control ring-1 ring-black/10">
          <img src={item.url} alt="" className="size-full object-cover" draggable={false} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <Text variant="strong" truncate>
            {item.name}
          </Text>
          <Text variant="small" color="tertiary">
            {formatBytes(item.size)}
          </Text>
        </span>
        <Button
          variant="transparent"
          size="small"
          iconOnly
          className="!rounded-full text-tertiary hover:text-primary"
          aria-label={`Remove ${item.name}`}
          onClick={onRemove}
        >
          <XIcon className="size-[18px]" />
        </Button>
      </div>
    </Reorder.Item>
  );
}
