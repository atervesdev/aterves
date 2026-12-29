import type { ReactNode } from "react";
import { cn } from "./cn";

export interface BadgeProps {
  children: ReactNode;
  tone?: "neutral" | "accent";
  mono?: boolean;
  className?: string;
}

export function Badge({
  children,
  tone = "neutral",
  mono = true,
  className,
}: BadgeProps) {
  return (
    <span
      className={cn(
        "aterves-control inline-flex items-center px-1.5 py-0.5 text-[10px] leading-none",
        tone === "accent"
          ? "bg-accent-soft text-accent"
          : "aterves-border bg-surface text-ink-muted border border-rule",
        mono && "font-mono-tech",
        className
      )}
    >
      {children}
    </span>
  );
}

export function Kbd({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <kbd
      className={cn(
        "aterves-control aterves-border inline-flex items-center justify-center px-1.5 h-5 border border-rule-strong bg-surface text-ink-secondary font-mono-tech text-[10px] leading-none",
        className
      )}
    >
      {children}
    </kbd>
  );
}
