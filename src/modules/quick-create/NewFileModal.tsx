import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import { Button, Input, Modal, cn } from "../../core/ui";

const USUAL_FORMATS = [
  { ext: ".txt", label: "Text" },
  { ext: ".md", label: "Markdown" },
  { ext: ".py", label: "Python" },
  { ext: ".html", label: "HTML" },
  { ext: ".css", label: "CSS" },
  { ext: ".ts", label: "TypeScript" },
  { ext: ".js", label: "JavaScript" },
  { ext: ".json", label: "JSON" },
  { ext: ".csv", label: "CSV Table" },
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
  }, []);

  const { filename, hasManualExt } = resolveFilename(name, format);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!filename) return;
    onCreate(filename);
    onClose();
  };

  return (
    <Modal title={t.newFileTitle} className="max-w-[400px]" onClose={onClose}>
      <form onSubmit={handleSubmit} className="p-5 space-y-4">
        {/* Name + Format Dropdown Row */}
        <div className="flex items-stretch gap-2">
          <Input
            ref={inputRef}
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t.newFileNamePlaceholder}
            className="flex-1"
          />

          {/* Custom Minimal Format Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setDropdownOpen((v) => !v)}
              className={cn(
                "h-9 px-3 rounded-[2px] border border-rule-strong bg-elevated flex items-center gap-2 font-mono-tech text-[11.5px] font-light hover:bg-hover transition-colors cursor-pointer",
                hasManualExt ? "text-ink-faint opacity-55" : "text-ink-primary"
              )}
              title={t.newFileFormat}
            >
              <span>{format}</span>
              <ChevronDown className="w-3 h-3 stroke-[1.3]" />
            </button>

            {dropdownOpen && (
              <div className="absolute right-0 top-[calc(100%+4px)] w-[148px] max-h-[210px] overflow-y-auto border border-rule-strong bg-elevated rounded-[3px] py-1 z-50 backdrop-blur-xl">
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
                      className="w-full px-3 py-1.5 flex items-center justify-between text-left hover:bg-hover transition-colors cursor-pointer"
                    >
                      <span
                        className={cn(
                          "font-mono-tech text-[11px]",
                          active ? "text-accent" : "text-ink-primary"
                        )}
                      >
                        {opt.ext}
                      </span>
                      <span className="text-[10.5px] font-light text-ink-muted">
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
            <span className="font-mono-tech text-[11px] text-ink-secondary">
              → {filename}
            </span>
          ) : (
            <span className="font-light text-ink-muted">
              {t.newFileManualHint}
            </span>
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose}>
            {t.newFileCancel}
          </Button>
          <Button type="submit" variant="primary" disabled={!filename} className="px-4">
            {t.newFileCreate}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
