import { AlertTriangle, Shield } from "lucide-react";
import { Dropdown } from "../../../core/ui";
import type {
  VaultFolder,
  VaultImportFormat,
  VaultImportPreview,
} from "../types";

const IMPORT_FORMAT_LABELS: Record<Exclude<VaultImportFormat, "auto">, string> = {
  bitwarden_json: "Bitwarden JSON",
  bitwarden_csv: "Bitwarden CSV",
  browser_csv: "Google Password Manager / Browser CSV",
  aterves_json: "Aterves Vault JSON",
};

export interface ImportPreviewSectionProps {
  preview: VaultImportPreview;
  folders: VaultFolder[];
  targetFolderId: string;
  onTargetFolderChange: (folderId: string) => void;
}

export function ImportPreviewSection({
  preview,
  folders,
  targetFolderId,
  onTargetFolderChange,
}: ImportPreviewSectionProps) {
  return (
    <div className="space-y-4">
      <div
        className="px-3.5 py-3 border rounded-[2px] flex flex-wrap items-center justify-between gap-2.5"
        style={{
          backgroundColor: "var(--bg-base)",
          borderColor: "var(--rule)",
        }}
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className="font-mono-tech text-[10px] uppercase tracking-[0.1em] px-2 py-0.5 rounded-[2px] border"
            style={{
              borderColor: "var(--accent)",
              color: "var(--accent)",
              backgroundColor: "var(--accent-soft)",
            }}
          >
            {IMPORT_FORMAT_LABELS[preview.detectedFormat]}
          </span>
          <span
            className="text-[12.5px] font-medium"
            style={{ color: "var(--ink-primary)" }}
          >
            {preview.totalRecords} item{preview.totalRecords === 1 ? "" : "s"}
          </span>
          <span
            className="font-mono-tech text-[11px]"
            style={{ color: "var(--ink-muted)" }}
          >
            {preview.loginCount} login{preview.loginCount === 1 ? "" : "s"}
            {preview.noteCount > 0
              ? ` · ${preview.noteCount} note${preview.noteCount === 1 ? "" : "s"}`
              : ""}
            {preview.otherCount > 0 ? ` · ${preview.otherCount} other` : ""}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono-tech text-[11px]">
          {preview.newFolders.length > 0 && (
            <span style={{ color: "var(--accent)" }}>
              +{preview.newFolders.length} folder
              {preview.newFolders.length === 1 ? "" : "s"}
            </span>
          )}
          {preview.duplicateCount > 0 && (
            <span style={{ color: "#d97706" }}>
              {preview.duplicateCount} duplicate
              {preview.duplicateCount === 1 ? "" : "s"}
            </span>
          )}
          {preview.skippedCount > 0 && (
            <span style={{ color: "var(--ink-faint)" }}>
              {preview.skippedCount} skipped
            </span>
          )}
        </div>
      </div>

      {preview.warnings.length > 0 && (
        <div
          className="p-3 border rounded-[2px] space-y-1.5 text-[11.5px] leading-relaxed"
          style={{
            borderColor: "rgba(217,119,6,0.45)",
            backgroundColor: "rgba(217,119,6,0.06)",
            color: "var(--ink-primary)",
          }}
        >
          {preview.warnings.map((w, idx) => (
            <div key={idx} className="flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#d97706]" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-1.5">
        <label
          className="block font-mono-tech text-[10px] uppercase tracking-[0.14em]"
          style={{ color: "var(--ink-muted)" }}
        >
          Destination Folder
        </label>
        <Dropdown
          variant="field"
          size="lg"
          value={targetFolderId}
          onChange={onTargetFolderChange}
          options={[
            { value: "", label: "Preserve imported folders" },
            { value: "__unfiled__", label: "Unfiled (no folder)" },
            ...folders.map((f) => ({ value: f.id, label: f.name })),
          ]}
        />
      </div>

      <div
        className="border rounded-[2px] overflow-hidden"
        style={{ borderColor: "var(--rule)" }}
      >
        <div
          className="px-3.5 py-2 border-b flex items-center justify-between font-mono-tech text-[10px] uppercase tracking-[0.12em]"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--rule)",
            color: "var(--ink-faint)",
          }}
        >
          <span>Preview (secrets masked)</span>
          <span>
            {preview.sampleItems.length < preview.totalRecords
              ? `First ${preview.sampleItems.length} of ${preview.totalRecords}`
              : `${preview.sampleItems.length} record${preview.sampleItems.length === 1 ? "" : "s"}`}
          </span>
        </div>
        <div
          className="max-h-[240px] overflow-y-auto divide-y"
          style={{ borderColor: "var(--rule)" }}
        >
          {preview.sampleItems.length === 0 ? (
            <div
              className="p-5 text-center text-[12px]"
              style={{ color: "var(--ink-faint)" }}
            >
              No importable items found in this file.
            </div>
          ) : (
            preview.sampleItems.map((item, idx) => (
              <div
                key={`${item.title}-${idx}`}
                className="px-3.5 py-2.5 flex items-start justify-between gap-3 text-[12px]"
                style={{
                  borderColor: "var(--rule)",
                  backgroundColor: "var(--bg-base)",
                }}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="font-medium break-words"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {item.title || "Untitled"}
                    </span>
                    <span
                      className="font-mono-tech text-[9.5px] uppercase px-1.5 py-0.5 rounded-[2px] shrink-0"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        color: "var(--ink-faint)",
                      }}
                    >
                      {item.itemType.replace("_", " ")}
                    </span>
                    {item.folderName && !targetFolderId && (
                      <span
                        className="font-mono-tech text-[10px] break-words"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        / {item.folderName}
                      </span>
                    )}
                  </div>
                  <div
                    className="font-mono-tech text-[10.5px] break-all leading-relaxed"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {[item.username, item.primaryUrl]
                      .filter(Boolean)
                      .join("  ·  ") || "—"}
                  </div>
                </div>
                {item.isDuplicate && (
                  <span
                    className="font-mono-tech text-[9.5px] uppercase px-1.5 py-0.5 rounded-[2px] border shrink-0 mt-0.5"
                    style={{
                      borderColor: "rgba(217,119,6,0.5)",
                      color: "#d97706",
                    }}
                  >
                    Duplicate
                  </span>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      <div
        className="px-3.5 py-2.5 border rounded-[2px] flex items-start gap-2.5 text-[11.5px] leading-relaxed"
        style={{
          backgroundColor: "var(--accent-soft)",
          borderColor: "var(--accent)",
          color: "var(--ink-primary)",
        }}
      >
        <Shield
          className="w-3.5 h-3.5 shrink-0 mt-0.5"
          style={{ color: "var(--accent)" }}
        />
        <span>
          Entries are parsed and encrypted directly in Rust with
          XChaCha20-Poly1305. Delete the unencrypted export file from disk once
          finished.
        </span>
      </div>
    </div>
  );
}
