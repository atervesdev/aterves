import { useEffect, useState } from "react";
import { Check, Copy, Eye, EyeOff, RotateCcw } from "lucide-react";
import { Button } from "../../../core/ui";
import { countRecoveryCodes } from "../recovery";
import type { VaultRecoveryCodeEntry } from "../types";

export interface VaultRecoveryViewerProps {
  itemId: string;
  recoveryKey: string;
  recoveryCodes: VaultRecoveryCodeEntry[];
  togglingIdx: number | null;
  onToggleCodeUsed: (index: number) => void;
  onCopySecret: (value: string, label: string) => void;
}

export function VaultRecoveryViewer({
  itemId,
  recoveryKey,
  recoveryCodes,
  togglingIdx,
  onToggleCodeUsed,
  onCopySecret,
}: VaultRecoveryViewerProps) {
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
    unused === 0 ? "#dc2626" : unused <= 2 ? "#d97706" : "var(--accent)";

  return (
    <div className="space-y-3">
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
                        onCopySecret(entry.code, `Recovery code #${idx + 1}`)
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
