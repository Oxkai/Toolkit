import { useCallback, useState } from "react";
import { Loader2Icon } from "lucide-react";
import { Toolbar, ToolbarContent, ToolbarTitle } from "@glaze/core/components";
import { cn } from "@glaze/core/utils";
import { BackForward } from "./nav";
import { useFileDrop } from "../../lib/use-file-drop";
import { pickFiles } from "../../lib/bridge";

const ACCENT = "#0a84ff";

/**
 * The standard entry state for a PDF tool that isn't wired up yet: the same
 * toolbar chrome as the built panes plus the minimal full-height dashed drop
 * frame from Merge, so every tool opens to a consistent drop zone.
 */
export function ToolPlaceholder({ title }: { title: string }) {
  const [loading] = useState(false);
  const browse = useCallback(() => void pickFiles(), []);
  const { isDragOver, dropHandlers } = useFileDrop(() => {});

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-sc-window">
      <Toolbar>
        <ToolbarContent>
          <div className="flex items-center gap-3.5">
            <BackForward />
            <ToolbarTitle>{title}</ToolbarTitle>
          </div>
        </ToolbarContent>
      </Toolbar>

      <div className="relative min-h-0 flex-1" {...dropHandlers}>
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-3 z-20 rounded-[12px] ring-2 transition-opacity duration-150",
            isDragOver ? "opacity-100" : "opacity-0",
          )}
          style={{ ["--tw-ring-color" as string]: ACCENT, backgroundColor: "rgba(10,132,255,0.06)" }}
        />
        <div className="h-full p-3">
          <div
            role="button"
            tabIndex={0}
            onClick={browse}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                browse();
              }
            }}
            className="group flex h-full cursor-pointer flex-col items-center justify-center gap-3 rounded-[12px] border border-dashed border-primary px-8 text-center outline-none transition-colors duration-150 hover:border-primary hover:bg-well focus-visible:border-[color:var(--h)]"
            style={{ ["--h" as string]: ACCENT }}
          >
            {loading ? <Loader2Icon className="size-5 animate-spin text-secondary" /> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
