import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { Dictionary } from "../../core/i18n";

interface RenameModalProps {
  t: Dictionary;
  currentName: string;
  onClose: () => void;
  onRename: (newName: string) => void;
}

export function RenameModal({
  t,
  currentName,
  onClose,
  onRename,
}: RenameModalProps) {
  const [name, setName] = useState(currentName);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = inputRef.current;
    if (el) {
      el.focus();
      const dot = currentName.lastIndexOf(".");
      el.setSelectionRange(0, dot > 0 ? dot : currentName.length);
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [currentName, onClose]);

  const trimmed = name.trim();
  const canSubmit = Boolean(trimmed && trimmed !== currentName);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    onRename(trimmed);
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(0, 0, 0, 0.24)" }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[380px] border rounded-[3px] backdrop-blur-xl"
        style={{
          backgroundColor: "var(--bg-glass)",
          borderColor: "var(--rule-strong)",
        }}
      >
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between"
          style={{ borderColor: "var(--rule)" }}
        >
          <span
            className="text-[10.5px] tracking-[0.2em] font-normal uppercase"
            style={{ color: "var(--ink-muted)" }}
          >
            {t.ctxRename}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
          >
            <X className="w-3.5 h-3.5 stroke-[1.3]" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <input
            ref={inputRef}
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full h-9 px-3 rounded-[2px] border bg-transparent text-[13px] font-light outline-none"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--ink-primary)",
            }}
          />

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3.5 rounded-[2px] text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
            >
              {t.newFileCancel}
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="h-8 px-4 rounded-[2px] text-[11.5px] font-normal cursor-pointer disabled:opacity-35 disabled:cursor-default"
              style={{
                backgroundColor: "var(--ink-primary)",
                color: "var(--bg-canvas)",
              }}
            >
              {t.ctxRename}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
