import type { PluginDataUsageDto } from "../../../pluginLoader";
import { Button, Modal } from "../../../ui";
import { formatBytesShort, type PendingUninstall } from "./moduleHelpers";

interface UninstallPluginModalProps {
  pending: PendingUninstall;
  usage?: PluginDataUsageDto;
  uninstalling: boolean;
  onChangePurgeData: (purgeData: boolean) => void;
  onExportFirst: (id: string, name: string) => void;
  onConfirm: () => void;
  onClose: () => void;
}

export function UninstallPluginModal({
  pending,
  usage,
  uninstalling,
  onChangePurgeData,
  onExportFirst,
  onConfirm,
  onClose,
}: UninstallPluginModalProps) {
  return (
    <Modal
      title="Uninstall Plugin"
      size="sm"
      onClose={() => !uninstalling && onClose()}
    >
      <div className="p-5 space-y-4">
        <div className="space-y-1">
          <div
            className="text-[13.5px] font-medium"
            style={{ color: "var(--ink-primary)" }}
          >
            Uninstall {pending.name}?
          </div>
          <div
            className="font-mono-tech text-[10.5px]"
            style={{ color: "var(--ink-faint)" }}
          >
            {pending.id}
          </div>
          <p
            className="text-[12px] font-light pt-1 leading-relaxed"
            style={{ color: "var(--ink-secondary)" }}
          >
            This removes the plugin code from{" "}
            <code className="font-mono-tech text-[11px]">
              .aterves/plugins/
            </code>
            . Your saved plugin data is kept by default so reinstalling or
            troubleshooting won&apos;t lose it.
          </p>
        </div>

        {usage && (
          <div
            className="p-3 border rounded-[2px] space-y-2.5"
            style={{
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-elevated)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="font-mono-tech text-[10px] uppercase tracking-[0.12em]"
                style={{ color: "var(--ink-muted)" }}
              >
                Stored data: {formatBytesShort(usage.sizeBytes)}
              </span>
              <button
                type="button"
                onClick={() => {
                  const { id, name } = pending;
                  onClose();
                  onExportFirst(id, name);
                }}
                className="font-mono-tech text-[9.5px] underline cursor-pointer"
                style={{ color: "var(--accent)" }}
              >
                Export data first…
              </button>
            </div>
            <label className="flex items-start gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={pending.purgeData}
                onChange={(e) => onChangePurgeData(e.target.checked)}
                className="mt-0.5 accent-[var(--accent)]"
              />
              <span
                className="text-[11.5px] font-light"
                style={{ color: "var(--ink-secondary)" }}
              >
                Also permanently delete saved plugin data (SQLite DB, files, and
                KV storage)
              </span>
            </label>
          </div>
        )}

        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" disabled={uninstalling} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={uninstalling} onClick={onConfirm}>
            {uninstalling
              ? "Uninstalling..."
              : pending.purgeData
              ? "Uninstall & Delete Data"
              : "Uninstall"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
