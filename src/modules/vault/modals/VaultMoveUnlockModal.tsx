import { useEffect, useState } from "react";
import { Eye, EyeOff, FileLock2, Lock, LockOpen, Shield } from "lucide-react";
import type { WorkspaceItem } from "../../../core/types";
import { Button, Checkbox, Input, Modal } from "../../../core/ui";
import { vaultGetStatus, vaultUnlock } from "../api";

export interface VaultMoveUnlockModalProps {
  items: WorkspaceItem[];
  initialCopyMode: boolean;
  onClose: () => void;
  onOpenVault: () => void;
  onUnlockedAndMove: (items: WorkspaceItem[], copyMode: boolean) => Promise<void>;
}

export function VaultMoveUnlockModal({
  items,
  initialCopyMode,
  onClose,
  onOpenVault,
  onUnlockedAndMove,
}: VaultMoveUnlockModalProps) {
  const [initialized, setInitialized] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [copyMode, setCopyMode] = useState(initialCopyMode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void vaultGetStatus()
      .then((s) => {
        if (active) setInitialized(s.initialized);
      })
      .catch(() => {
        if (active) setInitialized(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async () => {
    if (!password) return;
    setBusy(true);
    setError("");
    try {
      await vaultUnlock(password);
      setPassword("");
      await onUnlockedAndMove(items, copyMode);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      onClose={onClose}
      title={copyMode ? "Copy to Vault" : "Move to Vault"}
      subtitle={`${items.length} ${items.length === 1 ? "FILE" : "FILES"} · E2EE`}
      size="md"
    >
      <div className="p-5 space-y-4">
        <div
          className="p-2.5 border rounded-[2px] max-h-[120px] overflow-y-auto space-y-1"
          style={{
            backgroundColor: "var(--bg-base)",
            borderColor: "var(--rule)",
          }}
        >
          {items.map((it) => (
            <div
              key={it.id}
              className="flex items-center justify-between gap-2 font-mono-tech text-[11px]"
            >
              <span
                className="flex items-center gap-1.5 truncate"
                style={{ color: "var(--ink-primary)" }}
              >
                <FileLock2
                  className="w-3 h-3 shrink-0"
                  style={{ color: "var(--accent)" }}
                />
                <span className="truncate">{it.name}</span>
              </span>
              <span className="shrink-0" style={{ color: "var(--ink-faint)" }}>
                {it.sizeLabel}
              </span>
            </div>
          ))}
        </div>

        {initialized === null ? (
          <div
            className="py-4 text-center font-mono-tech text-[11px]"
            style={{ color: "var(--ink-faint)" }}
          >
            CHECKING VAULT STATUS...
          </div>
        ) : !initialized ? (
          <div className="space-y-3">
            <p
              className="text-[12px] leading-relaxed"
              style={{ color: "var(--ink-secondary)" }}
            >
              Your Aterves Vault hasn&apos;t been initialized yet. Set up your
              Master Password and download your Recovery Kit first, then move
              files into Vault.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  onClose();
                  onOpenVault();
                }}
              >
                <Shield className="w-3.5 h-3.5 stroke-[1.4]" />
                Set Up Vault
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Unlock Vault with Master Password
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
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter Master Password"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleSubmit();
                }}
              />
              {error && (
                <p className="text-[11.5px] mt-1.5" style={{ color: "#dc2626" }}>
                  {error}
                </p>
              )}
            </div>

            <Checkbox
              checked={!copyMode}
              onChange={(e) => setCopyMode(!e.target.checked)}
              className="text-[11.5px]"
              label={
                <span style={{ color: "var(--ink-secondary)" }}>
                  Remove original plaintext file from workspace after encrypting
                </span>
              }
            />

            <div
              className="pt-2 border-t flex items-center justify-end gap-2"
              style={{ borderColor: "var(--rule)" }}
            >
              <Button variant="ghost" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={busy || !password}
                onClick={() => void handleSubmit()}
              >
                {copyMode ? (
                  <Lock className="w-3.5 h-3.5 stroke-[1.4]" />
                ) : (
                  <LockOpen className="w-3.5 h-3.5 stroke-[1.4]" />
                )}
                {busy
                  ? "Encrypting..."
                  : copyMode
                  ? "Unlock & Copy to Vault"
                  : "Unlock & Move to Vault"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
