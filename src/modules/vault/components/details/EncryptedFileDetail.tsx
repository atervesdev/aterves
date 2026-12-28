import { Copy, Download, Edit3, FileLock2, FolderOpen, Save } from "lucide-react";
import { Button } from "../../../../core/ui";
import { formatBytes } from "../../helpers";
import type { VaultFilePreview, VaultItem } from "../../types";

export interface EncryptedFileDetailProps {
  item: VaultItem;
  filePreview: VaultFilePreview | null;
  filePreviewLoading: boolean;
  filePreviewError: string;
  editingFileText: boolean;
  fileTextDraft: string;
  savingFileText: boolean;
  onChangeFileTextDraft: (value: string) => void;
  onStartEditFileText: () => void;
  onCancelEditFileText: () => void;
  onSaveEditedFileText: () => void;
  onExportDecryptedFile: () => void;
  onCopySecret: (value: string, label: string) => void;
}

export function EncryptedFileDetail({
  item,
  filePreview,
  filePreviewLoading,
  filePreviewError,
  editingFileText,
  fileTextDraft,
  savingFileText,
  onChangeFileTextDraft,
  onStartEditFileText,
  onCancelEditFileText,
  onSaveEditedFileText,
  onExportDecryptedFile,
  onCopySecret,
}: EncryptedFileDetailProps) {
  return (
    <div className="space-y-3">
      <div
        className="p-3.5 border rounded-[2px] flex items-center justify-between gap-3"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--rule-strong)",
        }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-9 h-9 rounded-[2px] border flex items-center justify-center shrink-0"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "var(--accent-soft)",
              color: "var(--accent)",
            }}
          >
            <FileLock2 className="w-4 h-4 stroke-[1.4]" />
          </div>
          <div className="min-w-0">
            <div
              className="font-mono-tech text-[12.5px] truncate"
              style={{ color: "var(--ink-primary)" }}
            >
              {item.payload.fileName}
            </div>
            <div
              className="font-mono-tech text-[10px] mt-0.5 flex flex-wrap items-center gap-2"
              style={{ color: "var(--ink-faint)" }}
            >
              <span>{formatBytes(item.payload.originalSizeBytes)}</span>
              {item.payload.fileExt && (
                <span className="uppercase">.{item.payload.fileExt}</span>
              )}
              {item.payload.sha256 && (
                <span title={item.payload.sha256}>
                  SHA256 {item.payload.sha256.slice(0, 12)}…
                </span>
              )}
            </div>
          </div>
        </div>
        <Button variant="primary" size="sm" onClick={onExportDecryptedFile}>
          <Download className="w-3.5 h-3.5 stroke-[1.4]" />
          Export Decrypted…
        </Button>
      </div>

      {filePreviewLoading ? (
        <div
          className="p-6 border rounded-[2px] text-center font-mono-tech text-[11px]"
          style={{
            borderColor: "var(--rule)",
            color: "var(--ink-faint)",
          }}
        >
          DECRYPTING IN MEMORY...
        </div>
      ) : filePreviewError ? (
        <div
          className="p-3 border rounded-[2px] text-[12px]"
          style={{
            borderColor: "rgba(220,38,38,0.4)",
            color: "#dc2626",
          }}
        >
          {filePreviewError}
        </div>
      ) : filePreview?.kind === "text" ? (
        <div
          className="border rounded-[2px] overflow-hidden"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--rule)",
          }}
        >
          <div
            className="px-3 py-2 border-b flex items-center justify-between gap-2"
            style={{ borderColor: "var(--rule)" }}
          >
            <span
              className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
              style={{ color: "var(--ink-faint)" }}
            >
              Decrypted In-Memory Preview (Zero Disk Temp Files)
            </span>
            <div className="flex items-center gap-1.5">
              {editingFileText ? (
                <>
                  <Button variant="ghost" size="sm" onClick={onCancelEditFileText}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={savingFileText}
                    onClick={onSaveEditedFileText}
                  >
                    <Save className="w-3 h-3" />
                    {savingFileText ? "Encrypting..." : "Re-Encrypt"}
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      onCopySecret(
                        filePreview.textContent ?? "",
                        item.payload.fileName
                      )
                    }
                  >
                    <Copy className="w-3 h-3" />
                    Copy
                  </Button>
                  <Button variant="outline" size="sm" onClick={onStartEditFileText}>
                    <Edit3 className="w-3 h-3" />
                    Edit Content
                  </Button>
                </>
              )}
            </div>
          </div>
          {editingFileText ? (
            <textarea
              value={fileTextDraft}
              onChange={(e) => onChangeFileTextDraft(e.target.value)}
              rows={16}
              className="w-full p-3 font-mono-tech text-[11.5px] leading-relaxed outline-none resize-y"
              style={{
                backgroundColor: "var(--bg-base)",
                color: "var(--ink-primary)",
              }}
            />
          ) : (
            <pre
              className="p-3 font-mono-tech text-[11.5px] leading-relaxed overflow-x-auto max-h-[420px] whitespace-pre-wrap break-words"
              style={{
                backgroundColor: "var(--bg-base)",
                color: "var(--ink-primary)",
              }}
            >
              {filePreview.textContent || "(empty file)"}
            </pre>
          )}
        </div>
      ) : filePreview?.kind === "image" && filePreview.imageDataUrl ? (
        <div
          className="p-3 border rounded-[2px] flex flex-col items-center gap-2"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--rule)",
          }}
        >
          <img
            src={filePreview.imageDataUrl}
            alt={item.payload.fileName}
            className="max-h-[420px] max-w-full object-contain rounded-[2px]"
          />
          <span
            className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
            style={{ color: "var(--ink-faint)" }}
          >
            Decrypted in memory only
          </span>
        </div>
      ) : (
        <div
          className="p-5 border rounded-[2px] text-center space-y-2"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--rule)",
          }}
        >
          <FolderOpen
            className="w-5 h-5 stroke-[1.3] mx-auto"
            style={{ color: "var(--ink-faint)" }}
          />
          <p className="text-[12px]" style={{ color: "var(--ink-secondary)" }}>
            Binary encrypted file stored safely in{" "}
            <code className="font-mono-tech text-[11px]">
              .aterves/vault_files/
            </code>
            .
          </p>
          <p className="text-[11px]" style={{ color: "var(--ink-muted)" }}>
            Use &ldquo;Export Decrypted…&rdquo; above whenever you need a
            decrypted copy.
          </p>
        </div>
      )}
    </div>
  );
}
