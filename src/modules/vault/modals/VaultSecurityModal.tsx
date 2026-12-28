import { useState } from "react";
import { Modal } from "../../../core/ui";
import type { VaultRecoveryKit, VaultStatus } from "../types";
import { SecurityDangerTab } from "./SecurityDangerTab";
import { SecurityPasswordTab } from "./SecurityPasswordTab";
import { SecurityRecoveryTab } from "./SecurityRecoveryTab";
import { SecuritySettingsTab } from "./SecuritySettingsTab";

export interface VaultSecurityModalProps {
  open: boolean;
  status: VaultStatus;
  onClose: () => void;
  onStatusUpdated: (next: VaultStatus) => void;
  onWiped: (next: VaultStatus) => void;
  onToast: (msg: string) => void;
}

type SecurityTabId = "recovery" | "password" | "timers" | "danger";

const SECURITY_TABS: { id: SecurityTabId; label: string }[] = [
  { id: "recovery", label: "Recovery Keys" },
  { id: "password", label: "Master Password" },
  { id: "timers", label: "Auto-Lock & Clipboard" },
  { id: "danger", label: "Wipe Vault" },
];

export function VaultSecurityModal({
  open,
  status,
  onClose,
  onStatusUpdated,
  onWiped,
  onToast,
}: VaultSecurityModalProps) {
  const [section, setSection] = useState<SecurityTabId>("recovery");
  const [newKit, setNewKit] = useState<VaultRecoveryKit | null>(null);
  const [kitDownloaded, setKitDownloaded] = useState(false);
  const [kitConfirmed, setKitConfirmed] = useState(false);

  const handleClose = () => {
    if (newKit && !(kitDownloaded && kitConfirmed)) {
      onToast(
        "Please download and confirm your new Recovery Kit before closing."
      );
      return;
    }
    setNewKit(null);
    setKitDownloaded(false);
    setKitConfirmed(false);
    onClose();
  };

  if (!open) return null;

  return (
    <Modal
      onClose={handleClose}
      title="Vault Security & Recovery"
      subtitle={`VAULT ${status.vaultId.slice(0, 8).toUpperCase()} · XCHACHA20-POLY1305`}
      size="xl"
    >
      <div className="p-5 space-y-4">
        <div
          className="flex items-center gap-1 border-b pb-2"
          style={{ borderColor: "var(--rule)" }}
        >
          {SECURITY_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              disabled={Boolean(newKit)}
              onClick={() => setSection(tab.id)}
              className="px-2.5 h-7 rounded-[2px] font-mono-tech text-[10.5px] uppercase tracking-[0.1em] cursor-pointer transition-colors disabled:opacity-50"
              style={{
                backgroundColor:
                  section === tab.id ? "var(--bg-active)" : "transparent",
                color:
                  section === tab.id
                    ? tab.id === "danger"
                      ? "#dc2626"
                      : "var(--accent)"
                    : "var(--ink-muted)",
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {section === "recovery" && (
          <SecurityRecoveryTab
            open={open}
            status={status}
            newKit={newKit}
            kitDownloaded={kitDownloaded}
            kitConfirmed={kitConfirmed}
            onNewKitCreated={(kit) => {
              setNewKit(kit);
              setKitDownloaded(false);
              setKitConfirmed(false);
              onStatusUpdated(kit.status);
            }}
            onKitDownloaded={() => setKitDownloaded(true)}
            onKitConfirmedChange={setKitConfirmed}
            onDoneRotation={() => {
              setNewKit(null);
              setKitDownloaded(false);
              setKitConfirmed(false);
              onToast("Recovery keys rotated.");
            }}
            onToast={onToast}
          />
        )}

        {section === "password" && (
          <SecurityPasswordTab
            open={open}
            onStatusUpdated={onStatusUpdated}
            onToast={onToast}
          />
        )}

        {section === "timers" && (
          <SecuritySettingsTab
            open={open}
            status={status}
            onStatusUpdated={onStatusUpdated}
            onToast={onToast}
          />
        )}

        {section === "danger" && (
          <SecurityDangerTab
            open={open}
            onWiped={(next) => {
              setNewKit(null);
              onWiped(next);
              onClose();
            }}
          />
        )}
      </div>
    </Modal>
  );
}
