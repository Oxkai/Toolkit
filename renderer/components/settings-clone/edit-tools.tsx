import { useState, type CSSProperties, type ReactNode } from "react";
import { RotateCcwIcon, RotateCwIcon } from "./sf-icons";
import {
  Text,
  Input,
  Slider,
  Switch,
  SegmentedControl,
  SegmentedControlItem,
} from "@glaze/core/components";
import { cn } from "@glaze/core/utils";
import { rotatePdf, addPageNumbers, watermarkText, cropPdf, type NumberPosition } from "../../lib/pdf-ops";
import {
  useSinglePdf,
  ToolShell,
  EmptyDrop,
  FooterBar,
  ToolResultView,
  WorkingView,
  ACCENT,
  MacButton,
  PdfPreviewButton,
  type SinglePdf,
} from "./tool-common";

/* Shared two-column layout: preview on the left, controls on the right, pinned footer. */
function OptionsLayout({
  preview,
  children,
  footer,
}: {
  preview: ReactNode;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-1 items-center justify-center gap-8 px-8">
        <div className="flex h-[230px] w-[190px] shrink-0 items-center justify-center">{preview}</div>
        <div className="flex w-full max-w-[300px] flex-col gap-4">{children}</div>
      </div>
      <FooterBar>{footer}</FooterBar>
    </div>
  );
}

function PagePreview({ doc, style, overlay }: { doc: SinglePdf; style?: CSSProperties; overlay?: ReactNode }) {
  return (
    <div className="relative" style={style}>
      <img
        src={doc.thumbnail}
        alt=""
        className="w-[150px] rounded-[6px] bg-white shadow-[var(--sc-shadow-preview)] ring-1 ring-black/20"
        draggable={false}
      />
      {overlay}
    </div>
  );
}

/* ── Rotate ─────────────────────────────────────────────────────────────── */

export function RotatePane() {
  const { doc, loading, error, isDragOver, dropHandlers, browse, reset } = useSinglePdf("_rotated");
  const [deg, setDeg] = useState(0);
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<Uint8Array | null>(null);

  const apply = async () => {
    if (!doc) {
      return;
    }
    setBusy(true);
    try {
      setOut(await rotatePdf(doc.bytes, deg));
    } finally {
      setBusy(false);
    }
  };
  const startOver = () => {
    reset();
    setOut(null);
    setDeg(0);
  };

  return (
    <ToolShell title="Rotate PDF" isDragOver={isDragOver} dropHandlers={dropHandlers}>
      {busy ? (
        <WorkingView label="Rotating…" />
      ) : out && doc ? (
        <ToolResultView
          bytes={out}
          suggestedName={doc.suggested}
          dir={doc.dir}
          subtitle={`${doc.pageCount} pages · rotated ${deg}°`}
          onStartOver={startOver}
          onBack={() => setOut(null)}
          startOverLabel="Rotate another"
          savedLabel="Rotate another"
        />
      ) : doc ? (
        <OptionsLayout
          preview={<PagePreview doc={doc} style={{ transform: `rotate(${deg}deg)`, transition: "transform 0.2s" }} />}
          footer={
            <>
              <Text variant="small" color="tertiary">
                {doc.pageCount} pages · {deg}°
              </Text>
              <div className="flex shrink-0 items-center gap-2">
                <PdfPreviewButton bytes={doc.bytes} title={doc.name} />
                <MacButton variant="accent" disabled={deg === 0} onClick={apply}>
                  Apply Rotation
                </MacButton>
              </div>
            </>
          }
        >
          <Text variant="small" color="secondary">
            Rotate all pages
          </Text>
          <div className="flex gap-2">
            <MacButton className="flex-1" onClick={() => setDeg((d) => (d + 270) % 360)}>
              <RotateCcwIcon className="size-4" />
              Left
            </MacButton>
            <MacButton className="flex-1" onClick={() => setDeg((d) => (d + 90) % 360)}>
              <RotateCwIcon className="size-4" />
              Right
            </MacButton>
          </div>
        </OptionsLayout>
      ) : (
        <EmptyDrop onBrowse={browse} loading={loading} error={error} isDragOver={isDragOver} tool="Rotate PDF" hint="PDF documents" />
      )}
    </ToolShell>
  );
}

/* ── Page numbers ───────────────────────────────────────────────────────── */

