import { Copy, Edit3, Folder, History, Pin, Trash2, X } from "lucide-react";
import type { WorkspaceEntry } from "../../../core/types";
import { Button } from "../../../core/ui";
import type { VaultHistoryEntry } from "../api";
import { itemTypeMeta } from "../helpers";
import type {
  TotpCode,
  VaultFilePreview,
  VaultFolder,
  VaultItem,
} from "../types";
import { EncryptedFileDetail } from "./details/EncryptedFileDetail";
import { EnvDetail } from "./details/EnvDetail";
import { LicenseDetail } from "./details/LicenseDetail";
import { LoginDetail } from "./details/LoginDetail";
import { RecoveryKeyDetail } from "./details/RecoveryKeyDetail";

export interface VaultItemDetailProps {
  item: VaultItem;
  folderMap: Map<string, VaultFolder>;
  workspaces: WorkspaceEntry[];
  confirmDeleteId: string | null;
  revealSecret: boolean;
  revealedEnvIdx: Record<number, boolean>;
  togglingRecoveryIdx: number | null;
  totp: TotpCode | null;
  totpError: string;
  filePreview: VaultFilePreview | null;
  filePreviewLoading: boolean;
  filePreviewError: string;
  editingFileText: boolean;
  fileTextDraft: string;
  savingFileText: boolean;
  itemHistory: VaultHistoryEntry[] | null;
  onFilterByFolder: (folderId: string) => void;
  onOpenHistory: () => void;
  onCloseHistory: () => void;
  onRestoreHistory: (revId: string) => void;
  onTogglePin: () => void;
  onStartEdit: () => void;
  onAskDelete: () => void;
  onConfirmDelete: () => void;
  onToggleRevealSecret: () => void;
  onToggleEnvReveal: (index: number) => void;
  onToggleRecoveryCodeUsed: (index: number) => void;
  onChangeFileTextDraft: (value: string) => void;
  onStartEditFileText: () => void;
  onCancelEditFileText: () => void;
  onSaveEditedFileText: () => void;
  onExportDecryptedFile: () => void;
  onCopySecret: (value: string, label: string) => void;
}

