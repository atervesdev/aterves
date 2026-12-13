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
        "inline-flex items-center px-1.5 py-0.5 rounded-[2px] text-[10px] leading-none",
        tone === "accent"
          ? "bg-accent-soft text-accent"
          : "bg-surface text-ink-muted border border-rule",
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
        "inline-flex items-center justify-center px-1.5 h-5 rounded-[2px] border border-rule-strong bg-surface text-ink-secondary font-mono-tech text-[10px] leading-none",
        className
      )}
    >
      {children}
    </kbd>
  );
}
