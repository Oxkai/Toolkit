import { useEffect, useRef, useState } from "react";
import { animate, useReducedMotion } from "framer-motion";
import { Text } from "@glaze/core/components";
import { cn } from "@glaze/core/utils";

interface AnimatedCounterProps {
  value: number;
  format?: (value: number) => string;
  variant?: "regular" | "strong" | "large-strong" | "heading2";
  color?: "primary" | "secondary" | "green" | "accent";
  className?: string;
  ariaLabel?: string;
}

/**
 * Animates a number counting from its previous value to a new one (e.g. size
 * or page-count before/after). Respects prefers-reduced-motion by jumping
 * straight to the target instead of tweening.
 */
export function AnimatedCounter({
  value,
  format,
  variant = "strong",
  color = "primary",
  className,
  ariaLabel,
}: AnimatedCounterProps) {
  const shouldReduceMotion = useReducedMotion();
  const [display, setDisplay] = useState(value);
  const previousRef = useRef(value);

  useEffect(() => {
    const from = previousRef.current;
    const to = value;
    previousRef.current = value;

    if (shouldReduceMotion || from === to) {
      setDisplay(to);
      return;
    }

    const controls = animate(from, to, {
      duration: 0.7,
      ease: "easeOut",
      onUpdate: (latest) => setDisplay(latest),
    });

    return () => controls.stop();
  }, [value, shouldReduceMotion]);

  const text = format ? format(display) : String(Math.round(display));

  return (
    <Text variant={variant} color={color} className={cn("tabular-nums", className)} aria-label={ariaLabel}>
      {text}
    </Text>
  );
}
