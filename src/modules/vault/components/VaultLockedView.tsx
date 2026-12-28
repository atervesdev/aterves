import { AlertTriangle, Eye, EyeOff, KeyRound, Lock, LockOpen } from "lucide-react";
import { Button, Input, Modal } from "../../../core/ui";
import { evaluatePasswordStrength } from "../modals/passwordStrength";
import type { VaultStatus } from "../types";

export interface VaultLockedViewProps {
  bilingual: boolean;
  status: VaultStatus;
  unlockMode: "password" | "recover";
  unlockPw: string;
  unlockShowPw: boolean;
  unlockBusy: boolean;
  unlockError: string;
  recCodeInput: string;
  recNewPw: string;
  recNewPwConfirm: string;
  recBusy: boolean;
  recError: string;
  lockedWipeOpen: boolean;
  lockedWipeConfirm: string;
  lockedWipeBusy: boolean;
  lockedWipeError: string;
  onChangeUnlockMode: (mode: "password" | "recover") => void;
  onChangeUnlockPw: (v: string) => void;
  onToggleUnlockShowPw: () => void;
  onSubmitUnlock: () => void;
  onChangeRecCodeInput: (v: string) => void;
  onChangeRecNewPw: (v: string) => void;
  onChangeRecNewPwConfirm: (v: string) => void;
  onSubmitRecover: () => void;
  onOpenLockedWipe: () => void;
  onCloseLockedWipe: () => void;
  onChangeLockedWipeConfirm: (v: string) => void;
  onSubmitLockedWipe: () => void;
}

