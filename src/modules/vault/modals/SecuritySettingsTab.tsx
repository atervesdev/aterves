import { useEffect, useState } from "react";
import { Button } from "../../../core/ui";
import { vaultUpdateSettings } from "../api";
import type { VaultStatus } from "../types";

export interface SecuritySettingsTabProps {
  open: boolean;
  status: VaultStatus;
  onStatusUpdated: (next: VaultStatus) => void;
  onToast: (msg: string) => void;
}

const AUTO_LOCK_OPTIONS = [
  { label: "5 min", val: 5 },
  { label: "15 min", val: 15 },
  { label: "30 min", val: 30 },
  { label: "60 min", val: 60 },
  { label: "Manual only", val: 0 },
];

const CLIPBOARD_CLEAR_OPTIONS = [
  { label: "15s", val: 15 },
  { label: "25s", val: 25 },
  { label: "45s", val: 45 },
  { label: "60s", val: 60 },
  { label: "Never", val: 0 },
];

export function SecuritySettingsTab({
  open,
  status,
  onStatusUpdated,
  onToast,
}: SecuritySettingsTabProps) {
  const [autoLockMin, setAutoLockMin] = useState(status.autoLockMinutes);
  const [clipClearSec, setClipClearSec] = useState(status.clipboardClearSeconds);
  const [savingTimers, setSavingTimers] = useState(false);

  useEffect(() => {
    if (open) {
      setAutoLockMin(status.autoLockMinutes);
      setClipClearSec(status.clipboardClearSeconds);
    }
  }, [open, status.autoLockMinutes, status.clipboardClearSeconds]);

  const handleSaveTimers = async () => {
    setSavingTimers(true);
    try {
      const next = await vaultUpdateSettings(autoLockMin, clipClearSec);
      onStatusUpdated(next);
      onToast("Vault security timers saved.");
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingTimers(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <label
          className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1.5"
          style={{ color: "var(--ink-muted)" }}
        >
          Auto-Lock Idle Timeout
        </label>
        <div className="flex flex-wrap gap-1.5">
          {AUTO_LOCK_OPTIONS.map((opt) => (
            <button
              key={opt.val}
              type="button"
              onClick={() => setAutoLockMin(opt.val)}
              className="px-3 h-7 rounded-[2px] border font-mono-tech text-[11px] cursor-pointer"
              style={{
                borderColor:
                  autoLockMin === opt.val ? "var(--accent)" : "var(--rule)",
                backgroundColor:
                  autoLockMin === opt.val ? "var(--accent-soft)" : "transparent",
                color:
                  autoLockMin === opt.val
                    ? "var(--accent)"
                    : "var(--ink-secondary)",
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label
          className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1.5"
          style={{ color: "var(--ink-muted)" }}
        >
          Clipboard Auto-Clear (Windows Win+V &amp; Cloud Sync Always Excluded)
        </label>
        <div className="flex flex-wrap gap-1.5">
          {CLIPBOARD_CLEAR_OPTIONS.map((opt) => (
            <button
              key={opt.val}
              type="button"
              onClick={() => setClipClearSec(opt.val)}
              className="px-3 h-7 rounded-[2px] border font-mono-tech text-[11px] cursor-pointer"
              style={{
                borderColor:
                  clipClearSec === opt.val ? "var(--accent)" : "var(--rule)",
                backgroundColor:
                  clipClearSec === opt.val
                    ? "var(--accent-soft)"
                    : "transparent",
                color:
                  clipClearSec === opt.val
                    ? "var(--accent)"
                    : "var(--ink-secondary)",
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex justify-end">
        <Button
          variant="primary"
          size="sm"
          disabled={savingTimers}
          onClick={() => void handleSaveTimers()}
        >
          {savingTimers ? "Saving..." : "Save Security Timers"}
        </Button>
      </div>
    </div>
  );
}
