import type { ReactNode } from "react";
import { cn } from "./cn";

export interface SectionLabelProps {
  children: ReactNode;
  bilingualSub?: string;
  as?: "div" | "span" | "label";
  htmlFor?: string;
  className?: string;
}

export function SectionLabel({
  children,
  bilingualSub,
  as = "div",
  htmlFor,
  className,
}: SectionLabelProps) {
  const classes = cn(
    "text-[10px] tracking-[0.16em] uppercase text-ink-muted font-normal",
    as === "label" && "block",
    className
  );

  const content = (
    <>
      {children}
      {bilingualSub && (
        <span className="font-jp-display ml-2 text-ink-faint font-light normal-case tracking-[0.14em]">
          <span className="text-accent/65 mr-1">/</span>
          {bilingualSub}
        </span>
      )}
    </>
  );

  if (as === "label") {
    return (
      <label htmlFor={htmlFor} className={classes}>
        {content}
      </label>
    );
  }
  if (as === "span") {
    return <span className={classes}>{content}</span>;
  }
  return <div className={classes}>{content}</div>;
}
