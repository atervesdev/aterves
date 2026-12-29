import type { ButtonHTMLAttributes } from "react";
import { cn } from "./cn";

export type SegmentedTone = "ink" | "accent" | "accent-solid" | "accent-outline";

export interface SegmentedButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  active: boolean;
  tone?: SegmentedTone;
  size?: "xs" | "sm" | "md";
  mono?: boolean;
}

const SIZE_CLASSES = {
  xs: "h-6 px-2 text-[10px]",
  sm: "h-7 px-2.5 text-[11px]",
  md: "h-8 px-3 text-[11.5px]",
};

function toneClasses(tone: SegmentedTone, active: boolean): string {
  switch (tone) {
    case "ink":
      return active
        ? "bg-ink-primary text-canvas font-normal"
        : "bg-surface text-ink-secondary font-light";
    case "accent":
      return active
        ? "bg-accent-soft text-accent"
        : "bg-surface text-ink-muted";
    case "accent-solid":
      return active
        ? "bg-accent text-accent-ink"
        : "bg-surface text-ink-secondary";
    case "accent-outline":
      return active
        ? "aterves-btn-outline border border-accent bg-accent-soft text-accent"
        : "aterves-btn-outline border border-rule bg-transparent text-ink-secondary";
  }
}

export function SegmentedButton({
  active,
  tone = "ink",
  size = "sm",
  mono = false,
  type = "button",
  className,
  children,
  ...rest
}: SegmentedButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "aterves-control inline-flex items-center justify-center gap-1.5 rounded-[var(--ui-radius)] transition-colors cursor-pointer",
        SIZE_CLASSES[size],
        toneClasses(tone, active),
        mono && "font-mono-tech",
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
