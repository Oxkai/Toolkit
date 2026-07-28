import { useCallback, useState } from "react";
import { Reorder } from "framer-motion";
import { CheckIcon, CopyIcon, GripVerticalIcon, Loader2Icon, RotateCcwIcon, RotateCwIcon, XIcon } from "./sf-icons";
import { Button, Text } from "@glaze/core/components";
import { cn } from "@glaze/core/utils";
import { useFileDrop, type DroppedEntry } from "../../lib/use-file-drop";
import { getPageCount, renderAllThumbnails, organizePages } from "../../lib/pdf-ops";
import { readFiles, getSaveInfo, base64ToUint8Array, pickFiles } from "../../lib/bridge";
import { ToolShell, EmptyDrop, FooterBar, ToolResultView, WorkingView, CARD, MacButton } from "./tool-common";
import { springSoft } from "../../lib/motion";

interface Doc {
  bytes: Uint8Array;
  pageCount: number;
  dir: string;
  suggested: string;
}
interface PageItem {
  id: string;
  original: number; // zero-based index into the source PDF
  thumbnail: string;
  rotation: number;
  selected: boolean;
}
type Phase = "empty" | "edit" | "working" | "done";

export function OrganizePane() {
  const [doc, setDoc] = useState<Doc | null>(null);
  const [items, setItems] = useState<PageItem[]>([]);
  const [phase, setPhase] = useState<Phase>("empty");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outBytes, setOutBytes] = useState<Uint8Array | null>(null);

  const loadPdf = useCallback(async (entry: { file?: File; path: string }) => {
    const nameForCheck = (entry.path || entry.file?.name || "").toLowerCase();
    if (!nameForCheck.endsWith(".pdf")) {
      setError("Organize needs a PDF file.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      let bytes: Uint8Array;
      let path: string | null;
      if (entry.path) {
        const [r] = await readFiles([entry.path]);
        bytes = base64ToUint8Array(r.dataBase64);
        path = r.path;
      } else if (entry.file) {
        bytes = new Uint8Array(await entry.file.arrayBuffer());
        path = null;
      } else {
        return;
      }
      const pageCount = await getPageCount(bytes);
      const info = await getSaveInfo(path, "_organized", "pdf");
      setDoc({ bytes, pageCount, dir: info.dir, suggested: info.filename });
      setItems(Array.from({ length: pageCount }, (_, i) => ({ id: crypto.randomUUID(), original: i, thumbnail: "", rotation: 0, selected: false })));
      setPhase("edit");
      void renderAllThumbnails(bytes, 150, (i, url) =>
        setItems((prev) => prev.map((p) => (p.original === i ? { ...p, thumbnail: url } : p))),
      );
    } catch {
      setError("Couldn't read that PDF — it may be corrupted.");
    } finally {
      setLoading(false);
    }
  }, []);

  const onFiles = useCallback((entries: DroppedEntry[]) => void loadPdf(entries[0]), [loadPdf]);
  const { isDragOver, dropHandlers } = useFileDrop(onFiles);
  const browse = useCallback(async () => {
    const paths = await pickFiles();
    if (paths[0]) {
      await loadPdf({ path: paths[0] });
    }
  }, [loadPdf]);

  const removeItem = (id: string) => setItems((prev) => prev.filter((p) => p.id !== id));

  const apply = useCallback(async () => {
    if (!doc || items.length === 0) {
      return;
    }
    setPhase("working");
    try {
      const out = await organizePages(doc.bytes, items.map((p) => ({ index: p.original, rotation: p.rotation })));
      setOutBytes(out);
      setPhase("done");
    } catch {
      setError("Couldn't build the PDF. Please try again.");
      setPhase("edit");
    }
  }, [doc, items]);

  const startOver = useCallback(() => {
    setDoc(null);
    setItems([]);
    setOutBytes(null);
    setError(null);
    setPhase("empty");
  }, []);

  // Back returns to the page grid with the arrangement still in place.
  const backToEdit = useCallback(() => {
    setError(null);
    setPhase("edit");
  }, []);

  const uniqueOriginals = new Set(items.map((item) => item.original)).size;
  const deleted = doc ? doc.pageCount - uniqueOriginals : 0;
  const duplicated = Math.max(0, items.length - uniqueOriginals);
  const selectedCount = items.filter((item) => item.selected).length;

  return (
    <ToolShell title="Organize PDF" isDragOver={isDragOver} dropHandlers={dropHandlers}>
      {phase === "empty" ? (
        <EmptyDrop onBrowse={browse} loading={loading} error={error} isDragOver={isDragOver} tool="Organize PDF" hint="PDF documents" />
      ) : phase === "working" ? (
        <WorkingView label="Applying changes…" />
      ) : phase === "done" && outBytes && doc ? (
        <ToolResultView
          bytes={outBytes}
          suggestedName={doc.suggested}
          dir={doc.dir}
          subtitle={`${items.length} pages${deleted > 0 ? ` · ${deleted} removed` : ""}${duplicated > 0 ? ` · ${duplicated} duplicated` : ""} · reordered`}
          onStartOver={startOver}
          onBack={backToEdit}
          startOverLabel="Organize another"
          savedLabel="Organize another"
        />
      ) : (
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex-1 overflow-y-auto px-5 py-4">
            <div className="mx-auto w-full max-w-[600px]">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <MacButton
                  onClick={() => {
                    const selectAll = selectedCount !== items.length;
                    setItems((prev) => prev.map((item) => ({ ...item, selected: selectAll })));
                  }}
                >
                  {selectedCount === items.length && items.length > 0 ? "Deselect All" : "Select All"}
                </MacButton>
                <MacButton
                  disabled={selectedCount === 0}
                  onClick={() =>
                    setItems((prev) =>
                      prev.flatMap((item) =>
                        item.selected
                          ? [item, { ...item, id: crypto.randomUUID(), selected: true }]
                          : [item],
                      ),
                    )
                  }
                >
                  <CopyIcon className="size-4" />
                  Duplicate
                </MacButton>
                <MacButton
                  disabled={selectedCount === 0}
                  onClick={() =>
                    setItems((prev) =>
                      prev.map((item) =>
                        item.selected ? { ...item, rotation: ((item.rotation - 90) % 360 + 360) % 360 } : item,
                      ),
                    )
                  }
                >
                  <RotateCcwIcon className="size-4" />
                  Left
                </MacButton>
                <MacButton
                  disabled={selectedCount === 0}
                  onClick={() =>
                    setItems((prev) =>
                      prev.map((item) =>
                        item.selected ? { ...item, rotation: (item.rotation + 90) % 360 } : item,
                      ),
                    )
                  }
                >
                  <RotateCwIcon className="size-4" />
                  Right
                </MacButton>
                <MacButton disabled={selectedCount === 0} onClick={() => setItems((prev) => prev.filter((item) => !item.selected))}>
                  Delete
                </MacButton>
              </div>
              <Reorder.Group
                axis="y"
                values={items}
                onReorder={setItems}
                className="flex flex-col overflow-hidden rounded-[12px]"
                style={{ backgroundColor: CARD }}
              >
                {items.map((item, index) => (
                  <PageRow
                    key={item.id}
                    item={item}
                    position={index + 1}
                    last={index === items.length - 1}
                    onToggle={() =>
                      setItems((prev) =>
                        prev.map((page) => (page.id === item.id ? { ...page, selected: !page.selected } : page)),
                      )
                    }
                    onRemove={() => removeItem(item.id)}
                  />
                ))}
              </Reorder.Group>
              <Text variant="small" color="tertiary" className="mt-2 px-1">
                Select pages for batch actions · drag to reorder · the new order is saved top to bottom.
              </Text>
            </div>
          </div>

          <FooterBar>
            <Text variant="small" color="tertiary">
              {items.length} pages{selectedCount > 0 ? ` · ${selectedCount} selected` : ""}{deleted > 0 ? ` · ${deleted} removed` : ""}{duplicated > 0 ? ` · ${duplicated} duplicated` : ""}
            </Text>
            <MacButton variant="accent" disabled={items.length === 0} onClick={apply}>
              Apply Changes
            </MacButton>
          </FooterBar>
        </div>
      )}
    </ToolShell>
  );
}

