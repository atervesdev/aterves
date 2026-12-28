import { useEffect, useState } from "react";
import { AlertTriangle, Upload } from "lucide-react";
import { Button, Dropdown, Modal } from "../../../core/ui";
import {
  vaultImportPasswords,
  vaultPickPasswordImportFile,
  vaultPreviewImport,
} from "../api";
import type {
  VaultFolder,
  VaultImportDuplicateStrategy,
  VaultImportFormat,
  VaultImportPreview,
  VaultImportResult,
} from "../types";
import { ImportPreviewSection } from "./ImportPreviewSection";

export interface VaultImportPasswordsModalProps {
  open: boolean;
  folders: VaultFolder[];
  workspaceId: string;
  onClose: () => void;
  onImported: (result: VaultImportResult) => void;
  onToast: (msg: string) => void;
}

export function VaultImportPasswordsModal({
  open,
  folders,
  workspaceId,
  onClose,
  onImported,
  onToast,
}: VaultImportPasswordsModalProps) {
  const [sourcePath, setSourcePath] = useState("");
  const [formatHint, setFormatHint] = useState<VaultImportFormat>("auto");
  const [duplicateStrategy, setDuplicateStrategy] =
    useState<VaultImportDuplicateStrategy>("skip");
  const [targetFolderId, setTargetFolderId] = useState<string>("");
  const [preview, setPreview] = useState<VaultImportPreview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setSourcePath("");
      setFormatHint("auto");
      setDuplicateStrategy("skip");
      setTargetFolderId("");
      setPreview(null);
      setPreviewing(false);
      setImporting(false);
      setError("");
    }
  }, [open]);

  const runPreview = async (path: string, fmt: VaultImportFormat) => {
    if (!path) return;
    setPreviewing(true);
    setError("");
    setPreview(null);
    try {
      const next = await vaultPreviewImport(path, fmt);
      setPreview(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPreviewing(false);
    }
  };

  const handlePickFile = async () => {
    try {
      const picked = await vaultPickPasswordImportFile();
      if (!picked) return;
      setSourcePath(picked);
      await runPreview(picked, formatHint);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleFormatChange = (nextFmt: VaultImportFormat) => {
    setFormatHint(nextFmt);
    if (sourcePath) {
      void runPreview(sourcePath, nextFmt);
    }
  };

  const handleImport = async () => {
    if (!sourcePath || !preview) return;
    setImporting(true);
    setError("");
    try {
      const result = await vaultImportPasswords({
        sourcePath,
        formatHint,
        duplicateStrategy,
        targetFolderId: targetFolderId || undefined,
        workspaceId,
      });
      onImported(result);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      onToast(msg);
    } finally {
      setImporting(false);
    }
  };

  if (!open) return null;

  const fileName = sourcePath ? sourcePath.split(/[\\/]/).pop() || sourcePath : "";
  const canImport = Boolean(
    preview && preview.totalRecords > 0 && !previewing && !importing
  );

  return (
    <Modal
      onClose={() => !importing && onClose()}
      title="Import Passwords"
      subtitle="Google · Bitwarden · Aterves"
      size="2xl"
    >
      <div className="p-6 space-y-5">
        <div className="space-y-1.5">
          <label
            className="block font-mono-tech text-[10px] uppercase tracking-[0.14em]"
            style={{ color: "var(--ink-muted)" }}
          >
            Export File (.csv / .json)
          </label>
          <div className="flex items-center gap-2.5">
            <div
              className="flex-1 min-w-0 h-9 px-3 rounded-[2px] border flex items-center text-[12px]"
              style={{
                backgroundColor: "var(--bg-base)",
                borderColor: "var(--rule-strong)",
                color: fileName ? "var(--ink-primary)" : "var(--ink-faint)",
              }}
              title={sourcePath || "No file selected"}
            >
              <span className="truncate">
                {fileName ||
                  "Choose a Google Password Manager, Bitwarden, or Aterves export…"}
              </span>
            </div>
            <Button
              variant="outline"
              size="md"
              className="shrink-0 h-9 px-3.5"
              disabled={previewing || importing}
              onClick={() => void handlePickFile()}
            >
              <Upload className="w-3.5 h-3.5 stroke-[1.4]" />
              Browse…
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1.5">
            <label
              className="block font-mono-tech text-[10px] uppercase tracking-[0.14em]"
              style={{ color: "var(--ink-muted)" }}
            >
              Format
            </label>
            <Dropdown
              variant="field"
              size="lg"
              value={formatHint}
              onChange={(val) => handleFormatChange(val as VaultImportFormat)}
              options={[
                { value: "auto", label: "Auto-detect" },
                { value: "browser_csv", label: "Google Password Manager CSV" },
                { value: "bitwarden_json", label: "Bitwarden JSON" },
                { value: "bitwarden_csv", label: "Bitwarden CSV" },
                { value: "aterves_json", label: "Aterves Vault JSON" },
              ]}
            />
          </div>

          <div className="space-y-1.5">
            <label
              className="block font-mono-tech text-[10px] uppercase tracking-[0.14em]"
              style={{ color: "var(--ink-muted)" }}
            >
              Duplicate Handling
            </label>
            <Dropdown
              variant="field"
              size="lg"
              value={duplicateStrategy}
              onChange={(val) =>
                setDuplicateStrategy(val as VaultImportDuplicateStrategy)
              }
              options={[
                { value: "skip", label: "Skip duplicates", hint: "Recommended" },
                { value: "keep_both", label: "Keep both entries" },
                {
                  value: "overwrite",
                  label: "Overwrite existing",
                  hint: "Saves history",
                },
              ]}
            />
          </div>
        </div>

        {previewing && (
          <div
            className="p-3.5 border rounded-[2px] font-mono-tech text-[11px]"
            style={{
              backgroundColor: "var(--bg-base)",
              borderColor: "var(--rule)",
              color: "var(--ink-muted)",
            }}
          >
            Scanning and verifying export file…
          </div>
        )}

        {error && (
          <div
            className="p-3.5 border rounded-[2px] flex items-start gap-2.5 text-[12px] leading-relaxed"
            style={{
              borderColor: "rgba(220,38,38,0.45)",
              backgroundColor: "rgba(220,38,38,0.06)",
              color: "var(--ink-primary)",
            }}
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#dc2626]" />
            <span>{error}</span>
          </div>
        )}

        {preview && !previewing && (
          <ImportPreviewSection
            preview={preview}
            folders={folders}
            targetFolderId={targetFolderId}
            onTargetFolderChange={setTargetFolderId}
          />
        )}

        <div
          className="pt-4 border-t flex items-center justify-end gap-2.5"
          style={{ borderColor: "var(--rule)" }}
        >
          <Button
            variant="ghost"
            size="md"
            disabled={importing}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            size="md"
            disabled={!canImport}
            onClick={() => void handleImport()}
          >
            <Upload className="w-3.5 h-3.5 stroke-[1.5]" />
            {importing
              ? "Encrypting & Importing…"
              : preview
              ? `Import ${preview.totalRecords} Item${preview.totalRecords === 1 ? "" : "s"}`
              : "Import Passwords"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
