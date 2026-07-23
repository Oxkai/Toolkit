import { motion, useReducedMotion } from "framer-motion";
import { CheckCircle2Icon, FolderOpenIcon, CopyIcon, SaveIcon, ArrowRightIcon } from "lucide-react";
import { Button, ButtonGroup, Text } from "@glaze/core/components";
import { AnimatedCounter } from "./AnimatedCounter";
import { formatBytes } from "../lib/bridge";
import type { ResultInfo, ToolId } from "../lib/types";

export interface ChainSuggestion {
  id: ToolId;
  label: string;
  onClick: () => void;
}

interface ResultViewProps {
  result: ResultInfo;
  onReveal: () => void;
  onCopy: () => void;
  onSaveAs: () => void;
  chainSuggestions: ChainSuggestion[];
  onFinish: () => void;
}

/** Before/after + soft checkmark, then a calm chain prompt instead of resetting to home. */
export function ResultView({ result, onReveal, onCopy, onSaveAs, chainSuggestions, onFinish }: ResultViewProps) {
  const shouldReduceMotion = useReducedMotion();
  const showPages = result.beforePages !== result.afterPages;

  return (
    <div className="flex w-full flex-col items-center gap-6 rounded-card bg-well p-6">
      <motion.div
        initial={shouldReduceMotion ? undefined : { scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 300, damping: 20 }}
      >
        <CheckCircle2Icon className="size-10 text-support-green" strokeWidth={1.5} />
      </motion.div>

      <div className="flex flex-col items-center gap-1">
        <Text variant="strong">{result.fileName}</Text>
        <Text variant="small" color="secondary">
          {result.savedDir ? `Saved to ${result.savedDir}` : "Saved"}
        </Text>
      </div>

      <div className="flex items-center gap-6">
        <div className="flex flex-col items-center gap-1">
          <Text variant="mini" color="tertiary">
            Size
          </Text>
          <div className="flex items-center gap-2">
            <AnimatedCounter value={result.beforeSize} format={formatBytes} color="secondary" />
            <ArrowRightIcon className="size-3.5 text-tertiary" />
            <AnimatedCounter
              value={result.afterSize}
              format={formatBytes}
              color={result.afterSize < result.beforeSize ? "green" : "primary"}
            />
          </div>
        </div>

        {showPages ? (
          <div className="flex flex-col items-center gap-1">
            <Text variant="mini" color="tertiary">
              Pages
            </Text>
            <div className="flex items-center gap-2">
              <AnimatedCounter value={result.beforePages} color="secondary" />
              <ArrowRightIcon className="size-3.5 text-tertiary" />
              <AnimatedCounter value={result.afterPages} />
            </div>
          </div>
        ) : null}
      </div>

      <ButtonGroup variant="filled" size="medium">
        <Button onClick={onReveal} aria-label="Reveal in Finder" className="gap-2">
          <FolderOpenIcon className="size-4" />
          Reveal in Finder
        </Button>
        <Button onClick={onCopy} aria-label="Copy to clipboard" className="gap-2">
          <CopyIcon className="size-4" />
          Copy
        </Button>
        <Button onClick={onSaveAs} aria-label="Save As…" className="gap-2">
          <SaveIcon className="size-4" />
          Save As…
        </Button>
      </ButtonGroup>

      {chainSuggestions.length > 0 ? (
        <div className="flex flex-col items-center gap-2 border-t border-separator pt-4">
          <Text variant="small" color="secondary">
            Keep going?
          </Text>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {chainSuggestions.map((suggestion) => (
              <Button key={suggestion.id} variant="filled" onClick={suggestion.onClick} aria-label={suggestion.label}>
                {suggestion.label}
              </Button>
            ))}
            <Button variant="transparent" onClick={onFinish} aria-label="Finish">
              Done
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="transparent" onClick={onFinish} aria-label="Start over">
          Start Over
        </Button>
      )}
    </div>
  );
}
