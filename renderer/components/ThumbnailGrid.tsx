import { Reorder } from "framer-motion";
import { PageThumb } from "./PageThumb";

export interface GridItem {
  id: string;
  thumbnail: string;
  label: string;
  sublabel?: string;
  selected?: boolean;
}

interface ThumbnailGridProps {
  items: GridItem[];
  onReorder: (items: GridItem[]) => void;
  selectable?: boolean;
  onToggle?: (id: string) => void;
  onRemove?: (id: string) => void;
  reorderable?: boolean;
  ariaLabel: string;
}

const GRID_CLASSNAME = "grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-4";

/**
 * Reorderable thumbnail grid shared by Merge (file-level tiles) and Split
 * (page-level tiles). Supports drag reorder (framer-motion Reorder) and
 * keyboard reorder (arrow keys move the focused tile, tab moves between
 * tiles, space/enter toggles selection when selectable).
 */
export function ThumbnailGrid({ items, onReorder, selectable = false, onToggle, onRemove, reorderable = true, ariaLabel }: ThumbnailGridProps) {
  const moveBy = (id: string, delta: number) => {
    const index = items.findIndex((item) => item.id === id);
    if (index === -1) {
      return;
    }
    const targetIndex = Math.min(items.length - 1, Math.max(0, index + delta));
    if (targetIndex === index) {
      return;
    }
    const next = items.slice();
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    onReorder(next);
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`[data-thumb-id="${id}"]`)?.focus();
    });
  };

  const renderThumb = (item: GridItem) => (
    <PageThumb
      thumbId={item.id}
      thumbnail={item.thumbnail}
      label={item.label}
      sublabel={item.sublabel}
      selected={item.selected ?? true}
      selectable={selectable}
      draggable={reorderable}
      onActivate={() => onToggle?.(item.id)}
      onRemove={onRemove ? () => onRemove(item.id) : undefined}
      onArrowNav={(direction) => {
        if (direction === "left" || direction === "up") {
          moveBy(item.id, -1);
        } else {
          moveBy(item.id, 1);
        }
      }}
    />
  );

  if (!reorderable) {
    return (
      <div role="list" aria-label={ariaLabel} className={GRID_CLASSNAME}>
        {items.map((item) => (
          <div role="listitem" key={item.id}>
            {renderThumb(item)}
          </div>
        ))}
      </div>
    );
  }

  return (
    <Reorder.Group
      as="div"
      axis="x"
      values={items}
      onReorder={onReorder}
      role="list"
      aria-label={ariaLabel}
      className={GRID_CLASSNAME}
    >
      {items.map((item) => (
        <Reorder.Item as="div" key={item.id} value={item} role="listitem" dragElastic={0.08}>
          {renderThumb(item)}
        </Reorder.Item>
      ))}
    </Reorder.Group>
  );
}
