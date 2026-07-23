import { AlertTriangleIcon } from "lucide-react";
import { Button, EmptyState, EmptyStateTitle, EmptyStateDescription, EmptyStateActions } from "@glaze/core/components";

interface ErrorStateProps {
  message: string;
  onRetry: () => void;
  onStartOver: () => void;
}

/** Plain-language error state with a Retry escape hatch - never a jarring alert. */
export function ErrorState({ message, onRetry, onStartOver }: ErrorStateProps) {
  return (
    <EmptyState placement="inline">
      <div className="mb-2 flex items-center justify-center">
        <AlertTriangleIcon className="size-10 text-support-red" strokeWidth={1.5} />
      </div>
      <EmptyStateTitle>That didn't work</EmptyStateTitle>
      <EmptyStateDescription>{message}</EmptyStateDescription>
      <EmptyStateActions>
        <Button variant="filled" onClick={onStartOver} aria-label="Start over">
          Start Over
        </Button>
        <Button variant="accent" onClick={onRetry} aria-label="Retry">
          Retry
        </Button>
      </EmptyStateActions>
    </EmptyState>
  );
}
