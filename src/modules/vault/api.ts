import { open, save } from "@tauri-apps/plugin-dialog";
import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import type {
  PasswordGenOptions,
  TotpCode,
  VaultFilePreview,
  VaultFolder,
  VaultImportDuplicateStrategy,
  VaultImportFormat,
  VaultImportPreview,
  VaultImportResult,
  VaultItem,
  VaultItemPayload,
  VaultItemType,
  VaultRecoveryKit,
  VaultStatus,
} from "./types";

const DEFAULT_LOCKED_STATUS: VaultStatus = {
  initialized: false,
  unlocked: false,
  vaultId: "",
  itemCount: 0,
  recoveryKeysRemaining: 0,
  autoLockMinutes: 15,
  clipboardClearSeconds: 25,
  lockoutRemainingSeconds: 0,
};

export async function vaultGetStatus(): Promise<VaultStatus> {
  if (!isTauriRuntime()) return DEFAULT_LOCKED_STATUS;
  return tauriInvoke<VaultStatus>("vault_get_status");
}

export async function vaultSetup(masterPassword: string): Promise<VaultRecoveryKit> {
  if (!isTauriRuntime()) {
    throw new Error("Vault requires the Atelier desktop runtime.");
  }
  return tauriInvoke<VaultRecoveryKit>("vault_setup", { masterPassword });
}

export async function vaultUnlock(masterPassword: string): Promise<VaultStatus> {
  if (!isTauriRuntime()) {
    throw new Error("Vault requires the Atelier desktop runtime.");
  }
  return tauriInvoke<VaultStatus>("vault_unlock", { masterPassword });
}

export async function vaultLock(): Promise<VaultStatus> {
  if (!isTauriRuntime()) return DEFAULT_LOCKED_STATUS;
  return tauriInvoke<VaultStatus>("vault_lock");
}

export async function vaultTouch(): Promise<VaultStatus> {
  if (!isTauriRuntime()) return DEFAULT_LOCKED_STATUS;
  return tauriInvoke<VaultStatus>("vault_touch");
}

export async function vaultRecoverWithCode(
  recoveryCode: string,
  newMasterPassword: string
): Promise<VaultStatus> {
  return tauriInvoke<VaultStatus>("vault_recover_with_code", {
    recoveryCode,
    newMasterPassword,
  });
}

export async function vaultRegenerateRecoveryKeys(
  currentMasterPassword: string
): Promise<VaultRecoveryKit> {
  return tauriInvoke<VaultRecoveryKit>("vault_regenerate_recovery_keys", {
    currentMasterPassword,
  });
}

export async function vaultChangeMasterPassword(
  currentMasterPassword: string,
  newMasterPassword: string
): Promise<VaultStatus> {
  return tauriInvoke<VaultStatus>("vault_change_master_password", {
    currentMasterPassword,
    newMasterPassword,
  });
}

export async function vaultUpdateSettings(
  autoLockMinutes: number,
  clipboardClearSeconds: number
): Promise<VaultStatus> {
  return tauriInvoke<VaultStatus>("vault_update_settings", {
    autoLockMinutes,
    clipboardClearSeconds,
  });
}

export async function vaultDownloadRecoveryKit(
  content: string,
  vaultId: string
): Promise<string | null> {
  const shortId = (vaultId || "vault").slice(0, 8);
  const defaultName = `atelier-vault-recovery-kit-${shortId}.txt`;

  if (isTauriRuntime()) {
    const destPath = await save({
      title: "Save Atelier Vault Recovery Kit",
      defaultPath: defaultName,
      filters: [{ name: "Text File", extensions: ["txt"] }],
    });
    if (!destPath) return null;
    await tauriInvoke<void>("vault_save_recovery_kit_file", {
      destPath,
      content,
    });
    return destPath;
  }

  // Browser fallback
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = defaultName;
  a.click();
  URL.revokeObjectURL(url);
  return defaultName;
}

export async function vaultWipe(confirmation: string): Promise<VaultStatus> {
  return tauriInvoke<VaultStatus>("vault_wipe", { confirmation });
}

export async function vaultListFolders(): Promise<VaultFolder[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<VaultFolder[]>("vault_list_folders");
}

export async function vaultCreateFolder(name: string): Promise<VaultFolder> {
  return tauriInvoke<VaultFolder>("vault_create_folder", { name });
}

export async function vaultRenameFolder(
  id: string,
  name: string
): Promise<VaultFolder> {
  return tauriInvoke<VaultFolder>("vault_rename_folder", { id, name });
}

export async function vaultDeleteFolder(id: string): Promise<number> {
  return tauriInvoke<number>("vault_delete_folder", { id });
}

export async function vaultListItems(): Promise<VaultItem[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<VaultItem[]>("vault_list_items");
}

export async function vaultCreateItem(input: {
  itemType: Exclude<VaultItemType, "file">;
  workspaceId?: string;
  pinned?: boolean;
  payload: VaultItemPayload;
}): Promise<VaultItem> {
  return tauriInvoke<VaultItem>("vault_create_item", { input });
}

