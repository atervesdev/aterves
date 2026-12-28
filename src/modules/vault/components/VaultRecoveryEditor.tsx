import { useRef, useState } from "react";
import { Check, ClipboardPaste, FileUp, Plus, X } from "lucide-react";
import { Input, Textarea } from "../../../core/ui";
import { parseRecoveryCodesBlock } from "../recovery";
import type { VaultRecoveryCodeEntry } from "../types";

export interface VaultRecoveryEditorProps {
  recoveryKey: string;
  recoveryCodes: VaultRecoveryCodeEntry[];
  standalone?: boolean;
  onChangeRecoveryKey: (value: string) => void;
  onChangeRecoveryCodes: (entries: VaultRecoveryCodeEntry[]) => void;
  onToast: (msg: string) => void;
}

export function VaultRecoveryEditor({
  recoveryKey,
  recoveryCodes,
  standalone = false,
  onChangeRecoveryKey,
  onChangeRecoveryCodes,
  onToast,
}: VaultRecoveryEditorProps) {
  const [mode, setMode] = useState<"codes" | "raw">(() =>
    recoveryKey.trim() && recoveryCodes.every((c) => !c.code.trim())
      ? "raw"
      : "codes"
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  const nonEmptyCodeCount = recoveryCodes.filter((c) => c.code.trim()).length;
  const hasRawKey = recoveryKey.trim().length > 0;

  const appendParsedCodes = (raw: string, sourceLabel: string) => {
    const parsed = parseRecoveryCodesBlock(raw);
    if (parsed.length === 0) {
      onToast(`No recovery codes found in ${sourceLabel}.`);
      return;
    }
    const existing = recoveryCodes.filter((c) => c.code.trim());
    onChangeRecoveryCodes([...existing, ...parsed]);
    onToast(
      `Imported ${parsed.length} recovery ${parsed.length === 1 ? "code" : "codes"}.`
    );
  };

  const handlePasteFromClipboard = async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (!txt.trim()) {
        onToast("Clipboard is empty.");
        return;
      }
      if (mode === "raw") {
        onChangeRecoveryKey(txt);
        onToast("Pasted raw recovery key from clipboard.");
      } else {
        appendParsedCodes(txt, "clipboard");
      }
    } catch {
      onToast("Could not read clipboard.");
    }
  };

  const handleImportTxtFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const txt = await file.text();
      if (!txt.trim()) {
        onToast("Selected file is empty.");
        return;
      }
      if (mode === "raw") {
        onChangeRecoveryKey(txt);
        onToast(`Loaded "${file.name}" verbatim.`);
      } else {
        appendParsedCodes(txt, file.name);
      }
    } catch {
      onToast("Failed to read selected file.");
    }
  };

  return (
    <div
      className="p-3 border rounded-[2px] space-y-2.5"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--rule)",
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".txt,.text,.md,.csv,.key,text/plain"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          void handleImportTxtFile(f);
          e.target.value = "";
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
          style={{ color: "var(--ink-muted)" }}
        >
          {standalone
            ? "Recovery Key / Backup Codes"
            : "Recovery Keys / Backup Codes (Optional)"}
        </label>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setMode("codes")}
            className="px-2 h-6 rounded-[2px] border font-mono-tech text-[9.5px] uppercase tracking-[0.08em] cursor-pointer transition-colors flex items-center gap-1.5"
            style={{
              borderColor: mode === "codes" ? "var(--accent)" : "var(--rule)",
              backgroundColor:
                mode === "codes" ? "var(--accent-soft)" : "transparent",
              color: mode === "codes" ? "var(--accent)" : "var(--ink-muted)",
            }}
          >
            <span>Backup Codes</span>
            {nonEmptyCodeCount > 0 && (
              <span className="opacity-80">({nonEmptyCodeCount})</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setMode("raw")}
            className="px-2 h-6 rounded-[2px] border font-mono-tech text-[9.5px] uppercase tracking-[0.08em] cursor-pointer transition-colors flex items-center gap-1.5"
            style={{
              borderColor: mode === "raw" ? "var(--accent)" : "var(--rule)",
              backgroundColor:
                mode === "raw" ? "var(--accent-soft)" : "transparent",
              color: mode === "raw" ? "var(--accent)" : "var(--ink-muted)",
            }}
          >
            <span>Single / Raw Text</span>
            {hasRawKey && (
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: "var(--accent)" }}
              />
            )}
          </button>
        </div>
      </div>

      {mode === "codes" ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px]" style={{ color: "var(--ink-faint)" }}>
              One code per row. Paste a multi-line block to auto-split (spaces inside codes are preserved).
            </span>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => void handlePasteFromClipboard()}
                className="font-mono-tech text-[10px] flex items-center gap-1 cursor-pointer hover:underline"
                style={{ color: "var(--ink-muted)" }}
              >
                <ClipboardPaste className="w-3 h-3" />
                Paste Codes
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="font-mono-tech text-[10px] flex items-center gap-1 cursor-pointer hover:underline"
                style={{ color: "var(--ink-muted)" }}
              >
                <FileUp className="w-3 h-3" />
                Import .txt
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeRecoveryCodes([
                    ...recoveryCodes,
                    { code: "", used: false },
                  ])
                }
                className="font-mono-tech text-[10px] flex items-center gap-0.5 cursor-pointer hover:underline"
                style={{ color: "var(--accent)" }}
              >
                <Plus className="w-3 h-3" />
                Add Code
              </button>
            </div>
          </div>

          {recoveryCodes.length === 0 ? (
            <div
              className="p-2.5 border border-dashed rounded-[2px] flex items-center justify-between gap-2 text-[11px]"
              style={{
                borderColor: "var(--rule)",
                color: "var(--ink-faint)",
              }}
            >
              <span>No backup codes added yet.</span>
              <button
                type="button"
                onClick={() =>
                  onChangeRecoveryCodes([{ code: "", used: false }])
                }
                className="font-mono-tech text-[10px] uppercase tracking-[0.08em] cursor-pointer hover:underline"
                style={{ color: "var(--accent)" }}
              >
                + Add First Code
              </button>
            </div>
          ) : (
            <div className="space-y-1.5">
              {recoveryCodes.map((entry, idx) => (
                <div key={idx} className="flex items-center gap-1.5">
                  <span
                    className="font-mono-tech text-[10px] w-7 shrink-0 text-right select-none"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    [{String(idx + 1).padStart(2, "0")}]
                  </span>
                  <Input
                    value={entry.code}
                    onChange={(e) => {
                      const v = e.target.value;
                      const next = [...recoveryCodes];
                      next[idx] = { ...next[idx], code: v };
                      onChangeRecoveryCodes(next);
                    }}
                    onPaste={(e) => {
                      const text = e.clipboardData.getData("text");
                      if (/\r?\n/.test(text)) {
                        const parsed = parseRecoveryCodesBlock(text);
                        if (parsed.length > 1) {
                          e.preventDefault();
                          const next = [...recoveryCodes];
                          if (!entry.code.trim()) {
                            next.splice(idx, 1, ...parsed);
                          } else {
                            next.splice(idx + 1, 0, ...parsed);
                          }
                          onChangeRecoveryCodes(next);
                          onToast(`Split ${parsed.length} recovery codes.`);
                        }
                      }
                    }}
                    placeholder="e.g. a1b2c-3d4e5 or 1234 5678"
                    className={`flex-1 font-mono-tech text-[11.5px] ${
                      entry.used ? "line-through opacity-60" : ""
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const next = [...recoveryCodes];
                      next[idx] = { ...next[idx], used: !next[idx].used };
                      onChangeRecoveryCodes(next);
                    }}
                    className="px-2 h-8 rounded-[2px] border font-mono-tech text-[9.5px] uppercase tracking-[0.08em] cursor-pointer shrink-0 flex items-center gap-1 transition-colors"
                    style={{
                      borderColor: entry.used
                        ? "var(--rule-strong)"
                        : "var(--rule)",
                      backgroundColor: entry.used
                        ? "var(--bg-active)"
                        : "transparent",
                      color: entry.used
                        ? "var(--ink-faint)"
                        : "var(--ink-muted)",
                    }}
                    title={
                      entry.used
                        ? "Marked as used — click to mark unused"
                        : "Click to mark as used"
                    }
                  >
                    {entry.used && <Check className="w-3 h-3" />}
                    {entry.used ? "Used" : "Unused"}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeRecoveryCodes(
                        recoveryCodes.filter((_, i) => i !== idx)
                      )
                    }
                    className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                    style={{ color: "var(--ink-faint)" }}
                    title="Remove code"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px]" style={{ color: "var(--ink-faint)" }}>
              Stored verbatim as-is (single recovery key, 12/24-word seed phrase, or raw multi-line text).
            </span>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => void handlePasteFromClipboard()}
                className="font-mono-tech text-[10px] flex items-center gap-1 cursor-pointer hover:underline"
                style={{ color: "var(--ink-muted)" }}
              >
                <ClipboardPaste className="w-3 h-3" />
                Paste
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="font-mono-tech text-[10px] flex items-center gap-1 cursor-pointer hover:underline"
                style={{ color: "var(--ink-muted)" }}
              >
                <FileUp className="w-3 h-3" />
                Import .txt
              </button>
            </div>
          </div>

          <Textarea
            rows={standalone ? 6 : 4}
            value={recoveryKey}
            onChange={(e) => onChangeRecoveryKey(e.target.value)}
            placeholder="Paste single recovery key (Apple, BitLocker, Steam), 12/24-word seed phrase, or raw recovery text..."
            className="font-mono-tech text-[11.5px]"
          />
        </div>
      )}
    </div>
  );
}
