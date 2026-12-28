import { useCallback, useEffect, useMemo, useState } from "react";
import type { WorkspaceEntry } from "../../../core/types";
import {
  vaultCopySecret,
  vaultDeleteItem,
  vaultExportFileWithDialog,
  vaultGetStatus,
  vaultImportFile,
  vaultListFolders,
  vaultListItemHistory,
  vaultListItems,
  vaultPickFilesToImport,
  vaultRestoreItemHistory,
  vaultUpdateItem,
  type VaultHistoryEntry,
} from "../api";
import {
  UNFILED_FOLDER_FILTER,
  computeCategoryCounts,
  computeFolderCounts,
  filterVaultItems,
  formatBytes,
  showVaultToast,
  type VaultFilter,
} from "../helpers";
import { countRecoveryCodes } from "../recovery";
import type { VaultFolder, VaultItem, VaultStatus } from "../types";
import { useVaultAuth } from "./useVaultAuth";
import { useVaultDraft } from "./useVaultDraft";
import { useVaultFolders } from "./useVaultFolders";
import { useVaultPreview } from "./useVaultPreview";

export interface UseVaultControllerOptions {
  workspaces: WorkspaceEntry[];
  activeWorkspaceId: string;
  vaultStatus: VaultStatus | null;
  refreshSignal: number;
  onStatusChange: (status: VaultStatus) => void;
}

