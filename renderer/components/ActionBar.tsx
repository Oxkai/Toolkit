import type { ReactNode } from "react";
import { MoreHorizontalIcon } from "lucide-react";
import { Button, DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, Text } from "@glaze/core/components";

export interface ActionBarAction {
  id: string;
  label: string;
  icon: ReactNode;
  onClick: () => void;
}

interface ActionBarProps {
  prompt: string;
  actions: ActionBarAction[];
  /** If set, that action renders as the single accent CTA; the rest render as equal filled buttons
   * (2+ files -> "Merge these?" primary). If omitted, every action renders equally weighted
   * (1 file -> Split / Compress / Convert as equal options). */
  primaryId?: string;
}

/** One action at a time: infers what to suggest next instead of a 4-tool grid. */
export function ActionBar({ prompt, actions, primaryId }: ActionBarProps) {
  const primary = primaryId ? actions.find((action) => action.id === primaryId) : undefined;
  const rest = primary ? actions.filter((action) => action.id !== primaryId) : actions;
  const showOverflowMenu = Boolean(primary) && rest.length > 2;
  const visibleRest = showOverflowMenu ? [] : rest;

  return (
    <div className="flex w-full flex-col items-center gap-3 rounded-card bg-well p-4">
      <Text variant="strong" color="secondary" align="center">
        {prompt}
      </Text>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {primary ? (
          <Button variant="accent" size="large" onClick={primary.onClick} aria-label={primary.label} className="gap-2">
            {primary.icon}
            {primary.label}
          </Button>
        ) : null}

        {visibleRest.map((action) => (
          <Button key={action.id} variant="filled" size="large" onClick={action.onClick} aria-label={action.label} className="gap-2">
            {action.icon}
            {action.label}
          </Button>
        ))}

        {showOverflowMenu ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="filled" size="large" iconOnly aria-label="More actions">
                <MoreHorizontalIcon className="size-4.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              {rest.map((action) => (
                <DropdownMenuItem key={action.id} onSelect={action.onClick}>
                  {action.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
    </div>
  );
}