export function VaultItemDetail({
  item,
  folderMap,
  workspaces,
  confirmDeleteId,
  revealSecret,
  revealedEnvIdx,
  togglingRecoveryIdx,
  totp,
  totpError,
  filePreview,
  filePreviewLoading,
  filePreviewError,
  editingFileText,
  fileTextDraft,
  savingFileText,
  itemHistory,
  onFilterByFolder,
  onOpenHistory,
  onCloseHistory,
  onRestoreHistory,
  onTogglePin,
  onStartEdit,
  onAskDelete,
  onConfirmDelete,
  onToggleRevealSecret,
  onToggleEnvReveal,
  onToggleRecoveryCodeUsed,
  onChangeFileTextDraft,
  onStartEditFileText,
  onCancelEditFileText,
  onSaveEditedFileText,
  onExportDecryptedFile,
  onCopySecret,
}: VaultItemDetailProps) {
  return (
    <div className="max-w-[720px] mx-auto space-y-5">
      {/* Item Header */}
      <div
        className="pb-3.5 border-b flex items-start justify-between gap-3"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
              style={{ color: "var(--accent)" }}
            >
              {itemTypeMeta(item.itemType).label}
            </span>
            {item.payload.folderId && folderMap.has(item.payload.folderId) && (
              <button
                type="button"
                onClick={() => onFilterByFolder(item.payload.folderId)}
                className="font-mono-tech text-[9.5px] px-1.5 py-0.5 rounded-[2px] border inline-flex items-center gap-1 hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: "var(--rule)",
                  color: "var(--ink-secondary)",
                }}
                title="Filter by this folder"
              >
                <Folder
                  className="w-2.5 h-2.5"
                  style={{ color: "var(--accent)" }}
                />
                <span>{folderMap.get(item.payload.folderId)?.name}</span>
              </button>
            )}
            {item.workspaceId && (
              <span
                className="font-mono-tech text-[9.5px] px-1.5 py-0.5 rounded-[2px] border"
                style={{
                  borderColor: "var(--rule)",
                  color: "var(--ink-muted)",
                }}
              >
                {workspaces.find((w) => w.id === item.workspaceId)?.name ??
                  "Workspace"}
              </span>
            )}
          </div>
          <h2
            className="aterves-title text-[18px] mt-0.5 break-words"
            style={{ color: "var(--ink-primary)" }}
          >
            {item.payload.title}
          </h2>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {item.itemType !== "file" && (
            <Button variant="outline" size="sm" onClick={onOpenHistory}>
              <History className="w-3.5 h-3.5" />
              History
            </Button>
          )}
          <button
            type="button"
            onClick={onTogglePin}
            className="w-8 h-8 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              borderColor: item.pinned ? "var(--accent)" : "var(--rule)",
              color: item.pinned ? "var(--accent)" : "var(--ink-muted)",
            }}
            title={item.pinned ? "Unpin" : "Pin"}
          >
            <Pin className="w-3.5 h-3.5 stroke-[1.4]" />
          </button>
          <Button variant="outline" size="sm" onClick={onStartEdit}>
            <Edit3 className="w-3.5 h-3.5 stroke-[1.4]" />
            Edit
          </Button>
          {confirmDeleteId === item.id ? (
            <Button variant="danger" size="sm" onClick={onConfirmDelete}>
              Confirm Delete
            </Button>
          ) : (
            <button
              type="button"
              onClick={onAskDelete}
              className="w-8 h-8 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: "var(--rule)",
                color: "var(--ink-muted)",
              }}
              title="Delete permanently"
            >
              <Trash2 className="w-3.5 h-3.5 stroke-[1.4]" />
            </button>
          )}
        </div>

        {itemHistory && (
          <div
            className="absolute z-30 right-5 top-20 w-[min(440px,90%)] max-h-[70%] overflow-auto border rounded p-3 space-y-2 shadow-xl"
            style={{
              background: "var(--bg-surface)",
              borderColor: "var(--rule-strong)",
            }}
          >
            <div className="flex justify-between text-xs font-medium">
              Encrypted Vault history
              <button type="button" onClick={onCloseHistory}>
                <X className="w-3 h-3" />
              </button>
            </div>
            {itemHistory.map((rev) => (
              <div
                key={rev.id}
                className="border rounded p-2"
                style={{ borderColor: "var(--rule)" }}
              >
                <div className="flex justify-between">
                  <span className="text-[10px]">
                    {new Date(rev.item.updatedAt * 1000).toLocaleString()}
                  </span>
                  <button
                    type="button"
                    className="text-[10px] underline"
                    onClick={() => onRestoreHistory(rev.id)}
                  >
                    Restore
                  </button>
                </div>
                <div className="text-xs font-medium">
                  {rev.item.payload.title}
                </div>
                <div className="text-[10px] text-[var(--ink-muted)] line-clamp-2">
                  {rev.item.payload.notes}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {item.itemType === "login" && (
        <LoginDetail
          item={item}
          revealSecret={revealSecret}
          onToggleRevealSecret={onToggleRevealSecret}
          totp={totp}
          totpError={totpError}
          togglingRecoveryIdx={togglingRecoveryIdx}
          onToggleRecoveryCodeUsed={onToggleRecoveryCodeUsed}
          onCopySecret={onCopySecret}
        />
      )}

      {item.itemType === "api_key" && (
        <EnvDetail
          item={item}
          revealSecret={revealSecret}
          onToggleRevealSecret={onToggleRevealSecret}
          revealedEnvIdx={revealedEnvIdx}
          onToggleEnvReveal={onToggleEnvReveal}
          onCopySecret={onCopySecret}
        />
      )}

      {item.itemType === "recovery_key" && (
        <RecoveryKeyDetail
          item={item}
          togglingRecoveryIdx={togglingRecoveryIdx}
          onToggleRecoveryCodeUsed={onToggleRecoveryCodeUsed}
          onCopySecret={onCopySecret}
        />
      )}

      {item.itemType === "license" && (
        <LicenseDetail
          item={item}
          revealSecret={revealSecret}
          onToggleRevealSecret={onToggleRevealSecret}
          onCopySecret={onCopySecret}
        />
      )}

      {item.itemType === "file" && (
        <EncryptedFileDetail
          item={item}
          filePreview={filePreview}
          filePreviewLoading={filePreviewLoading}
          filePreviewError={filePreviewError}
          editingFileText={editingFileText}
          fileTextDraft={fileTextDraft}
          savingFileText={savingFileText}
          onChangeFileTextDraft={onChangeFileTextDraft}
          onStartEditFileText={onStartEditFileText}
          onCancelEditFileText={onCancelEditFileText}
          onSaveEditedFileText={onSaveEditedFileText}
          onExportDecryptedFile={onExportDecryptedFile}
          onCopySecret={onCopySecret}
        />
      )}

      {/* NOTES SECTION */}
      {item.payload.notes && (
        <div
          className="border rounded-[2px] overflow-hidden"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--rule)",
          }}
        >
          <div
            className="px-3 py-2 border-b flex items-center justify-between"
            style={{ borderColor: "var(--rule)" }}
          >
            <span
              className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
              style={{ color: "var(--ink-faint)" }}
            >
              {item.itemType === "note" ? "Encrypted Note" : "Notes"}
            </span>
            <button
              type="button"
              onClick={() => onCopySecret(item.payload.notes, "Note")}
              className="font-mono-tech text-[10px] flex items-center gap-1 hover:underline cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
            >
              <Copy className="w-3 h-3" />
              Copy
            </button>
          </div>
          <pre
            className="p-3 font-mono-tech text-[12px] leading-relaxed whitespace-pre-wrap break-words"
            style={{ color: "var(--ink-primary)" }}
          >
            {item.payload.notes}
          </pre>
        </div>
      )}

      {/* TAGS & TIMESTAMPS */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap gap-1.5">
          {item.payload.tags.map((tag) => (
            <span
              key={tag}
              className="font-mono-tech text-[10px] px-2 py-0.5 rounded-[2px] border"
              style={{
                borderColor: "var(--rule)",
                color: "var(--ink-secondary)",
              }}
            >
              #{tag}
            </span>
          ))}
        </div>
        <span
          className="font-mono-tech text-[10px]"
          style={{ color: "var(--ink-faint)" }}
        >
          Updated {new Date(item.updatedAt * 1000).toLocaleString()}
        </span>
      </div>
    </div>
  );
}
