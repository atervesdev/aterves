import {
  Check,
  Download,
  Eye,
  EyeOff,
  Lock,
  LockOpen,
  Shield,
  ShieldAlert,
} from "lucide-react";
import { Button, Checkbox, Input } from "../../../core/ui";
import { evaluatePasswordStrength } from "../modals/passwordStrength";
import type { VaultRecoveryKit } from "../types";

export interface VaultSetupViewProps {
  bilingual: boolean;
  setupPw: string;
  setupConfirm: string;
  setupShowPw: boolean;
  setupBusy: boolean;
  setupError: string;
  pendingRecoveryKit: VaultRecoveryKit | null;
  setupKitDownloaded: boolean;
  setupKitAck: boolean;
  onChangeSetupPw: (v: string) => void;
  onChangeSetupConfirm: (v: string) => void;
  onToggleShowPw: () => void;
  onSubmitSetup: () => void;
  onDownloadKit: () => void;
  onChangeKitAck: (checked: boolean) => void;
  onEnterVault: () => void;
}

export function VaultSetupView({
  bilingual,
  setupPw,
  setupConfirm,
  setupShowPw,
  setupBusy,
  setupError,
  pendingRecoveryKit,
  setupKitDownloaded,
  setupKitAck,
  onChangeSetupPw,
  onChangeSetupConfirm,
  onToggleShowPw,
  onSubmitSetup,
  onDownloadKit,
  onChangeKitAck,
  onEnterVault,
}: VaultSetupViewProps) {
  const strength = evaluatePasswordStrength(setupPw);

  return (
    <div className="flex-1 h-full overflow-y-auto flex items-center justify-center p-6">
      <div
        className="w-full max-w-[520px] border rounded-[3px] p-6 space-y-5"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--rule-strong)",
        }}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-[2px] border flex items-center justify-center"
              style={{
                borderColor: "var(--accent)",
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent)",
              }}
            >
              <Shield className="w-5 h-5 stroke-[1.35]" />
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <h1
                  className="aterves-title text-[16px]"
                  style={{ color: "var(--ink-primary)" }}
                >
                  Aterves Vault
                </h1>
                {bilingual && (
                  <span
                    className="font-jp-display text-[11px] font-extralight tracking-[0.16em]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    金庫
                  </span>
                )}
              </div>
              <p
                className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
                style={{ color: "var(--ink-faint)" }}
              >
                {pendingRecoveryKit
                  ? "STEP 2 / 2 · DOWNLOAD MANDATORY RECOVERY KIT"
                  : "STEP 1 / 2 · ZERO-KNOWLEDGE E2EE SETUP"}
              </p>
            </div>
          </div>
        </div>

        {!pendingRecoveryKit ? (
          <>
            <div
              className="p-3 border rounded-[2px] text-[12px] leading-relaxed space-y-1"
              style={{
                backgroundColor: "var(--bg-base)",
                borderColor: "var(--rule)",
                color: "var(--ink-secondary)",
              }}
            >
              <p>
                Everything in your Vault—logins, TOTP 2FA, API keys,{" "}
                <code className="font-mono-tech text-[11px]">.env</code>{" "}
                secrets, notes, and encrypted files—is encrypted locally using{" "}
                <strong style={{ color: "var(--ink-primary)" }}>
                  Argon2id + XChaCha20-Poly1305
                </strong>
                .
              </p>
              <p style={{ color: "var(--ink-muted)" }}>
                Your Master Password is never saved anywhere. In the next step,
                you will download 6 single-use Recovery Keys in case you ever
                forget it.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    Master Password (min 10 characters)
                  </label>
                  <button
                    type="button"
                    onClick={onToggleShowPw}
                    className="font-mono-tech text-[10px] flex items-center gap-1 cursor-pointer"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {setupShowPw ? (
                      <EyeOff className="w-3 h-3" />
                    ) : (
                      <Eye className="w-3 h-3" />
                    )}
                    {setupShowPw ? "Hide" : "Show"}
                  </button>
                </div>
                <Input
                  className="w-full"
                  type={setupShowPw ? "text" : "password"}
                  value={setupPw}
                  onChange={(e) => onChangeSetupPw(e.target.value)}
                  placeholder="Choose a strong Master Password"
                  autoFocus
                />
                {setupPw && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="flex-1 flex gap-1 h-1">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className="flex-1 rounded-[1px]"
                          style={{
                            backgroundColor:
                              strength.score >= step
                                ? strength.color
                                : "var(--rule)",
                          }}
                        />
                      ))}
                    </div>
                    <span
                      className="font-mono-tech text-[10px]"
                      style={{ color: strength.color }}
                    >
                      {strength.label}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <label
                  className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Confirm Master Password
                </label>
                <Input
                  className="w-full"
                  type={setupShowPw ? "text" : "password"}
                  value={setupConfirm}
                  onChange={(e) => onChangeSetupConfirm(e.target.value)}
                  placeholder="Re-enter Master Password"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") onSubmitSetup();
                  }}
                />
              </div>

              {setupError && (
                <p className="text-[11.5px]" style={{ color: "#dc2626" }}>
                  {setupError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between pt-2">
              <span
                className="font-mono-tech text-[10px]"
                style={{ color: "var(--ink-faint)" }}
              >
                ISOLATED FROM AI &amp; GLOBAL SEARCH
              </span>
              <Button
                variant="primary"
                size="md"
                disabled={setupBusy || setupPw.length < 10 || !setupConfirm}
                onClick={onSubmitSetup}
              >
                <Lock className="w-3.5 h-3.5 stroke-[1.5]" />
                {setupBusy ? "Deriving Key..." : "Create Encrypted Vault"}
              </Button>
            </div>
          </>
        ) : (
          <>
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
                className="text-[12px] leading-relaxed"
                style={{ color: "var(--ink-primary)" }}
              >
                <strong>Download and store these 6 Recovery Keys now.</strong>{" "}
                Each key is single-use and lets you reset a forgotten Master
                Password.{" "}
                <strong>
                  If you forget your Master Password AND lose these keys, your
                  Vault is permanently gone.
                </strong>{" "}
                You can regenerate a fresh set anytime from inside your Vault.
              </div>
            </div>

            <div
              className="p-3.5 border rounded-[2px] space-y-1.5 font-mono-tech text-[11.5px]"
              style={{
                backgroundColor: "var(--bg-base)",
                borderColor: "var(--rule-strong)",
                color: "var(--ink-primary)",
              }}
            >
              {pendingRecoveryKit.recoveryCodes.map((code, idx) => (
                <div key={code} className="flex items-center gap-2">
                  <span style={{ color: "var(--ink-faint)" }}>
                    [{String(idx + 1).padStart(2, "0")}]
                  </span>
                  <span className="select-all tracking-wide">{code}</span>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2.5">
              <Button variant="primary" size="md" onClick={onDownloadKit}>
                <Download className="w-3.5 h-3.5 stroke-[1.5]" />
                {setupKitDownloaded
                  ? "Download Recovery Kit Again (.txt)"
                  : "Download Recovery Kit (.txt) *"}
              </Button>
              {setupKitDownloaded && (
                <span
                  className="font-mono-tech text-[11px] flex items-center gap-1"
                  style={{ color: "#16a34a" }}
                >
                  <Check className="w-3.5 h-3.5" />
                  Downloaded
                </span>
              )}
            </div>

            <Checkbox
              checked={setupKitAck}
              onChange={(e) => onChangeKitAck(e.target.checked)}
              className="items-start gap-2.5 text-[12px]"
              label={
                <span style={{ color: "var(--ink-secondary)" }}>
                  I have downloaded and stored my Recovery Kit safely. I
                  understand these keys will not be shown again and cannot be
                  recovered if lost.
                </span>
              }
            />

            <div
              className="pt-3 border-t flex justify-end"
              style={{ borderColor: "var(--rule)" }}
            >
              <Button
                variant="primary"
                size="md"
                disabled={!(setupKitDownloaded && setupKitAck)}
                onClick={onEnterVault}
              >
                <LockOpen className="w-3.5 h-3.5 stroke-[1.5]" />
                Enter Vault
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
