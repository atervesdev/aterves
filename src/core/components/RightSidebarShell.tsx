import type { ReactNode } from "react";

interface RightSidebarShellProps {
  open: boolean;
  width?: number;
  backgroundColor?: string;
  borderColor?: string;
  innerClassName?: string;
  children: ReactNode;
}

/**
 * Shared collapsible right sidebar shell.
 * Keeps the divider line glued to the outer clipping edge and anchors the fixed-width
 * content layer with paint containment so open/close transitions stay smooth without
 * border detachment, horizontal smear, or inner content reflow.
 */
export function RightSidebarShell({
  open,
  width = 296,
  backgroundColor = "var(--bg-surface)",
  borderColor = "var(--rule)",
  innerClassName = "flex flex-col overflow-hidden",
  children,
}: RightSidebarShellProps) {
  return (
    <aside
      data-open={open ? "true" : "false"}
      aria-hidden={!open}
      inert={!open || undefined}
      className="aterves-right-panel"
      style={{
        width: open ? width : 0,
        backgroundColor,
        borderLeftColor: open ? borderColor : "transparent",
      }}
    >
      <div
        className={`aterves-right-panel-inner ${innerClassName}`}
        style={{
          width,
          opacity: open ? 1 : 0,
          pointerEvents: open ? "auto" : "none",
        }}
      >
        {children}
      </div>
    </aside>
  );
}
