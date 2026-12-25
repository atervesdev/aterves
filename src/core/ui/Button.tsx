import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "./cn";

export type ButtonVariant =
  | "primary"
  | "accent"
  | "outline"
  | "ghost"
  | "danger"
  | "icon";

export type ButtonSize = "xs" | "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const VARIANT_STYLES: Record<ButtonVariant, string> = {
  primary:
    "aterves-btn aterves-btn-primary bg-ink-primary text-canvas font-normal transition-opacity",
  accent:
    "aterves-btn aterves-btn-accent bg-accent text-accent-ink font-normal hover:opacity-90 transition-opacity",
  outline:
    "aterves-btn aterves-btn-outline border border-rule-strong text-ink-primary font-normal hover:bg-hover transition-colors",
  ghost:
    "aterves-control text-ink-secondary font-light hover:bg-hover transition-colors",
  danger:
    "aterves-btn aterves-btn-outline border border-rule-strong text-accent font-normal hover:bg-accent-soft transition-colors",
  icon: "aterves-control text-ink-muted hover:bg-hover transition-colors",
};

const SIZE_STYLES: Record<ButtonSize, string> = {
  xs: "h-6 px-2 text-[10.5px]",
  sm: "h-7 px-2.5 text-[11px]",
  md: "h-8 px-3.5 text-[11.5px]",
  lg: "h-9 px-4 text-[12px]",
};

const ICON_SIZE_STYLES: Record<ButtonSize, string> = {
  xs: "w-5 h-5",
  sm: "w-6 h-6",
  md: "w-7 h-7",
  lg: "w-8 h-8",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      variant = "ghost",
      size = "md",
      type = "button",
      className,
      children,
      ...rest
    },
    ref
  ) {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          "inline-flex items-center justify-center gap-1.5 rounded-[2px] cursor-pointer disabled:opacity-35 disabled:cursor-default shrink-0",
          VARIANT_STYLES[variant],
          variant === "icon" ? ICON_SIZE_STYLES[size] : SIZE_STYLES[size],
          className
        )}
        {...rest}
      >
        {children}
      </button>
    );
  }
);
