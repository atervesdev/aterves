import { useEffect, useState } from "react";
import { Check, Download, KeyRound, RefreshCw, ShieldAlert } from "lucide-react";
import { Button, Checkbox, Input } from "../../../core/ui";
import {
  vaultDownloadRecoveryKit,
  vaultRegenerateRecoveryKeys,
} from "../api";
import type { VaultRecoveryKit, VaultStatus } from "../types";

export interface SecurityRecoveryTabProps {
  open: boolean;
  status: VaultStatus;
  newKit: VaultRecoveryKit | null;
  kitDownloaded: boolean;
  kitConfirmed: boolean;
  onNewKitCreated: (kit: VaultRecoveryKit) => void;
  onKitDownloaded: () => void;
  onKitConfirmedChange: (checked: boolean) => void;
  onDoneRotation: () => void;
  onToast: (msg: string) => void;
}

export function SecurityRecoveryTab({
  open,
  status,
  newKit,
  kitDownloaded,
  kitConfirmed,
  onNewKitCreated,
  onKitDownloaded,
  onKitConfirmedChange,
  onDoneRotation,
  onToast,
}: SecurityRecoveryTabProps) {
  const [regenPassword, setRegenPassword] = useState("");
  const [regenBusy, setRegenBusy] = useState(false);
  const [regenError, setRegenError] = useState("");

  useEffect(() => {
    if (open) {
      setRegenPassword("");
      setRegenError("");
    }
  }, [open]);

  const handleRegenerate = async () => {
    if (!regenPassword) {
      setRegenError("Enter your current Master Password to regenerate keys.");
      return;
    }
    setRegenBusy(true);
    setRegenError("");
    try {
      const kit = await vaultRegenerateRecoveryKeys(regenPassword);
      setRegenPassword("");
      onNewKitCreated(kit);
    } catch (err) {
      setRegenError(err instanceof Error ? err.message : String(err));
    } finally {
      setRegenBusy(false);
    }
  };

  const handleDownloadNewKit = async () => {
    if (!newKit) return;
    try {
      const saved = await vaultDownloadRecoveryKit(
        newKit.recoveryKitText,
        newKit.status.vaultId
      );
      if (saved) {
        onKitDownloaded();
        onToast("New Recovery Kit saved.");
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err));
    }
  };

  if (!newKit) {
    return (
      <div className="space-y-4">
        <div
          className="p-3 border rounded-[2px] flex items-center justify-between gap-3"
          style={{
            backgroundColor: "var(--bg-base)",
            borderColor:
              status.recoveryKeysRemaining <= 2 ? "#d97706" : "var(--rule)",
          }}
        >
          <div>
            <div
              className="text-[12.5px] font-medium"
              style={{ color: "var(--ink-primary)" }}
            >
              {status.recoveryKeysRemaining} of 6 single-use recovery keys remaining
            </div>
            <div
              className="text-[11px] mt-0.5"
              style={{ color: "var(--ink-muted)" }}
            >
              Regenerating creates 6 brand-new keys and permanently invalidates all previous recovery keys.
            </div>
          </div>
          <KeyRound
            className="w-5 h-5 stroke-[1.3] shrink-0"
            style={{
              color:
                status.recoveryKeysRemaining <= 2 ? "#d97706" : "var(--accent)",
            }}
          />
        </div>

        <div className="space-y-2">
          <label
            className="block font-mono-tech text-[10px] uppercase tracking-[0.14em]"
            style={{ color: "var(--ink-muted)" }}
          >
            Confirm Current Master Password
          </label>
          <Input
            className="w-full"
            type="password"
            value={regenPassword}
            onChange={(e) => setRegenPassword(e.target.value)}
            placeholder="Enter current Master Password"
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleRegenerate();
            }}
          />
          {regenError && (
            <p className="text-[11.5px]" style={{ color: "#dc2626" }}>
              {regenError}
            </p>
          )}
        </div>

        <div className="flex justify-end">
          <Button
            variant="primary"
            size="sm"
            disabled={regenBusy || !regenPassword}
            onClick={() => void handleRegenerate()}
          >
            <RefreshCw className="w-3.5 h-3.5 stroke-[1.4]" />
            {regenBusy ? "Generating..." : "Regenerate 6 Recovery Keys"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div
        className="p-3 border rounded-[2px] flex items-start gap-2.5"
        style={{
          backgroundColor: "var(--accent-soft)",
          borderColor: "var(--accent)",
        }}
      >
        <ShieldAlert
          className="w-4 h-4 stroke-[1.5] shrink-0 mt-0.5"
          style={{ color: "var(--accent)" }}
        />
        <div
          className="text-[11.5px] leading-relaxed"
          style={{ color: "var(--ink-primary)" }}
        >
          <strong>Old recovery keys are now invalid.</strong> Download this new
          Recovery Kit now — these keys are never stored in plaintext and will
          not be shown again once you close this dialog.
        </div>
      </div>

      <div
        className="p-3 border rounded-[2px] grid grid-cols-1 gap-1.5 font-mono-tech text-[11.5px]"
        style={{
          backgroundColor: "var(--bg-base)",
          borderColor: "var(--rule-strong)",
          color: "var(--ink-primary)",
        }}
      >
        {newKit.recoveryCodes.map((code, idx) => (
          <div key={code} className="flex items-center justify-between gap-2">
            <span>
              <span style={{ color: "var(--ink-faint)" }}>
                [{String(idx + 1).padStart(2, "0")}]{" "}
              </span>
              <span className="select-all">{code}</span>
            </span>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <Button
          variant="primary"
          size="sm"
          onClick={() => void handleDownloadNewKit()}
        >
          <Download className="w-3.5 h-3.5 stroke-[1.5]" />
          {kitDownloaded
            ? "Download Recovery Kit Again (.txt)"
            : "Download Recovery Kit (.txt) *"}
        </Button>
        {kitDownloaded && (
          <span
            className="font-mono-tech text-[10.5px] flex items-center gap-1"
            style={{ color: "#16a34a" }}
          >
            <Check className="w-3.5 h-3.5" />
            Saved
          </span>
        )}
      </div>

      <Checkbox
        checked={kitConfirmed}
        onChange={(e) => onKitConfirmedChange(e.target.checked)}
        className="items-start text-[11.5px] pt-1"
        label={
          <span style={{ color: "var(--ink-secondary)" }}>
            I have saved my new Recovery Kit in a safe offline place. I
            understand that losing both my Master Password and these keys means
            permanent data loss.
          </span>
        }
      />

      <div className="flex justify-end pt-2">
        <Button
          variant="outline"
          size="sm"
          disabled={!(kitDownloaded && kitConfirmed)}
          onClick={onDoneRotation}
        >
          Done
        </Button>
      </div>
    </div>
  );
}