export function useVaultController({
  workspaces,
  activeWorkspaceId,
  vaultStatus,
  refreshSignal,
  onStatusChange,
}: UseVaultControllerOptions) {
  const [status, setStatus] = useState<VaultStatus | null>(vaultStatus);
  const [loading, setLoading] = useState(!vaultStatus);

  const showToast = useCallback((msg: string) => {
    showVaultToast(msg);
  }, []);

  useEffect(() => {
    if (vaultStatus) setStatus(vaultStatus);
  }, [vaultStatus]);

  const [items, setItems] = useState<VaultItem[]>([]);
  const [folders, setFolders] = useState<VaultFolder[]>([]);
  const [filter, setFilter] = useState<VaultFilter>("all");
  const [scopeCurrentWs, setScopeCurrentWs] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [itemHistory, setItemHistory] = useState<VaultHistoryEntry[] | null>(null);
  const [revealSecret, setRevealSecret] = useState(false);
  const [revealedEnvIdx, setRevealedEnvIdx] = useState<Record<number, boolean>>({});
  const [togglingRecoveryIdx, setTogglingRecoveryIdx] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleteOriginalOnImport, setDeleteOriginalOnImport] = useState(false);

  // Modals
  const [genOpen, setGenOpen] = useState(false);
  const [genApplyTarget, setGenApplyTarget] = useState<"password" | "apiKey" | null>(null);
  const [securityOpen, setSecurityOpen] = useState(false);
  const [newTextFileOpen, setNewTextFileOpen] = useState(false);
  const [importPasswordsOpen, setImportPasswordsOpen] = useState(false);

  const resetUiRef = { folders: () => {}, draft: () => {}, preview: () => {} };

  const syncStatus = useCallback(
    (next: VaultStatus) => {
      setStatus(next);
      onStatusChange(next);
      if (!next.unlocked) {
        setItems([]);
        setFolders([]);
        resetUiRef.folders();
        setSelectedId(null);
        resetUiRef.draft();
        resetUiRef.preview();
        setRevealSecret(false);
        setItemHistory(null);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onStatusChange]
  );

  const handlePossibleLockError = useCallback(
    async (err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("VAULT_LOCKED")) {
        syncStatus(await vaultGetStatus());
        showToast("Vault locked due to inactivity.");
        return true;
      }
      return false;
    },
    [syncStatus, showToast]
  );

  const refreshItems = useCallback(async () => {
    try {
      const [list, folderList] = await Promise.all([
        vaultListItems(),
        vaultListFolders(),
      ]);
      setItems(list);
      setFolders(folderList);
    } catch (err) {
      if (!(await handlePossibleLockError(err))) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    }
  }, [handlePossibleLockError, showToast]);

  const auth = useVaultAuth({ syncStatus, showToast, refreshItems });
  const folderCtrl = useVaultFolders({
    refreshItems,
    handlePossibleLockError,
    showToast,
  });

  // Initial status fetch
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const s = await vaultGetStatus();
        if (!active) return;
        syncStatus(s);
        if (s.unlocked) {
          const [list, folderList] = await Promise.all([
            vaultListItems(),
            vaultListFolders(),
          ]);
          if (active) {
            setItems(list);
            setFolders(folderList);
          }
        }
      } catch (err) {
        if (active) showToast(err instanceof Error ? err.message : String(err));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (status?.unlocked && !auth.pendingRecoveryKit) void refreshItems();
  }, [status?.unlocked, auth.pendingRecoveryKit, refreshSignal, refreshItems]);

  const selectedItem = useMemo(
    () => items.find((it) => it.id === selectedId) ?? null,
    [items, selectedId]
  );

  useEffect(() => {
    setRevealSecret(false);
    setRevealedEnvIdx({});
    setTogglingRecoveryIdx(null);
    setConfirmDeleteId(null);
    setItemHistory(null);
  }, [selectedId]);

  const folderMap = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);
  const activeFolderId =
    folderCtrl.folderFilter &&
    folderCtrl.folderFilter !== UNFILED_FOLDER_FILTER &&
    folderMap.has(folderCtrl.folderFilter)
      ? folderCtrl.folderFilter
      : "";

  const scopedItems = useMemo(
    () =>
      scopeCurrentWs && activeWorkspaceId
        ? items.filter((i) => i.workspaceId === activeWorkspaceId)
        : items,
    [items, scopeCurrentWs, activeWorkspaceId]
  );

  const folderCounts = useMemo(
    () => computeFolderCounts(scopedItems, folderMap),
    [scopedItems, folderMap]
  );

  const filteredItems = useMemo(
    () =>
      filterVaultItems(scopedItems, {
        folderFilter: folderCtrl.folderFilter,
        folderMap,
        filter,
        searchQuery,
      }),
    [scopedItems, filter, folderCtrl.folderFilter, folderMap, searchQuery]
  );

  const counts = useMemo(
    () => computeCategoryCounts(scopedItems, folderCtrl.folderFilter, folderMap),
    [scopedItems, folderCtrl.folderFilter, folderMap]
  );

  const activeWorkspaceName =
    workspaces.find((w) => w.id === activeWorkspaceId)?.name ?? "Workspace";

  const draft = useVaultDraft({
    activeFolderId,
    activeWorkspaceId,
    scopeCurrentWs,
    refreshItems,
    syncStatus,
    handlePossibleLockError,
    showToast,
    onSaved: (id) => setSelectedId(id),
  });

  const preview = useVaultPreview({
    selectedItem,
    selectedId,
    editing: draft.editing,
    onItemUpdated: (updated) =>
      setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it))),
    handlePossibleLockError,
    showToast,
  });

  resetUiRef.folders = folderCtrl.resetFoldersUi;
  resetUiRef.draft = () => draft.setEditing(false);
  resetUiRef.preview = () => preview.setFilePreview(null);

  const handleCopySecret = async (value: string, label = "Secret") => {
    try {
      if (!value) return;
      const secs = await vaultCopySecret(value);
      showToast(
        secs > 0
          ? `${label} copied (auto-clears in ${secs}s)`
          : `${label} copied`
      );
    } catch (err) {
      if (!(await handlePossibleLockError(err))) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    }
  };

  const handleTogglePin = async (item: VaultItem) => {
    try {
      await vaultUpdateItem({
        id: item.id,
        pinned: !item.pinned,
        payload: item.payload,
      });
      await refreshItems();
    } catch (err) {
      if (!(await handlePossibleLockError(err))) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    }
  };

  const handleToggleRecoveryCodeUsed = async (item: VaultItem, codeIdx: number) => {
    const currentCodes = item.payload.recoveryCodes ?? [];
    if (codeIdx < 0 || codeIdx >= currentCodes.length) return;
    setTogglingRecoveryIdx(codeIdx);
    try {
      const nextCodes = currentCodes.map((entry, idx) =>
        idx === codeIdx ? { ...entry, used: !entry.used } : entry
      );
      const updated = await vaultUpdateItem({
        id: item.id,
        payload: { ...item.payload, recoveryCodes: nextCodes },
      });
      setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
      const { total, unused } = countRecoveryCodes(nextCodes);
      showToast(
        nextCodes[codeIdx].used
          ? `Recovery code #${codeIdx + 1} marked as used (${unused}/${total} unused).`
          : `Recovery code #${codeIdx + 1} restored (${unused}/${total} unused).`
      );
    } catch (err) {
      if (!(await handlePossibleLockError(err))) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setTogglingRecoveryIdx(null);
    }
  };

  const handleDeleteItem = async (id: string) => {
    try {
      await vaultDeleteItem(id);
      setConfirmDeleteId(null);
      if (selectedId === id) {
        setSelectedId(null);
        draft.setEditing(false);
      }
      await refreshItems();
      syncStatus(await vaultGetStatus());
      showToast("Item permanently deleted.");
    } catch (err) {
      if (!(await handlePossibleLockError(err))) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    }
  };

  const handleImportFilesFromDisk = async () => {
    try {
      const paths = await vaultPickFilesToImport();
      if (paths.length === 0) return;
      let lastItem: VaultItem | null = null;
      for (const sourcePath of paths) {
        lastItem = await vaultImportFile({
          sourcePath,
          workspaceId: scopeCurrentWs ? activeWorkspaceId : "",
          folderId: activeFolderId,
          deleteOriginal: deleteOriginalOnImport,
        });
      }
      await refreshItems();
      syncStatus(await vaultGetStatus());
      if (lastItem) {
        setSelectedId(lastItem.id);
        draft.setEditing(false);
      }
      showToast(
        paths.length === 1
          ? "File encrypted into Vault."
          : `${paths.length} files encrypted into Vault.`
      );
    } catch (err) {
      if (!(await handlePossibleLockError(err))) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    }
  };

  const handleExportDecryptedFile = async (item: VaultItem) => {
    try {
      const res = await vaultExportFileWithDialog(
        item.id,
        item.payload.fileName || item.payload.title
      );
      if (res) showToast(`Decrypted copy exported (${formatBytes(res.bytes)}).`);
    } catch (err) {
      if (!(await handlePossibleLockError(err))) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    }
  };

  const handleOpenHistory = async (itemId: string) => {
    try {
      setItemHistory(await vaultListItemHistory(itemId));
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRestoreHistory = async (itemId: string, revId: string) => {
    try {
      const restored = await vaultRestoreItemHistory(itemId, revId);
      setItems((prev) => prev.map((it) => (it.id === restored.id ? restored : it)));
      setItemHistory(null);
      showToast("Vault version restored.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    }
  };

  return {
    status,
    loading,
    showToast,
    syncStatus,
    refreshItems,
    auth,
    items,
    folders,
    folderMap,
    activeFolderId,
    activeWorkspaceName,
    filter,
    setFilter,
    ...folderCtrl,
    scopeCurrentWs,
    setScopeCurrentWs,
    searchQuery,
    setSearchQuery,
    selectedId,
    setSelectedId,
    selectedItem,
    folderCounts,
    filteredItems,
    counts,
    editing: draft.editing,
    setEditing: draft.setEditing,
    draftId: draft.draftId,
    draftType: draft.draftType,
    draftWorkspaceId: draft.draftWorkspaceId,
    setDraftWorkspaceId: draft.setDraftWorkspaceId,
    draftPinned: draft.draftPinned,
    setDraftPinned: draft.setDraftPinned,
    draftPayload: draft.draftPayload,
    setDraftPayload: draft.setDraftPayload,
    draftTagsText: draft.draftTagsText,
    setDraftTagsText: draft.setDraftTagsText,
    draftUrlsText: draft.draftUrlsText,
    setDraftUrlsText: draft.setDraftUrlsText,
    savingItem: draft.savingItem,
    startCreateItem: (type: Parameters<typeof draft.startCreateItem>[0]) =>
      draft.startCreateItem(type, () => setSelectedId(null)),
    startEditItem: draft.startEditItem,
    handleSaveDraft: draft.handleSaveDraft,
    handlePasteEnvBlock: draft.handlePasteEnvBlock,
    itemHistory,
    setItemHistory,
    revealSecret,
    setRevealSecret,
    revealedEnvIdx,
    setRevealedEnvIdx,
    togglingRecoveryIdx,
    confirmDeleteId,
    setConfirmDeleteId,
    ...preview,
    deleteOriginalOnImport,
    setDeleteOriginalOnImport,
    genOpen,
    setGenOpen,
    genApplyTarget,
    setGenApplyTarget,
    securityOpen,
    setSecurityOpen,
    newTextFileOpen,
    setNewTextFileOpen,
    importPasswordsOpen,
    setImportPasswordsOpen,
    handleCopySecret,
    handleTogglePin,
    handleToggleRecoveryCodeUsed,
    handleDeleteItem,
    handleImportFilesFromDisk,
    handleExportDecryptedFile,
    handleOpenHistory,
    handleRestoreHistory,
  };
}