function PageRow({
  item,
  position,
  last,
  onToggle,
  onRemove,
}: {
  item: PageItem;
  position: number;
  last: boolean;
  onToggle: () => void;
  onRemove: () => void;
}) {
  return (
    <Reorder.Item
      value={item}
      id={item.id}
      whileDrag={{ scale: 1.01, boxShadow: "var(--sc-shadow-drag)", zIndex: 1 }}
      transition={springSoft}
      style={{ backgroundColor: CARD }}
      className="relative select-none"
    >
      <div className={cn("flex h-[68px] items-center gap-3 px-3 pr-2", last ? "" : "border-b border-separator")}>
        <button
          type="button"
          onClick={onToggle}
          className={cn(
            "flex size-[18px] shrink-0 items-center justify-center rounded-full border outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#0a84ff]/60",
            item.selected ? "border-transparent bg-[#0a84ff]" : "border-secondary hover:border-primary",
          )}
          aria-label={`${item.selected ? "Deselect" : "Select"} page ${item.original + 1}`}
        >
          {item.selected ? <CheckIcon className="size-3 text-white" strokeWidth={3.5} /> : null}
        </button>
        <GripVerticalIcon className="size-[18px] shrink-0 cursor-grab text-quaternary transition-colors hover:text-secondary active:cursor-grabbing" />
        <span className="flex h-[48px] w-[37px] shrink-0 items-center justify-center overflow-hidden rounded-[4px] bg-white ring-1 ring-black/10">
          {item.thumbnail ? (
            <img
              src={item.thumbnail}
              alt=""
              className="size-full object-cover transition-transform"
              style={{ transform: `rotate(${item.rotation}deg)` }}
              draggable={false}
            />
          ) : (
            <Loader2Icon className="size-4 animate-spin text-black/20" />
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <Text variant="strong">Position {position}</Text>
          <Text variant="small" color="tertiary">
            Page {item.original + 1} of the original{item.rotation ? ` · rotated ${item.rotation}°` : ""}
          </Text>
        </span>
        <Button
          variant="transparent"
          size="small"
          iconOnly
          className="!rounded-full text-tertiary hover:text-primary"
          aria-label={`Remove page ${item.original + 1}`}
          onClick={onRemove}
        >
          <XIcon className="size-[18px]" />
        </Button>
      </div>
    </Reorder.Item>
  );
}
