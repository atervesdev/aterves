import { useEffect, useRef, useState } from "react";
import {
  Check,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  FileUp,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import { Button, Input, Textarea } from "../../core/ui";
import { countRecoveryCodes, parseRecoveryCodesBlock } from "./recovery";
import type { VaultRecoveryCodeEntry } from "./types";

// ============================================================================
// Hybrid Recovery Key / Backup Codes Editor (used by Login & Recovery Key items)
// ============================================================================

export function VaultRecoveryEditor({
  recoveryKey,
  recoveryCodes,
  standalone = false,
  onChangeRecoveryKey,
  onChangeRecoveryCodes,
  onToast,
}: {
  recoveryKey: string;
  recoveryCodes: VaultRecoveryCodeEntry[];
  standalone?: boolean;
  onChangeRecoveryKey: (value: string) => void;
  onChangeRecoveryCodes: (entries: VaultRecoveryCodeEntry[]) => void;
  onToast: (msg: string) => void;
}) {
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
      {/* Hidden .txt file picker */}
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

      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
          style={{ color: "var(--ink-muted)" }}
        >
          {standalone
            ? "Recovery Key / Backup Codes"
            : "Recovery Keys / Backup Codes (Optional)"}
        </label>

        {/* Format mode switch */}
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
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className="text-[11px]"
              style={{ color: "var(--ink-faint)" }}
            >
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
            <span
              className="text-[11px]"
              style={{ color: "var(--ink-faint)" }}
            >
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

// ============================================================================
// Hybrid Recovery Key / Backup Codes Detail Viewer (masked + live used toggle)
// ============================================================================

export function VaultRecoveryViewer({
  itemId,
  recoveryKey,
  recoveryCodes,
  togglingIdx,
  onToggleCodeUsed,
  onCopySecret,
}: {
  itemId: string;
  recoveryKey: string;
  recoveryCodes: VaultRecoveryCodeEntry[];
  togglingIdx: number | null;
  onToggleCodeUsed: (index: number) => void;
  onCopySecret: (value: string, label: string) => void;
}) {
  const [revealRaw, setRevealRaw] = useState(false);
  const [revealedIdx, setRevealedIdx] = useState<Record<number, boolean>>({});

  useEffect(() => {
    setRevealRaw(false);
    setRevealedIdx({});
  }, [itemId]);

  const hasRaw = recoveryKey.trim().length > 0;
  const hasCodes = recoveryCodes.length > 0;
  if (!hasRaw && !hasCodes) return null;

  const { total, unused } = countRecoveryCodes(recoveryCodes);
  const allRevealed =
    hasCodes && recoveryCodes.every((_, idx) => Boolean(revealedIdx[idx]));

  const toggleRevealAll = () => {
    if (allRevealed) {
      setRevealedIdx({});
    } else {
      const next: Record<number, boolean> = {};
      recoveryCodes.forEach((_, idx) => {
        next[idx] = true;
      });
      setRevealedIdx(next);
    }
  };

  const statusColor =
    unused === 0
      ? "#dc2626"
      : unused <= 2
      ? "#d97706"
      : "var(--accent)";

  return (
    <div className="space-y-3">
      {/* 1. Single / Raw Recovery Key (stored verbatim, masked by default) */}
      {hasRaw && (
        <div
          className="border rounded-[2px] overflow-hidden"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--rule)",
          }}
        >
          <div
            className="px-3 py-2 border-b flex items-center justify-between gap-2"
            style={{ borderColor: "var(--rule)" }}
          >
            <span
              className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
              style={{ color: "var(--ink-faint)" }}
            >
              Recovery Key (Raw)
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setRevealRaw((v) => !v)}
                className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ color: "var(--ink-muted)" }}
                title={revealRaw ? "Hide" : "Reveal"}
              >
                {revealRaw ? (
                  <EyeOff className="w-3.5 h-3.5 stroke-[1.4]" />
                ) : (
                  <Eye className="w-3.5 h-3.5 stroke-[1.4]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onCopySecret(recoveryKey, "Recovery Key")}
                className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ color: "var(--ink-secondary)" }}
                title="Copy Recovery Key"
              >
                <Copy className="w-3.5 h-3.5 stroke-[1.4]" />
              </button>
            </div>
          </div>
          <div className="p-3">
            {revealRaw ? (
              <pre
                className="font-mono-tech text-[12px] leading-relaxed whitespace-pre-wrap break-all select-all"
                style={{ color: "var(--ink-primary)" }}
              >
                {recoveryKey}
              </pre>
            ) : (
              <div
                className="font-mono-tech text-[12.5px] select-none"
                style={{ color: "var(--ink-primary)" }}
              >
                ••••••••••••••••••••••••
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. Structured Backup / Recovery Codes (masked per-row + live Used tracking) */}
      {hasCodes && (
        <div
          className="border rounded-[2px] overflow-hidden"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: unused === 0 ? "rgba(220,38,38,0.45)" : "var(--rule)",
          }}
        >
          <div
            className="px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2"
            style={{ borderColor: "var(--rule)" }}
          >
            <div className="flex items-center gap-2">
              <span
                className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
                style={{ color: "var(--ink-faint)" }}
              >
                Backup / Recovery Codes
              </span>
              <span
                className="font-mono-tech text-[9.5px] px-1.5 py-0.5 rounded-[2px] border"
                style={{
                  borderColor: statusColor,
                  color: statusColor,
                }}
              >
                {unused} / {total} UNUSED
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <Button variant="ghost" size="sm" onClick={toggleRevealAll}>
                {allRevealed ? (
                  <EyeOff className="w-3 h-3" />
                ) : (
                  <Eye className="w-3 h-3" />
                )}
                {allRevealed ? "Hide All" : "Reveal All"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={unused === 0}
                onClick={() => {
                  const block = recoveryCodes
                    .filter((c) => !c.used)
                    .map((c) => c.code)
                    .join("\n");
                  onCopySecret(block, "Unused recovery codes");
                }}
              >
                <Copy className="w-3 h-3" />
                Copy Unused
              </Button>
            </div>
          </div>

          <div className="divide-y" style={{ borderColor: "var(--rule)" }}>
            {recoveryCodes.map((entry, idx) => {
              const shown = Boolean(revealedIdx[idx]);
              const busy = togglingIdx === idx;
              return (
                <div
                  key={idx}
                  className="px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1 flex items-center gap-2.5 font-mono-tech text-[12px]">
                    <span
                      className="text-[10px] shrink-0 select-none"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      [{String(idx + 1).padStart(2, "0")}]
                    </span>
                    <span
                      className={`break-all ${
                        entry.used ? "line-through opacity-50" : ""
                      } ${shown ? "select-all" : "select-none"}`}
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {shown ? entry.code : "••••••••••••"}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onToggleCodeUsed(idx)}
                      className="px-2 h-6 rounded-[2px] border font-mono-tech text-[9.5px] uppercase tracking-[0.06em] flex items-center gap-1 hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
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
                          ? "Restore as unused"
                          : "Mark this single-use code as burned/used"
                      }
                    >
                      {entry.used ? (
                        <>
                          <RotateCcw className="w-2.5 h-2.5" />
                          <span>Used</span>
                        </>
                      ) : (
                        <>
                          <Check className="w-2.5 h-2.5" />
                          <span>Mark Used</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setRevealedIdx((prev) => ({
                          ...prev,
                          [idx]: !prev[idx],
                        }))
                      }
                      className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{ color: "var(--ink-muted)" }}
                      title={shown ? "Hide code" : "Reveal code"}
                    >
                      {shown ? (
                        <EyeOff className="w-3 h-3" />
                      ) : (
                        <Eye className="w-3 h-3" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onCopySecret(
                          entry.code,
                          `Recovery code #${idx + 1}`
                        )
                      }
                      className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{ color: "var(--ink-secondary)" }}
                      title={`Copy recovery code #${idx + 1}`}
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
