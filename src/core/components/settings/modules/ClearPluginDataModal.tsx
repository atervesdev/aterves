import { Download } from "lucide-react";
import type { PluginDataUsageDto } from "../../../pluginLoader";
import { Button, Modal } from "../../../ui";
import { formatBytesShort, type PendingClear } from "./moduleHelpers";

interface ClearPluginDataModalProps {
  pending: PendingClear;
  usage?: PluginDataUsageDto;
  clearing: boolean;
  onChangeConfirmation: (value: string) => void;
  onExportFirst: (id: string, name: string) => void;
  onConfirm: () => void;
  onClose: () => void;
}

export function ClearPluginDataModal({
  pending,
  usage,
  clearing,
  onChangeConfirmation,
  onExportFirst,
  onConfirm,
  onClose,
}: ClearPluginDataModalProps) {
  const isVault = pending.id === "vault";
  const canConfirm = !isVault || pending.confirmation.trim() === "WIPE VAULT";

  return (
    <Modal
      title={isVault ? "Wipe Vault Data" : "Clear Plugin Data"}
      size="sm"
      onClose={() => !clearing && onClose()}
    >
      <div className="p-5 space-y-4">
        <div className="space-y-1.5">
          <div
            className="text-[13.5px] font-medium"
            style={{ color: "var(--ink-primary)" }}
          >
            Permanently delete data for {pending.name}?
          </div>
          {usage && (
            <div
              className="font-mono-tech text-[10.5px]"
              style={{ color: "var(--ink-faint)" }}
            >
              {pending.id} · {formatBytesShort(usage.sizeBytes)}
            </div>
          )}
          <p
            className="text-[12px] font-light pt-1 leading-relaxed"
            style={{ color: "var(--ink-secondary)" }}
          >
            {isVault
              ? "This permanently deletes all encrypted Vault secrets, recovery keys, folders, history, and encrypted files. This cannot be undone."
              : "This permanently deletes this plugin's isolated database, state file, and saved KV entries. This cannot be undone."}
          </p>
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              const { id, name } = pending;
              onClose();
              onExportFirst(id, name);
            }}
            className="inline-flex items-center gap-1.5 font-mono-tech text-[10px] underline cursor-pointer"
            style={{ color: "var(--accent)" }}
          >
            <Download className="w-3 h-3 stroke-[1.4]" />
            <span>Export backup before clearing…</span>
          </button>
        </div>

        {isVault && (
          <div className="space-y-1.5">
            <label
              className="block font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
              style={{ color: "var(--ink-muted)" }}
            >
              Type WIPE VAULT to confirm
            </label>
            <input
              type="text"
              value={pending.confirmation}
              onChange={(e) => onChangeConfirmation(e.target.value)}
              placeholder="WIPE VAULT"
              className="w-full h-8 px-2.5 rounded-[2px] border font-mono-tech text-[12px] outline-none"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--ink-primary)",
              }}
            />
          </div>
        )}

        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" disabled={clearing} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={clearing || !canConfirm}
            onClick={onConfirm}
          >
            {clearing ? "Clearing..." : "Delete Data"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