export async function vaultUpdateItem(input: {
  id: string;
  itemType?: VaultItemType;
  workspaceId?: string;
  pinned?: boolean;
  payload: VaultItemPayload;
}): Promise<VaultItem> {
  return tauriInvoke<VaultItem>("vault_update_item", { input });
}

export async function vaultDeleteItem(id: string): Promise<void> {
  return tauriInvoke<void>("vault_delete_item", { id });
}

export interface VaultHistoryEntry { id: string; item: VaultItem }
export async function vaultListItemHistory(itemId: string): Promise<VaultHistoryEntry[]> {
  return tauriInvoke<VaultHistoryEntry[]>("vault_list_item_history", { itemId });
}
export async function vaultRestoreItemHistory(itemId: string, historyId: string): Promise<VaultItem> {
  return tauriInvoke<VaultItem>("vault_restore_item_history", { itemId, historyId });
}

export async function vaultPickFilesToImport(): Promise<string[]> {
  if (!isTauriRuntime()) return [];
  const selected = await open({
    title: "Select files to encrypt into Atelier Vault",
    multiple: true,
    directory: false,
  });
  if (!selected) return [];
  return Array.isArray(selected) ? selected : [selected];
}

export async function vaultImportFile(params: {
  sourcePath: string;
  workspaceId?: string;
  folderId?: string;
  title?: string;
  notes?: string;
  tags?: string[];
  deleteOriginal?: boolean;
}): Promise<VaultItem> {
  return tauriInvoke<VaultItem>("vault_import_file", {
    sourcePath: params.sourcePath,
    workspaceId: params.workspaceId ?? "",
    folderId: params.folderId ?? "",
    title: params.title ?? null,
    notes: params.notes ?? null,
    tags: params.tags ?? null,
    deleteOriginal: params.deleteOriginal ?? false,
  });
}

export async function vaultCreateTextFile(params: {
  fileName: string;
  content: string;
  workspaceId?: string;
  folderId?: string;
  title?: string;
  notes?: string;
  tags?: string[];
}): Promise<VaultItem> {
  return tauriInvoke<VaultItem>("vault_create_text_file", {
    fileName: params.fileName,
    content: params.content,
    workspaceId: params.workspaceId ?? "",
    folderId: params.folderId ?? "",
    title: params.title ?? null,
    notes: params.notes ?? null,
    tags: params.tags ?? null,
  });
}

export async function vaultReadFilePreview(id: string): Promise<VaultFilePreview> {
  return tauriInvoke<VaultFilePreview>("vault_read_file_preview", { id });
}

export async function vaultUpdateTextFileContent(
  id: string,
  content: string
): Promise<VaultItem> {
  return tauriInvoke<VaultItem>("vault_update_text_file_content", {
    id,
    content,
  });
}

export async function vaultExportFileWithDialog(
  id: string,
  defaultFileName: string
): Promise<{ path: string; bytes: number } | null> {
  if (!isTauriRuntime()) return null;
  const destPath = await save({
    title: "Export decrypted copy from Atelier Vault",
    defaultPath: defaultFileName || "vault-file",
  });
  if (!destPath) return null;
  const bytes = await tauriInvoke<number>("vault_export_file", {
    id,
    destPath,
  });
  return { path: destPath, bytes };
}

export async function vaultCopySecret(secret: string): Promise<number> {
  if (!isTauriRuntime()) {
    await navigator.clipboard.writeText(secret);
    return 0;
  }
  return tauriInvoke<number>("vault_copy_secret", { secret });
}

export async function vaultGenerateTotp(secret: string): Promise<TotpCode> {
  return tauriInvoke<TotpCode>("vault_generate_totp", { secret });
}

export async function vaultGeneratePassword(
  options: PasswordGenOptions
): Promise<string> {
  return tauriInvoke<string>("vault_generate_password", { options });
}

export async function vaultPickPasswordImportFile(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const selected = await open({
    title: "Select password export file (Google Password Manager, Bitwarden, or Atelier)",
    multiple: false,
    directory: false,
    filters: [
      { name: "Password Exports", extensions: ["csv", "json"] },
      { name: "CSV", extensions: ["csv"] },
      { name: "JSON", extensions: ["json"] },
    ],
  });
  if (!selected) return null;
  return Array.isArray(selected) ? selected[0] ?? null : selected;
}

export async function vaultPreviewImport(
  sourcePath: string,
  formatHint: VaultImportFormat = "auto"
): Promise<VaultImportPreview> {
  return tauriInvoke<VaultImportPreview>("vault_preview_import", {
    sourcePath,
    formatHint,
  });
}

export async function vaultImportPasswords(params: {
  sourcePath: string;
  formatHint?: VaultImportFormat;
  duplicateStrategy: VaultImportDuplicateStrategy;
  targetFolderId?: string;
  workspaceId?: string;
}): Promise<VaultImportResult> {
  return tauriInvoke<VaultImportResult>("vault_import_passwords", {
    sourcePath: params.sourcePath,
    formatHint: params.formatHint ?? "auto",
    duplicateStrategy: params.duplicateStrategy,
    targetFolderId: params.targetFolderId ?? null,
    workspaceId: params.workspaceId ?? "",
  });
}
