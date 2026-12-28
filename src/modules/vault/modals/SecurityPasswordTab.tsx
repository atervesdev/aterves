import { useEffect, useState } from "react";
import { Eye, EyeOff, Shield } from "lucide-react";
import { Button, Input } from "../../../core/ui";
import { vaultChangeMasterPassword } from "../api";
import type { VaultStatus } from "../types";
import { evaluatePasswordStrength } from "./passwordStrength";

export interface SecurityPasswordTabProps {
  open: boolean;
  onStatusUpdated: (next: VaultStatus) => void;
  onToast: (msg: string) => void;
}

export function SecurityPasswordTab({
  open,
  onStatusUpdated,
  onToast,
}: SecurityPasswordTabProps) {
  const [curPw, setCurPw] = useState("");
  const [nextPw, setNextPw] = useState("");
  const [nextPwConfirm, setNextPwConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState("");

  useEffect(() => {
    if (open) {
      setCurPw("");
      setNextPw("");
      setNextPwConfirm("");
      setPwError("");
    }
  }, [open]);

  const handleChangeMasterPassword = async () => {
    if (!curPw) {
      setPwError("Enter your current Master Password.");
      return;
    }
    if (nextPw.length < 10) {
      setPwError("New Master Password must be at least 10 characters.");
      return;
    }
    if (nextPw !== nextPwConfirm) {
      setPwError("New passwords do not match.");
      return;
    }
    setPwBusy(true);
    setPwError("");
    try {
      const next = await vaultChangeMasterPassword(curPw, nextPw);
      onStatusUpdated(next);
      setCurPw("");
      setNextPw("");
      setNextPwConfirm("");
      onToast(
        "Master Password updated. Your existing Recovery Keys remain valid."
      );
    } catch (err) {
      setPwError(err instanceof Error ? err.message : String(err));
    } finally {
      setPwBusy(false);
    }
  };

  const pwStrength = evaluatePasswordStrength(nextPw);

  return (
    <div className="space-y-3">
      <p className="text-[11.5px]" style={{ color: "var(--ink-muted)" }}>
        Changing your Master Password re-wraps your Vault Key with a fresh
        Argon2id salt. Your items stay encrypted and your unused Recovery Keys
        remain valid.
      </p>
      <div className="space-y-2.5">
        <div>
          <label
            className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
            style={{ color: "var(--ink-muted)" }}
          >
            Current Master Password
          </label>
          <Input
            className="w-full"
            type={showPw ? "text" : "password"}
            value={curPw}
            onChange={(e) => setCurPw(e.target.value)}
            placeholder="Current Master Password"
          />
        </div>
        <div>
          <div className="flex items-center justify-between mb-1">
            <label
              className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
              style={{ color: "var(--ink-muted)" }}
            >
              New Master Password (min 10 chars)
            </label>
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              className="font-mono-tech text-[10px] flex items-center gap-1 cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
            >
              {showPw ? (
                <EyeOff className="w-3 h-3" />
              ) : (
                <Eye className="w-3 h-3" />
              )}
              {showPw ? "Hide" : "Show"}
            </button>
          </div>
          <Input
            className="w-full"
            type={showPw ? "text" : "password"}
            value={nextPw}
            onChange={(e) => setNextPw(e.target.value)}
            placeholder="New Master Password"
          />
          {nextPw && (
            <div className="mt-1.5 flex items-center gap-2">
              <div className="flex-1 flex gap-1 h-1">
                {[1, 2, 3, 4].map((step) => (
                  <div
                    key={step}
                    className="flex-1 rounded-[1px]"
                    style={{
                      backgroundColor:
                        pwStrength.score >= step
                          ? pwStrength.color
                          : "var(--rule)",
                    }}
                  />
                ))}
              </div>
              <span
                className="font-mono-tech text-[10px]"
                style={{ color: pwStrength.color }}
              >
                {pwStrength.label}
              </span>
            </div>
          )}
        </div>
        <div>
          <label
            className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
            style={{ color: "var(--ink-muted)" }}
          >
            Confirm New Master Password
          </label>
          <Input
            className="w-full"
            type={showPw ? "text" : "password"}
            value={nextPwConfirm}
            onChange={(e) => setNextPwConfirm(e.target.value)}
            placeholder="Repeat new Master Password"
          />
        </div>
        {pwError && (
          <p className="text-[11.5px]" style={{ color: "#dc2626" }}>
            {pwError}
          </p>
        )}
      </div>
      <div className="flex justify-end">
        <Button
          variant="primary"
          size="sm"
          disabled={pwBusy || !curPw || !nextPw || !nextPwConfirm}
          onClick={() => void handleChangeMasterPassword()}
        >
          <Shield className="w-3.5 h-3.5 stroke-[1.4]" />
          {pwBusy ? "Updating..." : "Update Master Password"}
        </Button>
      </div>
    </div>
  );
}