export function PageNumbersPane() {
  const { doc, loading, error, isDragOver, dropHandlers, browse, reset } = useSinglePdf("_numbered");
  const [vert, setVert] = useState<"top" | "bottom">("bottom");
  const [horiz, setHoriz] = useState<"left" | "center" | "right">("center");
  const [start, setStart] = useState(1);
  const [withTotal, setWithTotal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<Uint8Array | null>(null);

  const apply = async () => {
    if (!doc) {
      return;
    }
    setBusy(true);
    try {
      setOut(
        await addPageNumbers(doc.bytes, {
          position: `${vert}-${horiz}` as NumberPosition,
          start,
          fontSize: 12,
          withTotal,
        }),
      );
    } finally {
      setBusy(false);
    }
  };
  const startOver = () => {
    reset();
    setOut(null);
  };

  return (
    <ToolShell title="Page numbers" isDragOver={isDragOver} dropHandlers={dropHandlers}>
      {busy ? (
        <WorkingView label="Adding page numbers…" />
      ) : out && doc ? (
        <ToolResultView
          bytes={out}
          suggestedName={doc.suggested}
          dir={doc.dir}
          subtitle={`${doc.pageCount} pages numbered`}
          onStartOver={startOver}
          onBack={() => setOut(null)}
          startOverLabel="Number another"
          savedLabel="Number another"
        />
      ) : doc ? (
        <OptionsLayout
          preview={
            <PagePreview
              doc={doc}
              overlay={
                <span
                  className={cn(
                    "absolute rounded bg-black/70 px-1.5 py-0.5 text-white",
                    vert === "top" ? "top-2" : "bottom-2",
                    horiz === "left" ? "left-2" : horiz === "right" ? "right-2" : "left-1/2 -translate-x-1/2",
                  )}
                  style={{ fontSize: 9 }}
                >
                  {withTotal ? `${start} / ${start + doc.pageCount - 1}` : `${start}`}
                </span>
              }
            />
          }
          footer={
            <>
              <Text variant="small" color="tertiary">
                {doc.pageCount} pages
              </Text>
              <div className="flex shrink-0 items-center gap-2">
                <PdfPreviewButton bytes={doc.bytes} title={doc.name} />
                <MacButton variant="accent" onClick={apply}>
                  Add Numbers
                </MacButton>
              </div>
            </>
          }
        >
          <div className="flex flex-col gap-1.5">
            <Text variant="small" color="secondary">
              Position
            </Text>
            <SegmentedControl value={vert} onValueChange={(v) => setVert(v as "top" | "bottom")} size="small">
              <SegmentedControlItem value="top">Top</SegmentedControlItem>
              <SegmentedControlItem value="bottom">Bottom</SegmentedControlItem>
            </SegmentedControl>
            <SegmentedControl value={horiz} onValueChange={(v) => setHoriz(v as "left" | "center" | "right")} size="small">
              <SegmentedControlItem value="left">Left</SegmentedControlItem>
              <SegmentedControlItem value="center">Center</SegmentedControlItem>
              <SegmentedControlItem value="right">Right</SegmentedControlItem>
            </SegmentedControl>
          </div>
          <div className="flex items-center justify-between">
            <Text variant="small" color="secondary">
              Start at
            </Text>
            <Input
              type="number"
              size="small"
              className="w-[72px]"
              value={String(start)}
              onChange={(e) => setStart(Math.max(0, Number(e.target.value) || 0))}
            />
          </div>
          <div className="flex items-center justify-between">
            <Text variant="small" color="secondary">
              Show total (1 / N)
            </Text>
            <Switch checked={withTotal} onCheckedChange={setWithTotal} />
          </div>
        </OptionsLayout>
      ) : (
        <EmptyDrop onBrowse={browse} loading={loading} error={error} isDragOver={isDragOver} tool="Page numbers" hint="PDF documents" />
      )}
    </ToolShell>
  );
}

/* ── Watermark ──────────────────────────────────────────────────────────── */

export function WatermarkPane() {
  const { doc, loading, error, isDragOver, dropHandlers, browse, reset } = useSinglePdf("_watermarked");
  const [text, setText] = useState("CONFIDENTIAL");
  const [opacity, setOpacity] = useState(25);
  const [diagonal, setDiagonal] = useState(true);
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<Uint8Array | null>(null);

  const apply = async () => {
    if (!doc || !text.trim()) {
      return;
    }
    setBusy(true);
    try {
      setOut(await watermarkText(doc.bytes, { text: text.trim(), fontSize: 48, opacity: opacity / 100, diagonal }));
    } finally {
      setBusy(false);
    }
  };
  const startOver = () => {
    reset();
    setOut(null);
  };

  return (
    <ToolShell title="Watermark" isDragOver={isDragOver} dropHandlers={dropHandlers}>
      {busy ? (
        <WorkingView label="Applying watermark…" />
      ) : out && doc ? (
        <ToolResultView
          bytes={out}
          suggestedName={doc.suggested}
          dir={doc.dir}
          subtitle={`Watermarked ${doc.pageCount} pages`}
          onStartOver={startOver}
          onBack={() => setOut(null)}
          startOverLabel="Watermark another"
          savedLabel="Watermark another"
        />
      ) : doc ? (
        <OptionsLayout
          preview={
            <PagePreview
              doc={doc}
              overlay={
                <span
                  className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
                  style={{ opacity: opacity / 100 }}
                >
                  <span
                    className="whitespace-nowrap font-bold text-neutral-500"
                    style={{ fontSize: 13, transform: diagonal ? "rotate(-45deg)" : "none" }}
                  >
                    {text || "CONFIDENTIAL"}
                  </span>
                </span>
              }
            />
          }
          footer={
            <>
              <Text variant="small" color="tertiary">
                {doc.pageCount} pages
              </Text>
              <div className="flex shrink-0 items-center gap-2">
                <PdfPreviewButton bytes={doc.bytes} title={doc.name} />
                <MacButton variant="accent" disabled={!text.trim()} onClick={apply}>
                  Add Watermark
                </MacButton>
              </div>
            </>
          }
        >
          <div className="flex flex-col gap-1.5">
            <Text variant="small" color="secondary">
              Text
            </Text>
            <Input value={text} size="small" onChange={(e) => setText(e.target.value)} placeholder="CONFIDENTIAL" />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <Text variant="small" color="secondary">
                Opacity
              </Text>
              <Text variant="small" color="tertiary">
                {opacity}%
              </Text>
            </div>
            <Slider
              variant="filled"
              size="small"
              min={5}
              max={60}
              step={5}
              value={[opacity]}
              onValueChange={(v) => setOpacity(v[0] ?? opacity)}
            />
          </div>
          <div className="flex items-center justify-between">
            <Text variant="small" color="secondary">
              Diagonal
            </Text>
            <Switch checked={diagonal} onCheckedChange={setDiagonal} />
          </div>
        </OptionsLayout>
      ) : (
        <EmptyDrop onBrowse={browse} loading={loading} error={error} isDragOver={isDragOver} tool="Watermark" hint="PDF documents" />
      )}
    </ToolShell>
  );
}

/* ── Crop ───────────────────────────────────────────────────────────────── */

export function CropPane() {
  const { doc, loading, error, isDragOver, dropHandlers, browse, reset } = useSinglePdf("_cropped");
  const [margin, setMargin] = useState(10);
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<Uint8Array | null>(null);

  const apply = async () => {
    if (!doc) {
      return;
    }
    const m = margin / 100;
    setBusy(true);
    try {
      setOut(await cropPdf(doc.bytes, { top: m, right: m, bottom: m, left: m }));
    } finally {
      setBusy(false);
    }
  };
  const startOver = () => {
    reset();
    setOut(null);
    setMargin(10);
  };

  return (
    <ToolShell title="Crop PDF" isDragOver={isDragOver} dropHandlers={dropHandlers}>
      {busy ? (
        <WorkingView label="Cropping…" />
      ) : out && doc ? (
        <ToolResultView
          bytes={out}
          suggestedName={doc.suggested}
          dir={doc.dir}
          subtitle={`Cropped ${margin}% margin · ${doc.pageCount} pages`}
          onStartOver={startOver}
          onBack={() => setOut(null)}
          startOverLabel="Crop another"
          savedLabel="Crop another"
        />
      ) : doc ? (
        <OptionsLayout
          preview={
            <PagePreview
              doc={doc}
              overlay={
                <span
                  className="pointer-events-none absolute rounded-[2px] border-2 border-dashed"
                  style={{
                    inset: `${margin}%`,
                    borderColor: ACCENT,
                    backgroundColor: "rgba(10,132,255,0.08)",
                  }}
                />
              }
            />
          }
          footer={
            <>
              <Text variant="small" color="tertiary">
                {doc.pageCount} pages
              </Text>
              <div className="flex shrink-0 items-center gap-2">
                <PdfPreviewButton bytes={doc.bytes} title={doc.name} />
                <MacButton variant="accent" disabled={margin === 0} onClick={apply}>
                  Crop PDF
                </MacButton>
              </div>
            </>
          }
        >
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <Text variant="small" color="secondary">
                Margin to remove
              </Text>
              <Text variant="small" color="tertiary">
                {margin}%
              </Text>
            </div>
            <Slider
              variant="filled"
              size="small"
              min={0}
              max={40}
              step={1}
              value={[margin]}
              onValueChange={(v) => setMargin(v[0] ?? margin)}
            />
            <Text variant="small" color="tertiary">
              Trims an even margin from every side of every page.
            </Text>
          </div>
        </OptionsLayout>
      ) : (
        <EmptyDrop onBrowse={browse} loading={loading} error={error} isDragOver={isDragOver} tool="Crop PDF" hint="PDF documents" />
      )}
    </ToolShell>
  );
}
