import { useState } from "react";
import {
  vaultCreateFolder,
  vaultDeleteFolder,
  vaultRenameFolder,
} from "../api";
import type { VaultFolder } from "../types";

export interface UseVaultFoldersOptions {
  refreshItems: () => Promise<void>;
  handlePossibleLockError: (err: unknown) => Promise<boolean>;
  showToast: (msg: string) => void;
}

export function useVaultFolders({
  refreshItems,
  handlePossibleLockError,
  showToast,
}: UseVaultFoldersOptions) {
  const [folderFilter, setFolderFilter] = useState<string | null>(null);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [folderBusy, setFolderBusy] = useState(false);
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameFolderName, setRenameFolderName] = useState("");
  const [confirmDeleteFolderId, setConfirmDeleteFolderId] = useState<
    string | null
  >(null);

  const resetFoldersUi = () => {
    setFolderFilter(null);
    setCreatingFolder(false);
    setRenamingFolderId(null);
    setConfirmDeleteFolderId(null);
  };

  const handleCreateFolder = async () => {
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    setFolderBusy(true);
    try {
      const created = await vaultCreateFolder(trimmed);
      setNewFolderName("");
      setCreatingFolder(false);
      await refreshItems();
      setFolderFilter(created.id);
      showToast(`Folder "${created.name}" created.`);
    } catch (err) {
      if (!(await handlePossibleLockError(err))) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setFolderBusy(false);
    }
  };

  const handleRenameFolder = async (id: string) => {
    const trimmed = renameFolderName.trim();
    if (!trimmed) return;
    setFolderBusy(true);
    try {
      const updated = await vaultRenameFolder(id, trimmed);
      setRenamingFolderId(null);
      setRenameFolderName("");
      await refreshItems();
      showToast(`Folder renamed to "${updated.name}".`);
    } catch (err) {
      if (!(await handlePossibleLockError(err))) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setFolderBusy(false);
    }
  };

  const handleDeleteFolder = async (folder: VaultFolder) => {
    setFolderBusy(true);
    try {
      const unfiledCount = await vaultDeleteFolder(folder.id);
      setConfirmDeleteFolderId(null);
      if (folderFilter === folder.id) setFolderFilter(null);
      await refreshItems();
      showToast(
        unfiledCount > 0
          ? `Folder "${folder.name}" deleted. ${unfiledCount} ${unfiledCount === 1 ? "item" : "items"} moved to Unfiled.`
          : `Folder "${folder.name}" deleted.`
      );
    } catch (err) {
      if (!(await handlePossibleLockError(err))) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setFolderBusy(false);
    }
  };

  return {
    folderFilter,
    setFolderFilter,
    creatingFolder,
    setCreatingFolder,
    newFolderName,
    setNewFolderName,
    folderBusy,
    renamingFolderId,
    setRenamingFolderId,
    renameFolderName,
    setRenameFolderName,
    confirmDeleteFolderId,
    setConfirmDeleteFolderId,
    resetFoldersUi,
    handleCreateFolder,
    handleRenameFolder,
    handleDeleteFolder,
  };
}
