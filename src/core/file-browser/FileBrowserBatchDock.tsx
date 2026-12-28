import type { FocusEventHandler, MouseEventHandler, ReactNode } from "react";
import { Copy, Pencil, Scissors } from "lucide-react";
import { FloatingSelectionDock } from "../components/ExplorerCommandStrip";

export interface FileBrowserBatchDockProps {
  count: number;
  totalCount?: number;
  onSelectAll?: () => void;
  onClear: () => void;
  bottomClassName?: string;
  children: ReactNode;
}

/**
 * Reusable floating multi-select batch action dock wrapping FloatingSelectionDock.
 */
export function FileBrowserBatchDock({
  count,
  totalCount,
  onSelectAll,
  onClear,
  bottomClassName,
  children,
}: FileBrowserBatchDockProps) {
  return (
    <FloatingSelectionDock
      count={count}
      totalCount={totalCount}
      onSelectAll={onSelectAll}
      onClear={onClear}
      bottomClassName={bottomClassName}
    >
      {children}
    </FloatingSelectionDock>
  );
}

export type BatchDockButtonVariant = "primary" | "default" | "subtle" | "secondary";

export interface BatchDockButtonProps {
  variant?: BatchDockButtonVariant;
  icon?: ReactNode;
  label?: string;
  title?: string;
  disabled?: boolean;
  onClick: MouseEventHandler<HTMLButtonElement>;
  onBlur?: FocusEventHandler<HTMLButtonElement>;
  className?: string;
}

/**
 * Consistent button primitive for floating file-browser batch action docks.
 */
export function BatchDockButton({
  variant = "default",
  icon,
  label,
  title,
  disabled = false,
  onClick,
  onBlur,
  className = "",
}: BatchDockButtonProps) {
  const isIconOnly = !label;

  const baseClass =
    variant === "primary"
      ? "h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-normal cursor-pointer disabled:opacity-45"
      : `h-7 ${
          isIconOnly ? "px-2 gap-1" : "px-2.5 gap-1.5"
        } rounded-[2px] border flex items-center text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-45`;

  const style =
    variant === "primary"
      ? {
          borderColor: "var(--accent)",
          backgroundColor: "var(--accent)",
          color: "var(--accent-ink)",
        }
      : variant === "subtle"
      ? {
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
          color: "var(--ink-secondary)",
        }
      : variant === "secondary"
      ? {
          borderColor: "var(--rule-strong)",
          backgroundColor: "var(--bg-surface)",
          color: "var(--ink-secondary)",
        }
      : {
          borderColor: "var(--rule-strong)",
          backgroundColor: "var(--bg-surface)",
          color: "var(--ink-primary)",
        };

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      onBlur={onBlur}
      title={title}
      className={`${baseClass} ${className}`.trim()}
      style={style}
    >
      {icon}
      {label && <span>{label}</span>}
    </button>
  );
}

export interface BatchDockClipboardRenameProps {
  selectedCount: number;
  onCopy: () => void;
  onCut: () => void;
  onRenameSingle: () => void;
  onBatchRename: () => void;
}

/**
 * Shared Copy / Cut / Rename / Batch Rename action cluster used in Library and This PC docks.
 */
export function BatchDockClipboardRename({
  selectedCount,
  onCopy,
  onCut,
  onRenameSingle,
  onBatchRename,
}: BatchDockClipboardRenameProps) {
  return (
    <>
      <BatchDockButton
        variant="subtle"
        onClick={onCopy}
        title="Copy (Ctrl+C)"
        icon={<Copy className="w-3 h-3 stroke-[1.35]" />}
      />
      <BatchDockButton
        variant="subtle"
        onClick={onCut}
        title="Cut (Ctrl+X)"
        icon={<Scissors className="w-3 h-3 stroke-[1.35]" />}
      />
      {selectedCount === 1 ? (
        <BatchDockButton
          variant="subtle"
          onClick={onRenameSingle}
          title="Rename (F2)"
          icon={<Pencil className="w-3 h-3 stroke-[1.35]" />}
        />
      ) : (
        <BatchDockButton
          variant="subtle"
          onClick={onBatchRename}
          title="Batch Rename (Ctrl+Shift+R)"
          icon={<Pencil className="w-3 h-3 stroke-[1.35]" />}
          label="Batch Rename"
        />
      )}
    </>
  );
}
