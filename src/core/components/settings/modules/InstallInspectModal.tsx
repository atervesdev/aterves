import { ShieldAlert, ShieldCheck } from "lucide-react";
import { Button, Modal } from "../../../ui";
import {
  describePermission,
  formatBytesShort,
  type PendingInstall,
} from "./moduleHelpers";

interface InstallInspectModalProps {
  pending: PendingInstall;
  installing: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function InstallInspectModal({
  pending,
  installing,
  onConfirm,
  onClose,
}: InstallInspectModalProps) {
  const isCatalogUpdate =
    pending.kind === "catalog" && pending.item.status === "update_available";

  return (
    <Modal
      title={isCatalogUpdate ? "Update Plugin" : "Install Plugin"}
      size="sm"
      onClose={() => !installing && onClose()}
    >
      <div className="p-5 space-y-4">
        <div className="space-y-1">
          <div className="flex items-start justify-between gap-2">
            <span
              className="text-[14px] font-medium leading-snug"
              style={{ color: "var(--ink-primary)" }}
            >
              {pending.manifest.name}
            </span>
            <span
              className="font-mono-tech text-[10px] px-1.5 py-[1px] border rounded-[2px] shrink-0"
              style={{
                borderColor: "var(--rule)",
                color: "var(--ink-muted)",
              }}
            >
              {isCatalogUpdate
                ? `v${pending.item.installedVersion} → v${pending.manifest.version}`
                : `v${pending.manifest.version}`}
            </span>
          </div>
          <div
            className="font-mono-tech text-[10.5px]"
            style={{ color: "var(--ink-faint)" }}
          >
            {pending.manifest.id}
            {pending.manifest.author ? ` · by ${pending.manifest.author}` : ""}
            {pending.kind === "catalog"
              ? ` · ${formatBytesShort(pending.item.size)}`
              : ""}
          </div>
          {pending.manifest.description && (
            <p
              className="text-[12px] font-light pt-1 leading-relaxed"
              style={{ color: "var(--ink-secondary)" }}
            >
              {pending.manifest.description}
            </p>
          )}
        </div>

        <div
          className="p-3 border rounded-[2px] space-y-2.5"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-elevated)",
          }}
        >
          <div className="flex items-center gap-1.5">
            {pending.kind === "catalog" ? (
              <ShieldCheck
                className="w-3.5 h-3.5"
                style={{ color: "var(--accent)" }}
              />
            ) : (
              <ShieldAlert
                className="w-3.5 h-3.5"
                style={{ color: "var(--accent)" }}
              />
            )}
            <span
              className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
              style={{ color: "var(--ink-muted)" }}
            >
              Requested Permissions
            </span>
          </div>
          {pending.manifest.permissions.length === 0 ? (
            <p
              className="text-[11.5px] font-light"
              style={{ color: "var(--ink-faint)" }}
            >
              No special filesystem, process, or network permissions requested.
            </p>
          ) : (
            <ul className="space-y-2">
              {pending.manifest.permissions.map((perm) => (
                <li key={perm} className="space-y-0.5">
                  <div
                    className="text-[11.5px] font-light leading-snug"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    {describePermission(perm)}
                  </div>
                  <div
                    className="font-mono-tech text-[9.5px]"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {perm}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p
            className="pt-2 border-t text-[10.5px] leading-relaxed"
            style={{
              borderColor: "var(--rule)",
              color: "var(--ink-muted)",
            }}
          >
            {pending.kind === "catalog"
              ? "Official plugin signed with Ed25519 and verified against the Aterves registry key. Hot-installs with zero restart."
              : "External plugins run as trusted local code inside Aterves. Only install plugins from authors you trust."}
          </p>
        </div>

        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" disabled={installing} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={installing} onClick={onConfirm}>
            {installing
              ? "Installing..."
              : isCatalogUpdate
              ? "Update Plugin"
              : "Install Plugin"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
