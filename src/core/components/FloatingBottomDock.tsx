import type { MouseEventHandler, PointerEventHandler, ReactNode } from "react";

interface FloatingBottomDockProps {
  children: ReactNode;
  className?: string;
  /** Optional Tailwind bottom class override (disables automatic `--status-bar-height` offset). */
  bottomClassName?: string;
  /** Gap above the bottom status bar in pixels. Defaults to 20px (matching Moodboard). */
  gapPx?: number;
  dataAttr?: Record<string, string>;
  onClick?: MouseEventHandler<HTMLDivElement>;
  onDoubleClick?: MouseEventHandler<HTMLDivElement>;
  onPointerDown?: PointerEventHandler<HTMLDivElement>;
}

/**
 * Shared positioning shell for bottom-floating toolbars and selection docks.
 * Automatically clears the docked StatusBar (and its resizable drawer) via `--status-bar-height`.
 */
export function FloatingBottomDock({
  children,
  className = "",
  bottomClassName,
  gapPx = 20,
  dataAttr,
  onClick,
  onDoubleClick,
  onPointerDown,
}: FloatingBottomDockProps) {
  return (
    <div
      {...dataAttr}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onPointerDown={onPointerDown}
      className={`absolute ${bottomClassName ?? ""} left-1/2 -translate-x-1/2 z-30 max-w-[calc(100%-24px)] transition-[bottom] duration-200 ${className}`.trim()}
      style={
        bottomClassName
          ? undefined
          : { bottom: `calc(var(--status-bar-height, 24px) + ${gapPx}px)` }
      }
    >
      {children}
    </div>
  );
}
