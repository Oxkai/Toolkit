import { useCallback, useState } from "react";
import * as XLSX from "xlsx";
import mammoth from "mammoth";
import { useFileDrop, type DroppedEntry } from "../../lib/use-file-drop";
import { readFiles, getSaveInfo, htmlContentToPdf, base64ToUint8Array, pickFilesWith } from "../../lib/bridge";
import { ToolShell, EmptyDrop, ToolResultView, WorkingView } from "./tool-common";

/** Wrap a fragment in a print-friendly HTML document. */
function wrapHtml(fragment: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body { font-family: -apple-system, "Helvetica Neue", Arial, sans-serif; color: #111; margin: 36px; font-size: 12px; line-height: 1.5; }
    h1,h2,h3,h4 { margin: 14px 0 6px; line-height: 1.25; }
    p { margin: 0 0 8px; }
    table { border-collapse: collapse; width: 100%; margin: 8px 0 18px; }
    td, th { border: 1px solid #cfcfcf; padding: 4px 8px; text-align: left; }
    th { background: #f3f3f3; }
    img { max-width: 100%; }
    ul, ol { margin: 0 0 8px 20px; }
  </style></head><body>${fragment}</body></html>`;
}

interface Out {
  bytes: Uint8Array;
  dir: string;
  suggested: string;
}

function OfficeToPdfPane({
  title,
  acceptRe,
  acceptLabel,
  toHtml,
}: {
  title: string;
  acceptRe: RegExp;
  acceptLabel: string;
  toHtml: (bytes: Uint8Array, name: string) => Promise<string>;
}) {
  const [phase, setPhase] = useState<"empty" | "working" | "done">("empty");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [out, setOut] = useState<Out | null>(null);

  const load = useCallback(
    async (entry: { file?: File; path: string } | undefined) => {
      if (!entry) {
        return;
      }
      const nameForCheck = entry.path || entry.file?.name || "";
      if (!acceptRe.test(nameForCheck)) {
        setError(`This tool needs a ${acceptLabel} file.`);
        return;
      }
      setError(null);
      setLoading(true);
      try {
        let bytes: Uint8Array;
        let fname: string;
        let path: string | null;
        if (entry.path) {
          const [r] = await readFiles([entry.path]);
          bytes = base64ToUint8Array(r.dataBase64);
          fname = r.name;
          path = r.path;
        } else if (entry.file) {
          bytes = new Uint8Array(await entry.file.arrayBuffer());
          fname = entry.file.name;
          path = null;
        } else {
          return;
        }
        setPhase("working");
        const fragment = await toHtml(bytes, fname);
        const { dataBase64 } = await htmlContentToPdf(wrapHtml(fragment));
        const info = await getSaveInfo(path, "", "pdf");
        setOut({
          bytes: base64ToUint8Array(dataBase64),
          dir: info.dir,
          suggested: `${fname.replace(acceptRe, "")}.pdf`,
        });
        setPhase("done");
      } catch {
        setError("Couldn't convert that file. It may be an unsupported format.");
        setPhase("empty");
      } finally {
        setLoading(false);
      }
    },
    [acceptRe, acceptLabel, toHtml],
  );

  const onFiles = useCallback((entries: DroppedEntry[]) => void load(entries[0]), [load]);
  const { isDragOver, dropHandlers } = useFileDrop(onFiles);
  const browse = useCallback(async () => {
    const exts = acceptLabel.toLowerCase().split(" or ").map((e) => e.trim());
    const paths = await pickFilesWith(acceptLabel, exts);
    if (paths[0]) {
      await load({ path: paths[0] });
    }
  }, [acceptLabel, load]);

  const startOver = useCallback(() => {
    setOut(null);
    setError(null);
    setPhase("empty");
  }, []);

  return (
    <ToolShell title={title} isDragOver={isDragOver} dropHandlers={dropHandlers}>
      {phase === "working" ? (
        <WorkingView label="Converting to PDF…" />
      ) : phase === "done" && out ? (
        <ToolResultView
          bytes={out.bytes}
          suggestedName={out.suggested}
          dir={out.dir}
          subtitle="Converted to PDF"
          onStartOver={startOver}
          startOverLabel="Convert another"
          savedLabel="Convert another"
        />
      ) : (
        <EmptyDrop onBrowse={browse} loading={loading} error={error} isDragOver={isDragOver} tool={title} hint={`${acceptLabel} documents`} />
      )}
    </ToolShell>
  );
}

export function ExcelToPdfPane() {
  const toHtml = useCallback(async (bytes: Uint8Array) => {
    const wb = XLSX.read(bytes, { type: "array" });
    return wb.SheetNames.map((name) => {
      const table = XLSX.utils.sheet_to_html(wb.Sheets[name]);
      return `<h2>${name}</h2>${table}`;
    }).join("");
  }, []);
  return <OfficeToPdfPane title="Excel to PDF" acceptRe={/\.(xlsx|xls)$/i} acceptLabel="XLSX or XLS" toHtml={toHtml} />;
}

export function WordToPdfPane() {
  const toHtml = useCallback(async (bytes: Uint8Array) => {
    const copy = bytes.slice();
    const result = await mammoth.convertToHtml({ arrayBuffer: copy.buffer as ArrayBuffer });
    return result.value;
  }, []);
  return <OfficeToPdfPane title="Word to PDF" acceptRe={/\.(docx|doc)$/i} acceptLabel="DOCX or DOC" toHtml={toHtml} />;
}
