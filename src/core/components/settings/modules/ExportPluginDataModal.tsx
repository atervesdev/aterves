import { Lock } from "lucide-react";
import { Button, Modal } from "../../../ui";
import type {
  GenericExportFormat,
  PendingExport,
  VaultExportFormat,
} from "./moduleHelpers";

interface ExportPluginDataModalProps {
  pending: PendingExport;
  exporting: boolean;
  onChange: (next: PendingExport) => void;
  onConfirm: () => void;
  onClose: () => void;
}

const VAULT_EXPORT_OPTIONS: {
  id: VaultExportFormat;
  label: string;
  desc: string;
}[] = [
  {
    id: "bitwarden_json",
    label: "Bitwarden JSON (.json)",
    desc: "Standard format importable by Bitwarden, 1Password, KeePassXC, Proton Pass",
  },
  {
    id: "bitwarden_csv",
    label: "Bitwarden CSV (.csv)",
    desc: "Universal password manager & spreadsheet CSV",
  },
  {
    id: "json",
    label: "Aterves Vault JSON (.json)",
    desc: "Full lossless decrypted backup with all Vault item fields & tags",
  },
];

const GENERIC_EXPORT_OPTIONS: {
  id: GenericExportFormat;
  label: string;
  desc: string;
}[] = [
  {
    id: "json",
    label: "JSON (.json)",
    desc: "Complete structured backup of all tables, state, and KV entries",
  },
  {
    id: "csv",
    label: "CSV (.csv)",
    desc: "Spreadsheet-compatible table export (Excel / Google Sheets)",
  },
];

export function ExportPluginDataModal({
  pending,
  exporting,
  onChange,
  onConfirm,
  onClose,
}: ExportPluginDataModalProps) {
  return (
    <Modal
      title={`Export ${pending.name} Data`}
      size="sm"
      onClose={() => !exporting && onClose()}
    >
      <div className="p-5 space-y-4">
        <div className="space-y-1">
          <div
            className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
            style={{ color: "var(--ink-faint)" }}
          >
            EXPORT FORMAT
          </div>

          {pending.isVault ? (
            <div className="space-y-2 pt-1">
              {VAULT_EXPORT_OPTIONS.map((opt) => (
                <label
                  key={opt.id}
                  className="flex items-start gap-2.5 p-2.5 rounded-[2px] border cursor-pointer"
                  style={{
                    borderColor:
                      pending.vaultFormat === opt.id
                        ? "var(--accent)"
                        : "var(--rule)",
                    backgroundColor: "var(--bg-elevated)",
                  }}
                >
                  <input
                    type="radio"
                    name="vaultExportFmt"
                    checked={pending.vaultFormat === opt.id}
                    onChange={() => onChange({ ...pending, vaultFormat: opt.id })}
                    className="mt-0.5 accent-[var(--accent)]"
                  />
                  <div>
                    <div
                      className="text-[12px] font-medium"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {opt.label}
                    </div>
                    <div
                      className="text-[11px] font-light"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {opt.desc}
                    </div>
                  </div>
                </label>
              ))}

              <div className="pt-2 space-y-1.5">
                <label
                  className="flex items-center gap-1.5 font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <Lock className="w-3 h-3 stroke-[1.4]" />
                  <span>Vault Master Password (Required)</span>
                </label>
                <input
                  type="password"
                  autoFocus
                  value={pending.masterPassword}
                  onChange={(e) =>
                    onChange({ ...pending, masterPassword: e.target.value })
                  }
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      pending.masterPassword &&
                      !exporting
                    ) {
                      onConfirm();
                    }
                  }}
                  placeholder="Enter Master Password to decrypt"
                  className="w-full h-8 px-2.5 rounded-[2px] border text-[12px] outline-none"
                  style={{
                    borderColor: "var(--rule-strong)",
                    backgroundColor: "var(--bg-elevated)",
                    color: "var(--ink-primary)",
                  }}
                />
                <p
                  className="text-[10.5px] font-light"
                  style={{ color: "var(--ink-faint)" }}
                >
                  The exported file is unencrypted — store it safely and delete
                  it once imported.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-2 pt-1">
              {GENERIC_EXPORT_OPTIONS.map((opt) => (
                <label
                  key={opt.id}
                  className="flex items-start gap-2.5 p-2.5 rounded-[2px] border cursor-pointer"
                  style={{
                    borderColor:
                      pending.genericFormat === opt.id
                        ? "var(--accent)"
                        : "var(--rule)",
                    backgroundColor: "var(--bg-elevated)",
                  }}
                >
                  <input
                    type="radio"
                    name="genericExportFmt"
                    checked={pending.genericFormat === opt.id}
                    onChange={() =>
                      onChange({ ...pending, genericFormat: opt.id })
                    }
                    className="mt-0.5 accent-[var(--accent)]"
                  />
                  <div>
                    <div
                      className="text-[12px] font-medium"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {opt.label}
                    </div>
                    <div
                      className="text-[11px] font-light"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {opt.desc}
                    </div>
                  </div>
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" disabled={exporting} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={
              exporting || (pending.isVault && !pending.masterPassword)
            }
            onClick={onConfirm}
          >
            {exporting ? "Exporting..." : "Choose File & Export"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
