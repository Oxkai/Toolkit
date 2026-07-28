import { useCallback, useState } from "react";
import { LockIcon, AlertCircleIcon } from "./sf-icons";
import { Text, Input, Callout } from "@glaze/core/components";
import { useFileDrop, type DroppedEntry } from "../../lib/use-file-drop";
import {
  readFiles,
  getSaveInfo,
  base64ToUint8Array,
  uint8ArrayToBase64,
  pickFiles,
  protectPdf,
  unlockPdf,
} from "../../lib/bridge";
import { useSinglePdf, ToolShell, EmptyDrop, FooterBar, ToolResultView, WorkingView, ACCENT, MacButton } from "./tool-common";

/* ── Protect ────────────────────────────────────────────────────────────── */

export function ProtectPane() {
  const { doc, loading, error, isDragOver, dropHandlers, browse, reset } = useSinglePdf("_protected");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<Uint8Array | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const canApply = Boolean(doc) && pw.length >= 4 && pw === pw2;

  const apply = async () => {
    if (!doc || !canApply) {
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const { dataBase64 } = await protectPdf(uint8ArrayToBase64(doc.bytes), pw);
      setOut(base64ToUint8Array(dataBase64));
    } catch {
      setErr("Couldn't protect the PDF. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  const startOver = () => {
    reset();
    setOut(null);
    setPw("");
    setPw2("");
    setErr(null);
  };

  const mismatch = pw.length > 0 && pw2.length > 0 && pw !== pw2;

  return (
    <ToolShell title="Protect PDF" isDragOver={isDragOver} dropHandlers={dropHandlers}>
      {busy ? (
        <WorkingView label="Encrypting…" />
      ) : out && doc ? (
        <ToolResultView
          bytes={out}
          suggestedName={doc.suggested}
          dir={doc.dir}
          subtitle="Password protected · AES-256"
          onStartOver={startOver}
          onBack={() => setOut(null)}
          startOverLabel="Protect another"
          savedLabel="Protect another"
          noPreview
        />
      ) : doc ? (
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex flex-1 items-center justify-center gap-8 px-8">
            <img
              src={doc.thumbnail}
              alt=""
              className="w-[130px] shrink-0 rounded-[8px] bg-white shadow-[var(--sc-shadow-preview)] ring-1 ring-black/20"
              draggable={false}
            />
            <div className="flex w-full max-w-[300px] flex-col gap-3">
              <Text variant="large-strong">Set a password</Text>
              <Input type="password" size="small" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} />
              <Input
                type="password"
                size="small"
                placeholder="Confirm password"
                value={pw2}
                onChange={(e) => setPw2(e.target.value)}
              />
              <Text variant="small" color={mismatch ? "red" : "tertiary"}>
                {mismatch ? "Passwords don't match" : "At least 4 characters. You'll need this to open the PDF."}
              </Text>
              {err ? (
                <Callout color="red" icon={<AlertCircleIcon className="size-4" />}>
                  {err}
                </Callout>
              ) : null}
            </div>
          </div>
          <FooterBar>
            <Text variant="small" color="tertiary">
              {doc.pageCount} pages
            </Text>
            <MacButton variant="accent" disabled={!canApply} onClick={apply}>
              Protect PDF
            </MacButton>
          </FooterBar>
        </div>
      ) : (
        <EmptyDrop onBrowse={browse} loading={loading} error={error} isDragOver={isDragOver} tool="Protect PDF" hint="PDF documents" />
      )}
    </ToolShell>
  );
}

/* ── Unlock ─────────────────────────────────────────────────────────────── */

interface Locked {
  bytes: Uint8Array;
  name: string;
  dir: string;
  suggested: string;
}

export function UnlockPane() {
  const [input, setInput] = useState<Locked | null>(null);
  const [pw, setPw] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<Uint8Array | null>(null);

  const load = useCallback(async (entry: { file?: File; path: string } | undefined) => {
    const nameForCheck = (entry?.path || entry?.file?.name || "").toLowerCase();
    if (!nameForCheck.endsWith(".pdf")) {
      setErr("Unlock needs a PDF file.");
      return;
    }
    setErr(null);
    setLoading(true);
    try {
      let bytes: Uint8Array;
      let name: string;
      let path: string | null;
      if (entry?.path) {
        const [r] = await readFiles([entry.path]);
        bytes = base64ToUint8Array(r.dataBase64);
        name = r.name;
        path = r.path;
      } else if (entry?.file) {
        bytes = new Uint8Array(await entry.file.arrayBuffer());
        name = entry.file.name;
        path = null;
      } else {
        return;
      }
      const info = await getSaveInfo(path, "_unlocked", "pdf");
      setInput({ bytes, name, dir: info.dir, suggested: info.filename });
    } catch {
      setErr("Couldn't read that file.");
    } finally {
      setLoading(false);
    }
  }, []);

  const onFiles = useCallback((entries: DroppedEntry[]) => void load(entries[0]), [load]);
  const { isDragOver, dropHandlers } = useFileDrop(onFiles);
  const browse = useCallback(async () => {
    const paths = await pickFiles();
    if (paths[0]) {
      await load({ path: paths[0] });
    }
  }, [load]);

  const apply = async () => {
    if (!input) {
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const { dataBase64 } = await unlockPdf(uint8ArrayToBase64(input.bytes), pw);
      setOut(base64ToUint8Array(dataBase64));
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      setErr(/WRONG_PASSWORD/.test(msg) ? "Incorrect password — try again." : "Couldn't unlock this PDF.");
    } finally {
      setBusy(false);
    }
  };
  const startOver = () => {
    setInput(null);
    setOut(null);
    setPw("");
    setErr(null);
  };

  return (
    <ToolShell title="Unlock PDF" isDragOver={isDragOver} dropHandlers={dropHandlers}>
      {busy ? (
        <WorkingView label="Removing password…" />
      ) : out && input ? (
        <ToolResultView
          bytes={out}
          suggestedName={input.suggested}
          dir={input.dir}
          subtitle="Password removed"
          onStartOver={startOver}
          onBack={() => setOut(null)}
          startOverLabel="Unlock another"
          savedLabel="Unlock another"
        />
      ) : input ? (
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8">
            <span className="flex size-[56px] items-center justify-center rounded-full" style={{ backgroundColor: ACCENT }}>
              <LockIcon className="size-7 text-white" strokeWidth={2} />
            </span>
            <div className="flex flex-col items-center gap-1 text-center">
              <Text as="h2" variant="large-strong" truncate className="max-w-[340px]">
                {input.name}
              </Text>
              <Text variant="small" color="secondary">
                Enter the password to remove protection.
              </Text>
            </div>
            <Input
              type="password"
              size="small"
              autoFocus
              placeholder="Password"
              className="w-[260px]"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  void apply();
                }
              }}
            />
            {err ? (
              <Callout color="red" icon={<AlertCircleIcon className="size-4" />} className="max-w-[300px]">
                {err}
              </Callout>
            ) : null}
          </div>
          <FooterBar>
            <button type="button" onClick={startOver} className="shrink-0 outline-none">
              <Text variant="small" color="tertiary" className="hover:text-primary">
                Choose another file
              </Text>
            </button>
            <MacButton variant="accent" onClick={apply}>
              Unlock PDF
            </MacButton>
          </FooterBar>
        </div>
      ) : (
        <EmptyDrop onBrowse={browse} loading={loading} error={err} isDragOver={isDragOver} tool="Unlock PDF" hint="Password-protected PDF documents" />
      )}
    </ToolShell>
  );
}