export function VaultLockedView({
  bilingual,
  status,
  unlockMode,
  unlockPw,
  unlockShowPw,
  unlockBusy,
  unlockError,
  recCodeInput,
  recNewPw,
  recNewPwConfirm,
  recBusy,
  recError,
  lockedWipeOpen,
  lockedWipeConfirm,
  lockedWipeBusy,
  lockedWipeError,
  onChangeUnlockMode,
  onChangeUnlockPw,
  onToggleUnlockShowPw,
  onSubmitUnlock,
  onChangeRecCodeInput,
  onChangeRecNewPw,
  onChangeRecNewPwConfirm,
  onSubmitRecover,
  onOpenLockedWipe,
  onCloseLockedWipe,
  onChangeLockedWipeConfirm,
  onSubmitLockedWipe,
}: VaultLockedViewProps) {
  const recStrength = evaluatePasswordStrength(recNewPw);

  return (
    <div className="flex-1 h-full overflow-y-auto flex items-center justify-center p-6">
      <div
        className="w-full max-w-[440px] border rounded-[3px] p-6 space-y-5"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--rule-strong)",
        }}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-[2px] border flex items-center justify-center"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-base)",
                color: "var(--accent)",
              }}
            >
              <Lock className="w-4 h-4 stroke-[1.4]" />
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <h1
                  className="aterves-title text-[16px]"
                  style={{ color: "var(--ink-primary)" }}
                >
                  Vault Locked
                </h1>
                {bilingual && (
                  <span
                    className="font-jp-display text-[11px] font-extralight tracking-[0.16em]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    施錠中
                  </span>
                )}
              </div>
              <p
                className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
                style={{ color: "var(--ink-faint)" }}
              >
                {status.itemCount} ENCRYPTED ITEMS · {status.recoveryKeysRemaining} RECOVERY KEYS
              </p>
            </div>
          </div>
        </div>

        {unlockMode === "password" ? (
          <div className="space-y-3.5">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Master Password
                </label>
                <button
                  type="button"
                  onClick={onToggleUnlockShowPw}
                  className="font-mono-tech text-[10px] flex items-center gap-1 cursor-pointer"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {unlockShowPw ? (
                    <EyeOff className="w-3 h-3" />
                  ) : (
                    <Eye className="w-3 h-3" />
                  )}
                  {unlockShowPw ? "Hide" : "Show"}
                </button>
              </div>
              <Input
                className="w-full"
                type={unlockShowPw ? "text" : "password"}
                value={unlockPw}
                onChange={(e) => onChangeUnlockPw(e.target.value)}
                placeholder="Enter Master Password"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter") onSubmitUnlock();
                }}
              />
              {unlockError && (
                <p className="text-[11.5px] mt-1.5" style={{ color: "#dc2626" }}>
                  {unlockError}
                </p>
              )}
            </div>

            <Button
              variant="primary"
              size="md"
              className="w-full justify-center"
              disabled={unlockBusy || !unlockPw}
              onClick={onSubmitUnlock}
            >
              <LockOpen className="w-3.5 h-3.5 stroke-[1.5]" />
              {unlockBusy ? "Unlocking..." : "Unlock Vault"}
            </Button>

            <div
              className="pt-3 border-t flex items-center justify-between text-[11px]"
              style={{ borderColor: "var(--rule)" }}
            >
              <button
                type="button"
                onClick={() => onChangeUnlockMode("recover")}
                className="hover:underline cursor-pointer"
                style={{ color: "var(--accent)" }}
              >
                Forgot Master Password? Use Recovery Key
              </button>
              <button
                type="button"
                onClick={onOpenLockedWipe}
                className="hover:underline cursor-pointer"
                style={{ color: "var(--ink-faint)" }}
              >
                Wipe Vault
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div
              className="p-2.5 border rounded-[2px] text-[11.5px] leading-relaxed"
              style={{
                backgroundColor: "var(--bg-base)",
                borderColor: "var(--rule)",
                color: "var(--ink-secondary)",
              }}
            >
              Enter any unused Recovery Key from your downloaded Recovery Kit
              and set a new Master Password. That key will be permanently burned
              once used ({status.recoveryKeysRemaining} remaining).
            </div>

            <div>
              <label
                className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                style={{ color: "var(--ink-muted)" }}
              >
                Recovery Key
              </label>
              <Input
                value={recCodeInput}
                onChange={(e) => onChangeRecCodeInput(e.target.value)}
                placeholder="ATRV-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
                className="w-full font-mono-tech text-[11.5px]"
                autoFocus
              />
            </div>

            <div>
              <label
                className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                style={{ color: "var(--ink-muted)" }}
              >
                New Master Password (min 10 chars)
              </label>
              <Input
                className="w-full"
                type="password"
                value={recNewPw}
                onChange={(e) => onChangeRecNewPw(e.target.value)}
                placeholder="New Master Password"
              />
              {recNewPw && (
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="flex-1 flex gap-1 h-1">
                    {[1, 2, 3, 4].map((step) => (
                      <div
                        key={step}
                        className="flex-1 rounded-[1px]"
                        style={{
                          backgroundColor:
                            recStrength.score >= step
                              ? recStrength.color
                              : "var(--rule)",
                        }}
                      />
                    ))}
                  </div>
                  <span
                    className="font-mono-tech text-[10px]"
                    style={{ color: recStrength.color }}
                  >
                    {recStrength.label}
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
                type="password"
                value={recNewPwConfirm}
                onChange={(e) => onChangeRecNewPwConfirm(e.target.value)}
                placeholder="Repeat new Master Password"
                onKeyDown={(e) => {
                  if (e.key === "Enter") onSubmitRecover();
                }}
              />
            </div>

            {recError && (
              <p className="text-[11.5px]" style={{ color: "#dc2626" }}>
                {recError}
              </p>
            )}

            <div className="flex items-center justify-between pt-2 gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onChangeUnlockMode("password")}
              >
                Back to Unlock
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={
                  recBusy ||
                  !recCodeInput.trim() ||
                  recNewPw.length < 10 ||
                  !recNewPwConfirm
                }
                onClick={onSubmitRecover}
              >
                <KeyRound className="w-3.5 h-3.5 stroke-[1.4]" />
                {recBusy ? "Recovering..." : "Reset Master Password"}
              </Button>
            </div>
          </div>
        )}
      </div>

      {lockedWipeOpen && (
        <Modal
          onClose={onCloseLockedWipe}
          title="Wipe Unrecoverable Vault"
          subtitle="PERMANENTLY ERASE ALL ENCRYPTED ITEMS"
          size="sm"
        >
          <div className="p-5 space-y-3">
            <div
              className="p-2.5 border rounded-[2px] flex items-start gap-2 text-[11.5px]"
              style={{
                borderColor: "rgba(220,38,38,0.45)",
                backgroundColor: "rgba(220,38,38,0.06)",
                color: "var(--ink-primary)",
              }}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#dc2626]" />
              <span>
                If you lost both your Master Password and all Recovery Keys,
                your existing Vault cannot be decrypted. Wiping deletes all
                encrypted entries and files so you can create a fresh Vault.
              </span>
            </div>
            <div>
              <label
                className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                style={{ color: "var(--ink-muted)" }}
              >
                Type WIPE VAULT to confirm
              </label>
              <Input
                className="w-full"
                value={lockedWipeConfirm}
                onChange={(e) => onChangeLockedWipeConfirm(e.target.value)}
                placeholder="WIPE VAULT"
              />
              {lockedWipeError && (
                <p className="text-[11px] mt-1" style={{ color: "#dc2626" }}>
                  {lockedWipeError}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={onCloseLockedWipe}>
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                disabled={
                  lockedWipeBusy || lockedWipeConfirm.trim() !== "WIPE VAULT"
                }
                onClick={onSubmitLockedWipe}
              >
                {lockedWipeBusy ? "Wiping..." : "Permanently Wipe"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
