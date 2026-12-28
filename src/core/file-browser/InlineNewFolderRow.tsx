import type { FormEvent } from "react";
import { FolderPlus } from "lucide-react";

export interface InlineNewFolderRowProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void | Promise<void>;
  onCancel: () => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

/**
 * Shared inline new-folder creator bar used by LibraryPane and ThisPcPane.
 */
export function InlineNewFolderRow({
  value,
  onChange,
  onSubmit,
  onCancel,
  disabled = false,
  placeholder = "New folder name...",
  className = "px-4 py-2",
}: InlineNewFolderRowProps) {
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!value.trim() || disabled) return;
    void onSubmit();
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`shrink-0 border-b flex items-center gap-2 ${className}`}
      style={{
        borderColor: "var(--rule)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      <FolderPlus
        className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
        style={{ color: "var(--accent)" }}
      />
      <input
        type="text"
        autoFocus
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            onCancel();
          }
        }}
        placeholder={placeholder}
        className="h-7 px-2 rounded-[2px] border text-[11.5px] outline-none flex-1 max-w-[300px]"
        style={{
          borderColor: "var(--accent)",
          backgroundColor: "var(--bg-canvas)",
          color: "var(--ink-primary)",
        }}
      />
      <button
        type="submit"
        disabled={!value.trim() || disabled}
        className="h-7 px-3 rounded-[2px] text-[11px] font-normal cursor-pointer disabled:opacity-40"
        style={{
          backgroundColor: "var(--accent)",
          color: "var(--accent-ink)",
        }}
      >
        Create
      </button>
      <button
        type="button"
        onClick={onCancel}
        className="h-7 px-2.5 rounded-[2px] border text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
        style={{
          borderColor: "var(--rule)",
          color: "var(--ink-muted)",
        }}
      >
        Cancel
      </button>
    </form>
  );
}
