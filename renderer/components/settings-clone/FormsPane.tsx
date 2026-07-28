import { useCallback, useEffect, useState } from "react";
import { FileWarningIcon } from "./sf-icons";
import {
  Text,
  Input,
  Switch,
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@glaze/core/components";
import { getFormFields, fillForm, type FormField, type FieldValue } from "../../lib/pdf-forms";
import { useSinglePdf, ToolShell, EmptyDrop, FooterBar, ToolResultView, WorkingView, MacButton } from "./tool-common";

function pretty(name: string): string {
  const last = name.split(".").pop() ?? name;
  return last.replace(/\[\d+\]/g, "").replace(/[_-]+/g, " ").trim() || name;
}

export function FormsPane() {
  const { doc, loading, error, isDragOver, dropHandlers, browse, reset } = useSinglePdf("_filled");
  const [fields, setFields] = useState<FormField[] | null>(null);
  const [values, setValues] = useState<Record<string, FieldValue>>({});
  const [flatten, setFlatten] = useState(true);
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<Uint8Array | null>(null);

  useEffect(() => {
    if (!doc) {
      setFields(null);
      return;
    }
    let alive = true;
    void getFormFields(doc.bytes).then((fs) => {
      if (!alive) {
        return;
      }
      setFields(fs);
      const init: Record<string, FieldValue> = {};
      for (const f of fs) {
        init[f.name] = f.value;
      }
      setValues(init);
    });
    return () => {
      alive = false;
    };
  }, [doc]);

  const apply = useCallback(async () => {
    if (!doc) {
      return;
    }
    setBusy(true);
    try {
      setOut(await fillForm(doc.bytes, values, flatten));
    } finally {
      setBusy(false);
    }
  }, [doc, values, flatten]);

  const startOver = useCallback(() => {
    reset();
    setFields(null);
    setValues({});
    setOut(null);
  }, [reset]);

  const setValue = (name: string, v: FieldValue) => setValues((prev) => ({ ...prev, [name]: v }));

  return (
    <ToolShell title="PDF Forms" isDragOver={isDragOver} dropHandlers={dropHandlers}>
      {busy ? (
        <WorkingView label="Filling form…" />
      ) : out && doc ? (
        <ToolResultView
          bytes={out}
          suggestedName={doc.suggested}
          dir={doc.dir}
          subtitle={flatten ? "Form filled & flattened" : "Form filled (still editable)"}
          onStartOver={startOver}
          onBack={() => setOut(null)}
          startOverLabel="Fill another"
          savedLabel="Fill another"
        />
      ) : doc && fields === null ? (
        <WorkingView label="Reading form fields…" />
      ) : doc && fields && fields.length === 0 ? (
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
            <span className="flex size-[52px] items-center justify-center rounded-full" style={{ backgroundColor: "#ff9f0a" }}>
              <FileWarningIcon className="size-6 text-white" strokeWidth={2} />
            </span>
            <div className="flex flex-col items-center gap-1">
              <Text as="h2" variant="large-strong">
                No fillable fields
              </Text>
              <Text variant="small" color="secondary" className="max-w-[360px]">
                This PDF doesn&apos;t contain an interactive form (AcroForm). This tool fills existing form fields —
                it can&apos;t create new ones on a flat PDF.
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
      ) : doc && fields && fields.length > 0 ? (
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex min-h-0 flex-1 gap-6 px-6 py-5">
            <img
              src={doc.thumbnail}
              alt=""
              className="h-fit w-[150px] shrink-0 rounded-[8px] bg-white shadow-[var(--sc-shadow-preview)] ring-1 ring-black/20"
              draggable={false}
            />
            <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
              <Text variant="small" color="tertiary">
                {fields.length} {fields.length === 1 ? "field" : "fields"} detected
              </Text>
              {fields.map((f) => (
                <div key={f.name} className="flex flex-col gap-1.5">
                  {f.type === "checkbox" ? (
                    <div className="flex items-center justify-between">
                      <Text variant="small" color="secondary">
                        {pretty(f.name)}
                      </Text>
                      <Switch checked={Boolean(values[f.name])} onCheckedChange={(v) => setValue(f.name, v)} />
                    </div>
                  ) : (
                    <>
                      <Text variant="small" color="secondary">
                        {pretty(f.name)}
                      </Text>
                      {(f.type === "dropdown" || f.type === "radio") && f.options ? (
                        <Select value={String(values[f.name] ?? "")} onValueChange={(v) => setValue(f.name, v)}>
                          <SelectTrigger size="small" className="w-full">
                            <SelectValue placeholder="Choose…" />
                          </SelectTrigger>
                          <SelectContent>
                            {f.options.map((o) => (
                              <SelectItem key={o} value={o}>
                                {o}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <Input
                          size="small"
                          value={String(values[f.name] ?? "")}
                          onChange={(e) => setValue(f.name, e.target.value)}
                        />
                      )}
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>

          <FooterBar>
            <label className="flex items-center gap-2">
              <Switch checked={flatten} onCheckedChange={setFlatten} />
              <Text variant="small" color="tertiary">
                Flatten (lock values)
              </Text>
            </label>
            <MacButton variant="accent" onClick={apply}>
              Fill Form
            </MacButton>
          </FooterBar>
        </div>
      ) : (
        <EmptyDrop onBrowse={browse} loading={loading} error={error} isDragOver={isDragOver} tool="PDF Forms" hint="PDF documents containing form fields" />
      )}
    </ToolShell>
  );
}
