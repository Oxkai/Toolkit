import type { CSSProperties } from "react";
import { SFSymbol } from "./SFSymbol";

/**
 * Drop-in replacements for the lucide-react icons used across the app, rendered
 * as native SF Symbols. Each exports the same name lucide used, so a file only
 * needs to swap its import path (`lucide-react` → `./sf-icons`). Sizing and
 * colour come from `className` (e.g. `size-4 text-white`), exactly like lucide;
 * the `strokeWidth`/`fill` props are accepted for compatibility and ignored.
 */
interface IconProps {
  className?: string;
  style?: CSSProperties;
  strokeWidth?: number;
  fill?: string;
}

function make(name: string) {
  return function SFIcon({ className, style }: IconProps) {
    return <SFSymbol name={name} className={className} style={style} />;
  };
}

export const AlertCircleIcon = make("ui-alert");
export const CheckIcon = make("ui-check");
export const ChevronRightIcon = make("ui-chevron-right");
export const ChevronsUpDownIcon = make("ui-chevron-updown");
export const CopyIcon = make("ui-copy");
export const DownloadIcon = make("ui-download");
export const UploadCloudIcon = make("ui-upload");
export const EyeIcon = make("ui-eye");
export const FileWarningIcon = make("ui-filewarning");
export const FolderOpenIcon = make("ui-folder");
export const GripVerticalIcon = make("ui-grip");
export const Loader2Icon = make("ui-spinner");
export const LockIcon = make("ui-lock");
export const MicIcon = make("ui-mic");
export const Music2Icon = make("ui-music");
export const PauseIcon = make("ui-pause");
export const PencilIcon = make("ui-pencil");
export const PlayIcon = make("ui-play");
export const PlusIcon = make("ui-plus");
export const RotateCcwIcon = make("ui-rotate-left");
export const RotateCwIcon = make("ui-rotate-right");
export const XIcon = make("ui-x");
