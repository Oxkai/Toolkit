import { useCallback, useState } from "react";
import { FileWarningIcon } from "./sf-icons";
import { Text } from "@glaze/core/components";
import { useFileDrop, type DroppedEntry } from "../../lib/use-file-drop";
import { repair } from "../../lib/pdf-ops";
import { readFiles, getSaveInfo, base64ToUint8Array, pickFiles, formatBytes } from "../../lib/bridge";
import { ToolShell, EmptyDrop, FooterBar, ToolResultView, WorkingView, MacButton } from "./tool-common";

interface Out {
  bytes: Uint8Array;
  beforeSize: number;
  dir: string;
  suggested: string;
}
type Phase = "empty" | "working" | "done" | "failed";

export function RepairPane() {
  const [phase, setPhase] = useState<Phase>("empty");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [out, setOut] = useState<Out | null>(null);

  const loadPdf = useCallback(async (entry: { file?: File; path: string }) => {
    const nameForCheck = (entry.path || entry.file?.name || "").toLowerCase();
    if (!nameForCheck.endsWith(".pdf")) {
      setError("Repair needs a PDF file.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      let bytes: Uint8Array;
      let path: string | null;
      let size: number;
      if (entry.path) {
        const [r] = await readFiles([entry.path]);
        bytes = base64ToUint8Array(r.dataBase64);
        path = r.path;
        size = r.size;
      } else if (entry.file) {
        bytes = new Uint8Array(await entry.file.arrayBuffer());
        path = null;
        size = entry.file.size;
      } else {
        return;
      }
      setPhase("working");
      const info = await getSaveInfo(path, "_repaired", "pdf");
      try {
        const repaired = await repair(bytes);
        setOut({ bytes: repaired, beforeSize: size, dir: info.dir, suggested: info.filename });
        setPhase("done");
      } catch {
        setPhase("failed");
      }
    } catch {
      setError("Couldn't read that file.");
      setPhase("empty");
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

  const startOver = useCallback(() => {
    setOut(null);
    setError(null);
    setPhase("empty");
  }, []);

  return (
    <ToolShell title="Repair PDF" isDragOver={isDragOver} dropHandlers={dropHandlers}>
      {phase === "working" ? (
        <WorkingView label="Repairing…" />
      ) : phase === "done" && out ? (
        <ToolResultView
          bytes={out.bytes}
          suggestedName={out.suggested}
          dir={out.dir}
          subtitle={`Rebuilt a clean copy · ${formatBytes(out.beforeSize)} → ${formatBytes(out.bytes.length)}`}
          onStartOver={startOver}
          startOverLabel="Repair another"
          savedLabel="Repair another"
        />
      ) : phase === "failed" ? (
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
            <span className="flex size-[52px] items-center justify-center rounded-full" style={{ backgroundColor: "#ff9f0a" }}>
              <FileWarningIcon className="size-6 text-white" strokeWidth={2} />
            </span>
            <div className="flex flex-col items-center gap-1">
              <Text as="h2" variant="large-strong">
                Couldn&apos;t repair this PDF
              </Text>
              <Text variant="small" color="secondary" className="max-w-[360px]">
                The file is too damaged to parse. Structural repair can fix malformed PDFs, but it can&apos;t recover data
                that&apos;s been lost or truncated.
              </Text>
            </div>
          </div>
          <FooterBar>
            <span />
            <MacButton variant="accent" onClick={startOver}>
              Try Another File
            </MacButton>
          </FooterBar>
        </div>
      ) : (
        <EmptyDrop onBrowse={browse} loading={loading} error={error} isDragOver={isDragOver} tool="Repair PDF" hint="Damaged or unreadable PDF documents" />
      )}
    </ToolShell>
  );
}
