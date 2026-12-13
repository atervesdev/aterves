import { useEffect, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import type { Dictionary } from "../../core/i18n";

const USUAL_FORMATS = [
  { ext: ".txt", label: "Text" },
  { ext: ".md", label: "Markdown" },
  { ext: ".py", label: "Python" },
  { ext: ".html", label: "HTML" },
  { ext: ".css", label: "CSS" },
  { ext: ".ts", label: "TypeScript" },
  { ext: ".js", label: "JavaScript" },
  { ext: ".json", label: "JSON" },
  { ext: ".yaml", label: "YAML" },
  { ext: ".sh", label: "Shell" },
] as const;

interface NewFileModalProps {
  t: Dictionary;
  onClose: () => void;
  onCreate: (finalFilename: string) => void;
}

/**
 * Resolves final filename:
 * - If user includes an extension (e.g. `notes.txt`, `app.rs`, `.env`), keep it as typed.
 * - Otherwise append the selected dropdown format (e.g. `main` + `.py` -> `main.py`).
 */
function resolveFilename(rawInput: string, selectedFormat: string): {
  filename: string;
  hasManualExt: boolean;
} {
  const trimmed = rawInput.trim();
  if (!trimmed) return { filename: "", hasManualExt: false };

  // Dotfile like `.env` or `.gitignore`, or any name containing a dot followed by an extension
  const lastDot = trimmed.lastIndexOf(".");
  const hasManualExt =
    (lastDot > 0 && lastDot < trimmed.length - 1) ||
    (trimmed.startsWith(".") && trimmed.length > 1);

  if (hasManualExt) {
    return { filename: trimmed, hasManualExt: true };
  }

  // Strip trailing lone dot if user typed `name.`
  const base = trimmed.endsWith(".") ? trimmed.slice(0, -1) : trimmed;
  if (!base) return { filename: "", hasManualExt: false };
  return { filename: `${base}${selectedFormat}`, hasManualExt: false };
}

export function NewFileModal({ t, onClose, onCreate }: NewFileModalProps) {
  const [name, setName] = useState("");
  const [format, setFormat] = useState<string>(".py");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const { filename, hasManualExt } = resolveFilename(name, format);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!filename) return;
    onCreate(filename);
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
        className="w-full max-w-[400px] border rounded-[3px] backdrop-blur-xl"
        style={{
          backgroundColor: "var(--bg-glass)",
          borderColor: "var(--rule-strong)",
        }}
      >
        {/* Header */}
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between"
          style={{ borderColor: "var(--rule)" }}
        >
          <span
            className="text-[10.5px] tracking-[0.2em] font-normal"
            style={{ color: "var(--ink-muted)" }}
          >
            {t.newFileTitle}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            aria-label="Close"
          >
            <X className="w-3.5 h-3.5 stroke-[1.3]" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Name + Format Dropdown Row */}
          <div className="flex items-stretch gap-2">
            <input
              ref={inputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.newFileNamePlaceholder}
              className="flex-1 h-9 px-3 rounded-[2px] border bg-transparent text-[13px] font-light outline-none placeholder:text-[var(--ink-faint)]"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--ink-primary)",
              }}
            />

            {/* Custom Minimal Format Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setDropdownOpen((v) => !v)}
                className="h-9 px-3 rounded-[2px] border flex items-center gap-2 font-mono-tech text-[11.5px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                style={{
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-elevated)",
                  color: hasManualExt ? "var(--ink-faint)" : "var(--ink-primary)",
                  opacity: hasManualExt ? 0.55 : 1,
                }}
                title={t.newFileFormat}
              >
                <span>{format}</span>
                <ChevronDown className="w-3 h-3 stroke-[1.3]" />
              </button>

              {dropdownOpen && (
                <div
                  className="absolute right-0 top-[calc(100%+4px)] w-[148px] max-h-[210px] overflow-y-auto border rounded-[3px] py-1 z-50 backdrop-blur-xl"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--rule-strong)",
                  }}
                >
                  {USUAL_FORMATS.map((opt) => {
                    const active = opt.ext === format;
                    return (
                      <button
                        key={opt.ext}
                        type="button"
                        onClick={() => {
                          setFormat(opt.ext);
                          setDropdownOpen(false);
                          inputRef.current?.focus();
                        }}
                        className="w-full px-3 py-1.5 flex items-center justify-between text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                      >
                        <span
                          className="font-mono-tech text-[11px]"
                          style={{
                            color: active
                              ? "var(--accent)"
                              : "var(--ink-primary)",
                          }}
                        >
                          {opt.ext}
                        </span>
                        <span
                          className="text-[10.5px] font-light"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          {opt.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Live Resolved Filename Preview / Hint */}
          <div className="min-h-[18px] flex items-center justify-between text-[11px]">
            {filename ? (
              <span
                className="font-mono-tech text-[11px]"
                style={{ color: "var(--ink-secondary)" }}
              >
                → {filename}
              </span>
            ) : (
              <span
                className="font-light"
                style={{ color: "var(--ink-muted)" }}
              >
                {t.newFileManualHint}
              </span>
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3.5 rounded-[2px] text-[11.5px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
            >
              {t.newFileCancel}
            </button>
            <button
              type="submit"
              disabled={!filename}
              className="h-8 px-4 rounded-[2px] text-[11.5px] font-normal transition-opacity cursor-pointer disabled:opacity-35 disabled:cursor-default"
              style={{
                backgroundColor: "var(--ink-primary)",
                color: "var(--bg-canvas)",
              }}
            >
              {t.newFileCreate}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
