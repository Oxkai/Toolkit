import { useCallback, useState, type DragEvent } from "react";
import { getDroppedFilePath } from "./bridge";

export interface DroppedEntry {
  file: File;
  path: string;
}

/**
 * Shared Finder -> App drop handling. Reused by both the empty-state DropZone
 * and the loaded-state grid so "drop more files" behaves identically everywhere.
 */
export function useFileDrop(onFiles: (entries: DroppedEntry[]) => void) {
  const [isDragOver, setIsDragOver] = useState(false);

  const onDragEnter = useCallback((event: DragEvent) => {
    event.preventDefault();
    setIsDragOver(true);
  }, []);

  const onDragOver = useCallback((event: DragEvent) => {
    event.preventDefault();
  }, []);

  const onDragLeave = useCallback((event: DragEvent) => {
    event.preventDefault();
    setIsDragOver(false);
  }, []);

  const onDrop = useCallback(
    (event: DragEvent) => {
      event.preventDefault();
      setIsDragOver(false);
      const files = Array.from(event.dataTransfer.files);
      if (files.length === 0) {
        return;
      }
      const entries: DroppedEntry[] = files.map((file) => ({
        file,
        path: getDroppedFilePath(file),
      }));
      console.log("[useFileDrop] drop", { count: entries.length });
      onFiles(entries);
    },
    [onFiles],
  );

  return { isDragOver, dropHandlers: { onDragEnter, onDragOver, onDragLeave, onDrop } };
}
