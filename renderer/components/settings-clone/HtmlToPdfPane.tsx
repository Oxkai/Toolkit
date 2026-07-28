import { useCallback, useState } from "react";
import { AlertCircleIcon } from "./sf-icons";
import { Text, Callout } from "@glaze/core/components";
import { useFileDrop } from "../../lib/use-file-drop";
import { htmlToPdf, getSaveInfo, base64ToUint8Array } from "../../lib/bridge";
import { ToolShell, ToolResultView, WorkingView } from "./tool-common";

function hostName(url: string): string {
  try {
    const u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    return u.hostname.replace(/^www\./, "") || "webpage";
  } catch {
    return "webpage";
  }
}

type Phase = "input" | "working" | "done";

export function HtmlToPdfPane() {
  const [url, setUrl] = useState("");
  const [phase, setPhase] = useState<Phase>("input");
  const [error, setError] = useState<string | null>(null);
  const [out, setOut] = useState<{ bytes: Uint8Array; dir: string; suggested: string } | null>(null);
  const { isDragOver, dropHandlers } = useFileDrop(() => {});

  const convert = useCallback(async () => {
    const u = url.trim();
    if (!u) {
      return;
    }
    setError(null);
    setPhase("working");
    try {
      const { dataBase64 } = await htmlToPdf(u);
      const bytes = base64ToUint8Array(dataBase64);
      const info = await getSaveInfo(null, "", "pdf");
      setOut({ bytes, dir: info.dir, suggested: `${hostName(u)}.pdf` });
      setPhase("done");
    } catch {
      setError("Couldn't load that page. Check the URL and your connection.");
      setPhase("input");
    }
  }, [url]);

  const startOver = useCallback(() => {
    setUrl("");
    setOut(null);
    setError(null);
    setPhase("input");
  }, []);

  // Back returns to the URL field with what was typed still there.
  const backToInput = useCallback(() => {
    setError(null);
    setPhase("input");
  }, []);

  return (
    <ToolShell title="HTML to PDF" isDragOver={isDragOver} dropHandlers={dropHandlers}>
      {phase === "working" ? (
        <WorkingView label="Rendering page…" />
      ) : phase === "done" && out ? (
        <ToolResultView
          bytes={out.bytes}
          suggestedName={out.suggested}
          dir={out.dir}
          subtitle="Captured from a web page"
          onStartOver={startOver}
          onBack={backToInput}
          startOverLabel="Convert another"
          savedLabel="Convert another"
        />
      ) : (
        <div className="h-full p-3">
          <div className="flex h-full flex-col items-center justify-center gap-5 rounded-[12px] bg-control-subtle px-8 text-center">
            <div className="flex flex-col gap-1">
              <Text variant="large-strong">Webpage to PDF</Text>
              <Text variant="small" color="secondary">
                Paste a public URL and convert the page to a PDF.
              </Text>
            </div>
            <div className="flex w-full max-w-[480px] items-center gap-2">
              {/* macOS-style text field: hairline border, subtle fill, blue focus ring. */}
              <input
                value={url}
                autoFocus
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                placeholder="https://example.com"
                className="h-[24px] min-w-0 flex-1 rounded-[6px] border border-primary bg-control-subtle px-2.5 text-primary outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-tertiary focus:border-[#0a84ff] focus:shadow-[0_0_0_3px_rgba(10,132,255,0.30)]"
                style={{ fontSize: 13 }}
                onChange={(e) => setUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    void convert();
                  }
                }}
              />
              {/* macOS prominent push button: system-blue with a soft top-lit gradient. */}
              <button
                type="button"
                disabled={!url.trim()}
                onClick={convert}
                className="flex h-[24px] shrink-0 items-center rounded-[6px] px-4 text-[13px] font-medium text-white transition-opacity duration-100 active:opacity-80 disabled:opacity-40"
                style={{
                  fontSize: 13,
                  background: "linear-gradient(180deg, #2b93ff 0%, #0a84ff 100%)",
                  boxShadow: "0 0.5px 1px rgba(0,0,0,0.3), inset 0 0.5px 0 rgba(255,255,255,0.25)",
                }}
              >
                Convert
              </button>
            </div>
            {error ? (
              <Callout color="red" icon={<AlertCircleIcon className="size-4" />} className="max-w-[480px] text-left">
                {error}
              </Callout>
            ) : null}
          </div>
        </div>
      )}
    </ToolShell>
  );
}
