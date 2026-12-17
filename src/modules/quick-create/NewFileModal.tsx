import { useEffect, useRef, useState } from "react";
import type { Dictionary } from "../../core/i18n";
import { Button, Dropdown, Input, Modal } from "../../core/ui";

const USUAL_FORMATS = [
  { ext: "", label: "No extension" },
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
 * - Otherwise append the selected dropdown format; the explicit no-extension option preserves the name.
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
  const [format, setFormat] = useState<string>("");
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

          <Dropdown
            variant="field"
            fullWidth={false}
            size="lg"
            mono
            align="right"
            value={format}
            options={USUAL_FORMATS.map((opt) => ({
              value: opt.ext,
              label: opt.ext,
              hint: opt.label,
            }))}
            onChange={(ext) => {
              setFormat(ext);
              inputRef.current?.focus();
            }}
            title={t.newFileFormat}
            ariaLabel={t.newFileFormat}
            triggerClassName={hasManualExt ? "opacity-55" : undefined}
          />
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
