import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Award,
  Check,
  Clock,
  Copy,
  Dices,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileKey2,
  FileLock2,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  Globe,
  History,
  KeyRound,
  Lock,
  LockOpen,
  Pin,
  Plus,
  Save,
  Search,
  Settings2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type { WorkspaceEntry } from "../../core/types";
import { Button, Checkbox, Dropdown, Input, Modal, Textarea } from "../../core/ui";
import { notifyError, notifyInfo, notifySuccess } from "../../core/notifications";
import {
  vaultCopySecret,
  vaultCreateFolder,
  vaultCreateItem,
  vaultDeleteFolder,
  vaultDeleteItem,
  vaultDownloadRecoveryKit,
  vaultExportFileWithDialog,
  vaultGenerateTotp,
  vaultGetStatus,
  vaultImportFile,
  vaultListFolders,
  vaultListItems,
  vaultListItemHistory,
  vaultLock,
  vaultPickFilesToImport,
  vaultReadFilePreview,
  vaultRecoverWithCode,
  vaultRenameFolder,
  vaultSetup,
  vaultUnlock,
  vaultUpdateItem,
  vaultRestoreItemHistory,
  vaultUpdateTextFileContent,
  vaultWipe,
} from "./api";
import {
  evaluatePasswordStrength,
  NewVaultTextFileModal,
  PasswordGeneratorModal,
  VaultImportPasswordsModal,
  VaultSecurityModal,
} from "./VaultModals";
import {
  VaultRecoveryEditor,
  VaultRecoveryViewer,
} from "./VaultRecoverySection";
import { countRecoveryCodes } from "./recovery";
import {
  createEmptyPayload,
  type TotpCode,
  type VaultEnvEntry,
  type VaultFilePreview,
  type VaultFolder,
  type VaultItem,
  type VaultItemPayload,
  type VaultItemType,
  type VaultRecoveryKit,
  type VaultStatus,
} from "./types";

interface VaultPaneProps {
  t: Dictionary;
  bilingual: boolean;
  workspaces: WorkspaceEntry[];
  activeWorkspaceId: string;
  vaultStatus: VaultStatus | null;
  refreshSignal?: number;
  onStatusChange: (status: VaultStatus) => void;
}

type VaultFilter = "all" | "pinned" | VaultItemType;

const UNFILED_FOLDER_FILTER = "__unfiled__";

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let idx = 0;
  let n = bytes;
  while (n >= 1024 && idx < units.length - 1) {
    n /= 1024;
    idx += 1;
  }
  return `${idx === 0 ? n : n.toFixed(1)} ${units[idx]}`;
}

function itemTypeMeta(type: VaultItemType) {
  switch (type) {
    case "login":
      return { label: "Login", icon: KeyRound };
    case "api_key":
      return { label: "API / .env", icon: Terminal };
    case "recovery_key":
      return { label: "Recovery Key", icon: FileKey2 };
    case "file":
      return { label: "Encrypted File", icon: FileLock2 };
    case "note":
      return { label: "Secure Note", icon: FileText };
    case "license":
      return { label: "License Key", icon: Award };
  }
}

export function VaultPane({
  bilingual,
  workspaces,
  activeWorkspaceId,
  vaultStatus,
  refreshSignal = 0,
  onStatusChange,
}: VaultPaneProps) {
  const [status, setStatus] = useState<VaultStatus | null>(vaultStatus);
  const [loading, setLoading] = useState(!vaultStatus);

  const showToast = useCallback((msg: string) => {
    const lower = msg.toLowerCase();
    const isErr =
      lower.includes("failed") ||
      lower.includes("error") ||
      lower.includes("invalid") ||
      lower.includes("incorrect") ||
      lower.includes("could not") ||
      lower.includes("denied") ||
      lower.includes("locked due to");
    if (isErr) {
      notifyError("Vault notice", msg, {
        category: "vault",
        source: "PLG.31 Vault",
      });
    } else if (lower.includes("copied") || lower.includes("locked")) {
      notifyInfo(msg, {
        category: "vault",
        source: "PLG.31 Vault",
      });
    } else {
      notifySuccess(msg, {
        category: "vault",
        source: "PLG.31 Vault",
      });
    }
  }, []);

  useEffect(() => {
    if (vaultStatus) {
      setStatus(vaultStatus);
    }
  }, [vaultStatus]);

  // Setup state
  const [setupPw, setSetupPw] = useState("");
  const [setupConfirm, setSetupConfirm] = useState("");
  const [setupShowPw, setSetupShowPw] = useState(false);
  const [setupBusy, setSetupBusy] = useState(false);
  const [setupError, setSetupError] = useState("");
  const [pendingRecoveryKit, setPendingRecoveryKit] =
    useState<VaultRecoveryKit | null>(null);
  const [setupKitDownloaded, setSetupKitDownloaded] = useState(false);
  const [setupKitAck, setSetupKitAck] = useState(false);

  // Unlock / Recovery state
  const [unlockMode, setUnlockMode] = useState<"password" | "recover">(
    "password"
  );
  const [unlockPw, setUnlockPw] = useState("");
  const [unlockShowPw, setUnlockShowPw] = useState(false);
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [unlockError, setUnlockError] = useState("");

  const [recCodeInput, setRecCodeInput] = useState("");
  const [recNewPw, setRecNewPw] = useState("");
  const [recNewPwConfirm, setRecNewPwConfirm] = useState("");
  const [recBusy, setRecBusy] = useState(false);
  const [recError, setRecError] = useState("");

  const [lockedWipeOpen, setLockedWipeOpen] = useState(false);
  const [lockedWipeConfirm, setLockedWipeConfirm] = useState("");
  const [lockedWipeBusy, setLockedWipeBusy] = useState(false);
  const [lockedWipeError, setLockedWipeError] = useState("");

  // Unlocked items, folders & UI state
  const [items, setItems] = useState<VaultItem[]>([]);
  const [folders, setFolders] = useState<VaultFolder[]>([]);
  const [filter, setFilter] = useState<VaultFilter>("all");
  const [folderFilter, setFolderFilter] = useState<string | null>(null);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [folderBusy, setFolderBusy] = useState(false);
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameFolderName, setRenameFolderName] = useState("");
  const [confirmDeleteFolderId, setConfirmDeleteFolderId] = useState<
    string | null
  >(null);
  const [scopeCurrentWs, setScopeCurrentWs] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const newMenuRef = useRef<HTMLDivElement>(null);

  // Detail / Edit state
  const [editing, setEditing] = useState(false);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [draftType, setDraftType] = useState<VaultItemType>("login");
  const [draftWorkspaceId, setDraftWorkspaceId] = useState("");
  const [draftPinned, setDraftPinned] = useState(false);
  const [draftPayload, setDraftPayload] = useState<VaultItemPayload>(
    createEmptyPayload()
  );
  const [itemHistory, setItemHistory] = useState<Awaited<ReturnType<typeof vaultListItemHistory>> | null>(null);
  const [draftTagsText, setDraftTagsText] = useState("");
  const [draftUrlsText, setDraftUrlsText] = useState("");
  const [savingItem, setSavingItem] = useState(false);

  // Secret visibility toggles
  const [revealSecret, setRevealSecret] = useState(false);
  const [revealedEnvIdx, setRevealedEnvIdx] = useState<Record<number, boolean>>(
    {}
  );
  const [togglingRecoveryIdx, setTogglingRecoveryIdx] = useState<number | null>(
    null
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Live TOTP state
  const [totp, setTotp] = useState<TotpCode | null>(null);
  const [totpError, setTotpError] = useState("");

  // Encrypted File preview & inline editor
  const [filePreview, setFilePreview] = useState<VaultFilePreview | null>(null);
  const [filePreviewLoading, setFilePreviewLoading] = useState(false);
  const [filePreviewError, setFilePreviewError] = useState("");
  const [editingFileText, setEditingFileText] = useState(false);
  const [fileTextDraft, setFileTextDraft] = useState("");
  const [savingFileText, setSavingFileText] = useState(false);
  const [deleteOriginalOnImport, setDeleteOriginalOnImport] = useState(false);

  // Modals
  const [genOpen, setGenOpen] = useState(false);
  const [genApplyTarget, setGenApplyTarget] = useState<
    "password" | "apiKey" | null
  >(null);
  const [securityOpen, setSecurityOpen] = useState(false);
  const [newTextFileOpen, setNewTextFileOpen] = useState(false);
  const [importPasswordsOpen, setImportPasswordsOpen] = useState(false);

  const syncStatus = useCallback(
    (next: VaultStatus) => {
      setStatus(next);
      onStatusChange(next);
      if (!next.unlocked) {
        setItems([]);
        setFolders([]);
        setFolderFilter(null);
        setCreatingFolder(false);
        setRenamingFolderId(null);
        setConfirmDeleteFolderId(null);
        setSelectedId(null);
        setEditing(false);
        setFilePreview(null);
        setRevealSecret(false);
      }
    },
    [onStatusChange]
  );

  const handlePossibleLockError = useCallback(
    async (err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("VAULT_LOCKED")) {
        const fresh = await vaultGetStatus();
        syncStatus(fresh);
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

  // Refresh items whenever unlocked transitions true (or external files moved into Vault)
  useEffect(() => {
    if (status?.unlocked && !pendingRecoveryKit) {
      void refreshItems();
    }
  }, [status?.unlocked, pendingRecoveryKit, refreshSignal, refreshItems]);

  // Close +New menu on outside click
  useEffect(() => {
    if (!newMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!newMenuRef.current?.contains(e.target as Node)) {
        setNewMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [newMenuOpen]);

  const selectedItem = useMemo(
    () => items.find((it) => it.id === selectedId) ?? null,
    [items, selectedId]
  );

  // Reset per-item transient view states when selection changes
  useEffect(() => {
    setRevealSecret(false);
    setRevealedEnvIdx({});
    setTogglingRecoveryIdx(null);
    setConfirmDeleteId(null);
    setEditingFileText(false);
    setFilePreview(null);
    setFilePreviewError("");
  }, [selectedId]);

  // Live TOTP ticker for selected login item
  useEffect(() => {
    const secret = selectedItem?.payload.totpSecret?.trim();
    if (!selectedItem || editing || !secret) {
      setTotp(null);
      setTotpError("");
      return;
    }

    let cancelled = false;
    const tick = async () => {
      try {
        const res = await vaultGenerateTotp(secret);
        if (!cancelled) {
          setTotp(res);
          setTotpError("");
        }
      } catch (err) {
        if (!cancelled) {
          setTotp(null);
          setTotpError(err instanceof Error ? err.message : String(err));
        }
      }
    };

    void tick();
    const timer = window.setInterval(() => void tick(), 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [selectedItem, editing]);

  // Load in-memory decrypted file preview when a file item is selected
  useEffect(() => {
    if (!selectedItem || selectedItem.itemType !== "file" || editing) {
      return;
    }
    let cancelled = false;
    setFilePreviewLoading(true);
    setFilePreviewError("");
    (async () => {
      try {
        const preview = await vaultReadFilePreview(selectedItem.id);
        if (!cancelled) {
          setFilePreview(preview);
          if (preview.kind === "text" && preview.textContent !== null) {
            setFileTextDraft(preview.textContent);
          }
        }
      } catch (err) {
        if (!cancelled) {
          if (!(await handlePossibleLockError(err))) {
            setFilePreviewError(err instanceof Error ? err.message : String(err));
          }
        }
      } finally {
        if (!cancelled) setFilePreviewLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedItem, editing, handlePossibleLockError]);

  const folderMap = useMemo(
    () => new Map(folders.map((f) => [f.id, f])),
    [folders]
  );

  // Active concrete folder ID (empty when viewing All Folders or Unfiled)
  const activeFolderId =
    folderFilter &&
    folderFilter !== UNFILED_FOLDER_FILTER &&
    folderMap.has(folderFilter)
      ? folderFilter
      : "";

  const scopedItems = useMemo(
    () =>
      scopeCurrentWs && activeWorkspaceId
        ? items.filter((i) => i.workspaceId === activeWorkspaceId)
        : items,
    [items, scopeCurrentWs, activeWorkspaceId]
  );

  const folderCounts = useMemo(() => {
    const byId: Record<string, number> = {};
    let unfiled = 0;
    for (const item of scopedItems) {
      const fid = item.payload.folderId;
      if (fid && folderMap.has(fid)) {
        byId[fid] = (byId[fid] ?? 0) + 1;
      } else {
        unfiled += 1;
      }
    }
    return { byId, unfiled };
  }, [scopedItems, folderMap]);

  // Filtered items (composes workspace scope + folder filter + category filter + search)
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedItems.filter((item) => {
      if (folderFilter === UNFILED_FOLDER_FILTER) {
        if (item.payload.folderId && folderMap.has(item.payload.folderId)) {
          return false;
        }
      } else if (folderFilter) {
        if (item.payload.folderId !== folderFilter) {
          return false;
        }
      }
      if (filter === "pinned" && !item.pinned) return false;
      if (filter !== "all" && filter !== "pinned" && item.itemType !== filter) {
        return false;
      }
      if (!q) return true;
      const p = item.payload;
      const folderName = folderMap.get(p.folderId)?.name.toLowerCase() ?? "";
      return (
        p.title.toLowerCase().includes(q) ||
        p.username.toLowerCase().includes(q) ||
        p.provider.toLowerCase().includes(q) ||
        p.fileName.toLowerCase().includes(q) ||
        p.registeredEmail.toLowerCase().includes(q) ||
        p.notes.toLowerCase().includes(q) ||
        folderName.includes(q) ||
        p.urls.some((u) => u.toLowerCase().includes(q)) ||
        p.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });
  }, [scopedItems, folderFilter, folderMap, filter, searchQuery]);

  const counts = useMemo(() => {
    const inFolder = scopedItems.filter((item) => {
      if (folderFilter === UNFILED_FOLDER_FILTER) {
        return !(item.payload.folderId && folderMap.has(item.payload.folderId));
      }
      if (folderFilter) {
        return item.payload.folderId === folderFilter;
      }
      return true;
    });
    return {
      all: inFolder.length,
      pinned: inFolder.filter((i) => i.pinned).length,
      login: inFolder.filter((i) => i.itemType === "login").length,
      api_key: inFolder.filter((i) => i.itemType === "api_key").length,
      recovery_key: inFolder.filter((i) => i.itemType === "recovery_key").length,
      file: inFolder.filter((i) => i.itemType === "file").length,
      note: inFolder.filter((i) => i.itemType === "note").length,
      license: inFolder.filter((i) => i.itemType === "license").length,
    };
  }, [scopedItems, folderFilter, folderMap]);

  // ============================================================================
  // Handlers
  // ============================================================================

  const handleCopySecret = async (value: string, label = "Secret") => {
    if (!value) return;
    try {
      const clearSecs = await vaultCopySecret(value);
      showToast(
        clearSecs > 0
          ? `${label} copied securely (auto-clears in ${clearSecs}s, hidden from Win+V)`
          : `${label} copied securely`
      );
    } catch (err) {
      if (!(await handlePossibleLockError(err))) {
        await navigator.clipboard.writeText(value);
        showToast(`${label} copied`);
      }
    }
  };

  const handleSetup = async () => {
    if (setupPw.length < 10) {
      setSetupError("Master Password must be at least 10 characters.");
      return;
    }
    if (setupPw !== setupConfirm) {
      setSetupError("Passwords do not match.");
      return;
    }
    setSetupBusy(true);
    setSetupError("");
    try {
      const kit = await vaultSetup(setupPw);
      setSetupPw("");
      setSetupConfirm("");
      setPendingRecoveryKit(kit);
      setSetupKitDownloaded(false);
      setSetupKitAck(false);
      syncStatus(kit.status);
    } catch (err) {
      setSetupError(err instanceof Error ? err.message : String(err));
    } finally {
      setSetupBusy(false);
    }
  };

  const handleDownloadSetupKit = async () => {
    if (!pendingRecoveryKit) return;
    try {
      const saved = await vaultDownloadRecoveryKit(
        pendingRecoveryKit.recoveryKitText,
        pendingRecoveryKit.status.vaultId
      );
      if (saved) {
        setSetupKitDownloaded(true);
        showToast("Recovery Kit downloaded.");
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    }
  };

  const handleUnlock = async () => {
    if (!unlockPw) return;
    setUnlockBusy(true);
    setUnlockError("");
    try {
      const next = await vaultUnlock(unlockPw);
      setUnlockPw("");
      syncStatus(next);
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : String(err));
      const fresh = await vaultGetStatus().catch(() => null);
      if (fresh) syncStatus(fresh);
    } finally {
      setUnlockBusy(false);
    }
  };

  const handleRecover = async () => {
    if (!recCodeInput.trim()) {
      setRecError("Paste one of your unused Recovery Keys.");
      return;
    }
    if (recNewPw.length < 10) {
      setRecError("New Master Password must be at least 10 characters.");
      return;
    }
    if (recNewPw !== recNewPwConfirm) {
      setRecError("New passwords do not match.");
      return;
    }
    setRecBusy(true);
    setRecError("");
    try {
      const next = await vaultRecoverWithCode(recCodeInput.trim(), recNewPw);
      setRecCodeInput("");
      setRecNewPw("");
      setRecNewPwConfirm("");
      setUnlockMode("password");
      syncStatus(next);
      showToast(
        `Master Password reset. That recovery key is now burned (${next.recoveryKeysRemaining} remaining).`
      );
    } catch (err) {
      setRecError(err instanceof Error ? err.message : String(err));
    } finally {
      setRecBusy(false);
    }
  };

  const handleLock = async () => {
    const next = await vaultLock();
    syncStatus(next);
    showToast("Vault locked and key wiped from memory.");
  };

  const handleLockedWipe = async () => {
    setLockedWipeBusy(true);
    setLockedWipeError("");
    try {
      const next = await vaultWipe(lockedWipeConfirm);
      setLockedWipeOpen(false);
      setLockedWipeConfirm("");
      syncStatus(next);
      showToast("Vault wiped.");
    } catch (err) {
      setLockedWipeError(err instanceof Error ? err.message : String(err));
    } finally {
      setLockedWipeBusy(false);
    }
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
      if (folderFilter === folder.id) {
        setFolderFilter(null);
      }
      await refreshItems();
      showToast(
        unfiledCount > 0
          ? `Folder "${folder.name}" deleted. ${unfiledCount} ${
              unfiledCount === 1 ? "item" : "items"
            } moved to Unfiled.`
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

  const startCreateItem = (type: Exclude<VaultItemType, "file">) => {
    setNewMenuOpen(false);
    setEditing(true);
    setDraftId(null);
    setDraftType(type);
    setDraftWorkspaceId(scopeCurrentWs ? activeWorkspaceId : "");
    setDraftPinned(false);
    setDraftPayload(
      createEmptyPayload({
        folderId: activeFolderId,
        envEntries: type === "api_key" ? [{ key: "", value: "" }] : [],
        recoveryCodes:
          type === "recovery_key" ? [{ code: "", used: false }] : [],
      })
    );
    setDraftTagsText("");
    setDraftUrlsText("");
    setSelectedId(null);
  };

  const startEditItem = (item: VaultItem) => {
    setEditing(true);
    setDraftId(item.id);
    setDraftType(item.itemType);
    setDraftWorkspaceId(item.workspaceId);
    setDraftPinned(item.pinned);
    const existingCodes = (item.payload.recoveryCodes ?? []).map((c) => ({
      code: c.code,
      used: Boolean(c.used),
    }));
    const existingRawRecovery = item.payload.recoveryKey ?? "";
    setDraftPayload({
      ...createEmptyPayload(),
      ...item.payload,
      recoveryKey: existingRawRecovery,
      recoveryCodes:
        item.itemType === "recovery_key" &&
        existingCodes.length === 0 &&
        !existingRawRecovery.trim()
          ? [{ code: "", used: false }]
          : existingCodes,
      envEntries:
        item.itemType === "api_key" && item.payload.envEntries.length === 0
          ? [{ key: "", value: "" }]
          : item.payload.envEntries.map((e) => ({ ...e })),
    });
    setDraftTagsText(item.payload.tags.join(", "));
    setDraftUrlsText(item.payload.urls.join("\n"));
  };

  const handleSaveDraft = async () => {
    setSavingItem(true);
    try {
      const cleanedTags = draftTagsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const cleanedUrls = draftUrlsText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      const cleanedEnvs = draftPayload.envEntries.filter(
        (e) => e.key.trim() || e.value.trim()
      );
      const cleanedRecoveryCodes = draftPayload.recoveryCodes
        .map((c) => ({ code: c.code.trim(), used: Boolean(c.used) }))
        .filter((c) => c.code.length > 0);
      const cleanedRecoveryKey = draftPayload.recoveryKey.trim()
        ? draftPayload.recoveryKey
        : "";

      const payload: VaultItemPayload = {
        ...draftPayload,
        title: draftPayload.title.trim() || draftPayload.fileName || "Untitled",
        tags: cleanedTags,
        urls: cleanedUrls,
        envEntries: cleanedEnvs,
        recoveryKey: cleanedRecoveryKey,
        recoveryCodes: cleanedRecoveryCodes,
      };

      let saved: VaultItem;
      if (draftId) {
        saved = await vaultUpdateItem({
          id: draftId,
          itemType: draftType,
          workspaceId: draftWorkspaceId,
          pinned: draftPinned,
          payload,
        });
      } else {
        saved = await vaultCreateItem({
          itemType: draftType as Exclude<VaultItemType, "file">,
          workspaceId: draftWorkspaceId,
          pinned: draftPinned,
          payload,
        });
      }

      await refreshItems();
      const freshStatus = await vaultGetStatus();
      syncStatus(freshStatus);
      setSelectedId(saved.id);
      setEditing(false);
      showToast(draftId ? "Encrypted item updated." : "Item encrypted & saved.");
    } catch (err) {
      if (!(await handlePossibleLockError(err))) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setSavingItem(false);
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

  const handleToggleRecoveryCodeUsed = async (
    item: VaultItem,
    codeIdx: number
  ) => {
    const currentCodes = item.payload.recoveryCodes ?? [];
    if (codeIdx < 0 || codeIdx >= currentCodes.length) return;
    setTogglingRecoveryIdx(codeIdx);
    try {
      const nextCodes = currentCodes.map((entry, idx) =>
        idx === codeIdx ? { ...entry, used: !entry.used } : entry
      );
      const updated = await vaultUpdateItem({
        id: item.id,
        payload: {
          ...item.payload,
          recoveryCodes: nextCodes,
        },
      });
      setItems((prev) =>
        prev.map((it) => (it.id === updated.id ? updated : it))
      );
      const { total, unused } = countRecoveryCodes(nextCodes);
      const markedUsed = nextCodes[codeIdx].used;
      showToast(
        markedUsed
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
        setEditing(false);
      }
      await refreshItems();
      const freshStatus = await vaultGetStatus();
      syncStatus(freshStatus);
      showToast("Item permanently deleted.");
    } catch (err) {
      if (!(await handlePossibleLockError(err))) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    }
  };

  const handleImportFilesFromDisk = async () => {
    setNewMenuOpen(false);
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
      const freshStatus = await vaultGetStatus();
      syncStatus(freshStatus);
      if (lastItem) {
        setSelectedId(lastItem.id);
        setEditing(false);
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

  const handleSaveEditedFileText = async () => {
    if (!selectedItem) return;
    setSavingFileText(true);
    try {
      const updated = await vaultUpdateTextFileContent(
        selectedItem.id,
        fileTextDraft
      );
      setItems((prev) =>
        prev.map((it) => (it.id === updated.id ? updated : it))
      );
      setFilePreview((prev) =>
        prev
          ? {
              ...prev,
              textContent: fileTextDraft,
              originalSizeBytes: updated.payload.originalSizeBytes,
              sha256: updated.payload.sha256,
            }
          : prev
      );
      setEditingFileText(false);
      showToast("Encrypted file updated.");
    } catch (err) {
      if (!(await handlePossibleLockError(err))) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setSavingFileText(false);
    }
  };

  const handleExportDecryptedFile = async (item: VaultItem) => {
    try {
      const res = await vaultExportFileWithDialog(
        item.id,
        item.payload.fileName || item.payload.title
      );
      if (res) {
        showToast(`Decrypted copy exported (${formatBytes(res.bytes)}).`);
      }
    } catch (err) {
      if (!(await handlePossibleLockError(err))) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    }
  };

  const handlePasteEnvBlock = (raw: string) => {
    const parsed: VaultEnvEntry[] = [];
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq <= 0) continue;
      const k = trimmed.slice(0, eq).trim().replace(/^export\s+/, "");
      let v = trimmed.slice(eq + 1).trim();
      if (
        (v.startsWith('"') && v.endsWith('"')) ||
        (v.startsWith("'") && v.endsWith("'"))
      ) {
        v = v.slice(1, -1);
      }
      if (k) parsed.push({ key: k, value: v });
    }
    if (parsed.length > 0) {
      setDraftPayload((prev) => ({
        ...prev,
        envEntries: [
          ...prev.envEntries.filter((e) => e.key.trim() || e.value.trim()),
          ...parsed,
        ],
      }));
      showToast(`Imported ${parsed.length} env variables.`);
    }
  };

  // ============================================================================
  // Render States
  // ============================================================================

  if (loading) {
    return (
      <div className="flex-1 h-full flex items-center justify-center">
        <span
          className="font-mono-tech text-[11px] tracking-[0.16em] uppercase"
          style={{ color: "var(--ink-faint)" }}
        >
          INITIALIZING VAULT...
        </span>
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // STATE 1: First-Time Setup Wizard & Mandatory Recovery Kit Download Gate
  // --------------------------------------------------------------------------
  if (!status?.initialized || pendingRecoveryKit) {
    const strength = evaluatePasswordStrength(setupPw);

    return (
      <div className="flex-1 h-full overflow-y-auto flex items-center justify-center p-6">
        <div
          className="w-full max-w-[520px] border rounded-[3px] p-6 space-y-5"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--rule-strong)",
          }}
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className="w-10 h-10 rounded-[2px] border flex items-center justify-center"
                style={{
                  borderColor: "var(--accent)",
                  backgroundColor: "var(--accent-soft)",
                  color: "var(--accent)",
                }}
              >
                <Shield className="w-5 h-5 stroke-[1.35]" />
              </div>
              <div>
                <div className="flex items-baseline gap-2">
                  <h1
                    className="aterves-title text-[16px]"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    Aterves Vault
                  </h1>
                  {bilingual && (
                    <span
                      className="font-jp-display text-[11px] font-extralight tracking-[0.16em]"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      金庫
                    </span>
                  )}
                </div>
                <p
                  className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {pendingRecoveryKit
                    ? "STEP 2 / 2 · DOWNLOAD MANDATORY RECOVERY KIT"
                    : "STEP 1 / 2 · ZERO-KNOWLEDGE E2EE SETUP"}
                </p>
              </div>
            </div>
          </div>

          {!pendingRecoveryKit ? (
            <>
              <div
                className="p-3 border rounded-[2px] text-[12px] leading-relaxed space-y-1"
                style={{
                  backgroundColor: "var(--bg-base)",
                  borderColor: "var(--rule)",
                  color: "var(--ink-secondary)",
                }}
              >
                <p>
                  Everything in your Vault—logins, TOTP 2FA, API keys,{" "}
                  <code className="font-mono-tech text-[11px]">.env</code>{" "}
                  secrets, notes, and encrypted files—is encrypted locally using{" "}
                  <strong style={{ color: "var(--ink-primary)" }}>
                    Argon2id + XChaCha20-Poly1305
                  </strong>
                  .
                </p>
                <p style={{ color: "var(--ink-muted)" }}>
                  Your Master Password is never saved anywhere. In the next
                  step, you will download 6 single-use Recovery Keys in case you
                  ever forget it.
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      Master Password (min 10 characters)
                    </label>
                    <button
                      type="button"
                      onClick={() => setSetupShowPw((v) => !v)}
                      className="font-mono-tech text-[10px] flex items-center gap-1 cursor-pointer"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {setupShowPw ? (
                        <EyeOff className="w-3 h-3" />
                      ) : (
                        <Eye className="w-3 h-3" />
                      )}
                      {setupShowPw ? "Hide" : "Show"}
                    </button>
                  </div>
                  <Input
                    className="w-full"
                    type={setupShowPw ? "text" : "password"}
                    value={setupPw}
                    onChange={(e) => setSetupPw(e.target.value)}
                    placeholder="Choose a strong Master Password"
                    autoFocus
                  />
                  {setupPw && (
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="flex-1 flex gap-1 h-1">
                        {[1, 2, 3, 4].map((step) => (
                          <div
                            key={step}
                            className="flex-1 rounded-[1px]"
                            style={{
                              backgroundColor:
                                strength.score >= step
                                  ? strength.color
                                  : "var(--rule)",
                            }}
                          />
                        ))}
                      </div>
                      <span
                        className="font-mono-tech text-[10px]"
                        style={{ color: strength.color }}
                      >
                        {strength.label}
                      </span>
                    </div>
                  )}
                </div>

                <div>
                  <label
                    className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    Confirm Master Password
                  </label>
                  <Input
                    className="w-full"
                    type={setupShowPw ? "text" : "password"}
                    value={setupConfirm}
                    onChange={(e) => setSetupConfirm(e.target.value)}
                    placeholder="Re-enter Master Password"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void handleSetup();
                    }}
                  />
                </div>

                {setupError && (
                  <p className="text-[11.5px]" style={{ color: "#dc2626" }}>
                    {setupError}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between pt-2">
                <span
                  className="font-mono-tech text-[10px]"
                  style={{ color: "var(--ink-faint)" }}
                >
                  ISOLATED FROM AI &amp; GLOBAL SEARCH
                </span>
                <Button
                  variant="primary"
                  size="md"
                  disabled={setupBusy || setupPw.length < 10 || !setupConfirm}
                  onClick={() => void handleSetup()}
                >
                  <Lock className="w-3.5 h-3.5 stroke-[1.5]" />
                  {setupBusy ? "Deriving Key..." : "Create Encrypted Vault"}
                </Button>
              </div>
            </>
          ) : (
            <>
              <div
                className="p-3 border rounded-[2px] flex items-start gap-2.5"
                style={{
                  backgroundColor: "var(--accent-soft)",
                  borderColor: "var(--accent)",
                }}
              >
                <ShieldAlert
                  className="w-4 h-4 stroke-[1.5] shrink-0 mt-0.5"
                  style={{ color: "var(--accent)" }}
                />
                <div
                  className="text-[12px] leading-relaxed"
                  style={{ color: "var(--ink-primary)" }}
                >
                  <strong>Download and store these 6 Recovery Keys now.</strong>{" "}
                  Each key is single-use and lets you reset a forgotten Master
                  Password.{" "}
                  <strong>
                    If you forget your Master Password AND lose these keys, your
                    Vault is permanently gone.
                  </strong>{" "}
                  You can regenerate a fresh set anytime from inside your Vault.
                </div>
              </div>

              <div
                className="p-3.5 border rounded-[2px] space-y-1.5 font-mono-tech text-[11.5px]"
                style={{
                  backgroundColor: "var(--bg-base)",
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-primary)",
                }}
              >
                {pendingRecoveryKit.recoveryCodes.map((code, idx) => (
                  <div key={code} className="flex items-center gap-2">
                    <span style={{ color: "var(--ink-faint)" }}>
                      [{String(idx + 1).padStart(2, "0")}]
                    </span>
                    <span className="select-all tracking-wide">{code}</span>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2.5">
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => void handleDownloadSetupKit()}
                >
                  <Download className="w-3.5 h-3.5 stroke-[1.5]" />
                  {setupKitDownloaded
                    ? "Download Recovery Kit Again (.txt)"
                    : "Download Recovery Kit (.txt) *"}
                </Button>
                {setupKitDownloaded && (
                  <span
                    className="font-mono-tech text-[11px] flex items-center gap-1"
                    style={{ color: "#16a34a" }}
                  >
                    <Check className="w-3.5 h-3.5" />
                    Downloaded
                  </span>
                )}
              </div>

              <Checkbox
                checked={setupKitAck}
                onChange={(e) => setSetupKitAck(e.target.checked)}
                className="items-start gap-2.5 text-[12px]"
                label={
                  <span style={{ color: "var(--ink-secondary)" }}>
                    I have downloaded and stored my Recovery Kit safely. I
                    understand these keys will not be shown again and cannot be
                    recovered if lost.
                  </span>
                }
              />

              <div
                className="pt-3 border-t flex justify-end"
                style={{ borderColor: "var(--rule)" }}
              >
                <Button
                  variant="primary"
                  size="md"
                  disabled={!(setupKitDownloaded && setupKitAck)}
                  onClick={() => {
                    setPendingRecoveryKit(null);
                    setSetupKitDownloaded(false);
                    setSetupKitAck(false);
                    void refreshItems();
                  }}
                >
                  <LockOpen className="w-3.5 h-3.5 stroke-[1.5]" />
                  Enter Vault
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // STATE 2: Locked Screen (Master Password + Recovery Key Reset)
  // --------------------------------------------------------------------------
  if (!status.unlocked) {
    const recStrength = evaluatePasswordStrength(recNewPw);

    return (
      <div className="flex-1 h-full overflow-y-auto flex items-center justify-center p-6">
        <div
          className="w-full max-w-[440px] border rounded-[3px] p-6 space-y-5"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--rule-strong)",
          }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div
                className="w-10 h-10 rounded-[2px] border flex items-center justify-center"
                style={{
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-base)",
                  color: "var(--accent)",
                }}
              >
                <Lock className="w-4 h-4 stroke-[1.4]" />
              </div>
              <div>
                <div className="flex items-baseline gap-2">
                  <h1
                    className="aterves-title text-[16px]"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    Vault Locked
                  </h1>
                  {bilingual && (
                    <span
                      className="font-jp-display text-[11px] font-extralight tracking-[0.16em]"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      施錠中
                    </span>
                  )}
                </div>
                <p
                  className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {status.itemCount} ENCRYPTED ITEMS · {status.recoveryKeysRemaining} RECOVERY KEYS
                </p>
              </div>
            </div>
          </div>

          {unlockMode === "password" ? (
            <div className="space-y-3.5">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    Master Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setUnlockShowPw((v) => !v)}
                    className="font-mono-tech text-[10px] flex items-center gap-1 cursor-pointer"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {unlockShowPw ? (
                      <EyeOff className="w-3 h-3" />
                    ) : (
                      <Eye className="w-3 h-3" />
                    )}
                    {unlockShowPw ? "Hide" : "Show"}
                  </button>
                </div>
                <Input
                  className="w-full"
                  type={unlockShowPw ? "text" : "password"}
                  value={unlockPw}
                  onChange={(e) => setUnlockPw(e.target.value)}
                  placeholder="Enter Master Password"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleUnlock();
                  }}
                />
                {unlockError && (
                  <p className="text-[11.5px] mt-1.5" style={{ color: "#dc2626" }}>
                    {unlockError}
                  </p>
                )}
              </div>

              <Button
                variant="primary"
                size="md"
                className="w-full justify-center"
                disabled={unlockBusy || !unlockPw}
                onClick={() => void handleUnlock()}
              >
                <LockOpen className="w-3.5 h-3.5 stroke-[1.5]" />
                {unlockBusy ? "Unlocking..." : "Unlock Vault"}
              </Button>

              <div
                className="pt-3 border-t flex items-center justify-between text-[11px]"
                style={{ borderColor: "var(--rule)" }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setUnlockMode("recover");
                    setUnlockError("");
                    setRecError("");
                  }}
                  className="hover:underline cursor-pointer"
                  style={{ color: "var(--accent)" }}
                >
                  Forgot Master Password? Use Recovery Key
                </button>
                <button
                  type="button"
                  onClick={() => setLockedWipeOpen(true)}
                  className="hover:underline cursor-pointer"
                  style={{ color: "var(--ink-faint)" }}
                >
                  Wipe Vault
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div
                className="p-2.5 border rounded-[2px] text-[11.5px] leading-relaxed"
                style={{
                  backgroundColor: "var(--bg-base)",
                  borderColor: "var(--rule)",
                  color: "var(--ink-secondary)",
                }}
              >
                Enter any unused Recovery Key from your downloaded Recovery Kit
                and set a new Master Password. That key will be permanently
                burned once used ({status.recoveryKeysRemaining} remaining).
              </div>

              <div>
                <label
                  className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Recovery Key
                </label>
                <Input
                  value={recCodeInput}
                  onChange={(e) => setRecCodeInput(e.target.value)}
                  placeholder="ATRV-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
                  className="w-full font-mono-tech text-[11.5px]"
                  autoFocus
                />
              </div>

              <div>
                <label
                  className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                  style={{ color: "var(--ink-muted)" }}
                >
                  New Master Password (min 10 chars)
                </label>
                <Input
                  className="w-full"
                  type="password"
                  value={recNewPw}
                  onChange={(e) => setRecNewPw(e.target.value)}
                  placeholder="New Master Password"
                />
                {recNewPw && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="flex-1 flex gap-1 h-1">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className="flex-1 rounded-[1px]"
                          style={{
                            backgroundColor:
                              recStrength.score >= step
                                ? recStrength.color
                                : "var(--rule)",
                          }}
                        />
                      ))}
                    </div>
                    <span
                      className="font-mono-tech text-[10px]"
                      style={{ color: recStrength.color }}
                    >
                      {recStrength.label}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <label
                  className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Confirm New Master Password
                </label>
                <Input
                  className="w-full"
                  type="password"
                  value={recNewPwConfirm}
                  onChange={(e) => setRecNewPwConfirm(e.target.value)}
                  placeholder="Repeat new Master Password"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleRecover();
                  }}
                />
              </div>

              {recError && (
                <p className="text-[11.5px]" style={{ color: "#dc2626" }}>
                  {recError}
                </p>
              )}

              <div className="flex items-center justify-between pt-2 gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setUnlockMode("password");
                    setRecError("");
                  }}
                >
                  Back to Unlock
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={
                    recBusy ||
                    !recCodeInput.trim() ||
                    recNewPw.length < 10 ||
                    !recNewPwConfirm
                  }
                  onClick={() => void handleRecover()}
                >
                  <KeyRound className="w-3.5 h-3.5 stroke-[1.4]" />
                  {recBusy ? "Recovering..." : "Reset Master Password"}
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Wipe Modal from Locked Screen */}
        {lockedWipeOpen && (
        <Modal
          onClose={() => {
            setLockedWipeOpen(false);
            setLockedWipeConfirm("");
            setLockedWipeError("");
          }}
          title="Wipe Unrecoverable Vault"
          subtitle="PERMANENTLY ERASE ALL ENCRYPTED ITEMS"
          size="sm"
        >
          <div className="p-5 space-y-3">
            <div
              className="p-2.5 border rounded-[2px] flex items-start gap-2 text-[11.5px]"
              style={{
                borderColor: "rgba(220,38,38,0.45)",
                backgroundColor: "rgba(220,38,38,0.06)",
                color: "var(--ink-primary)",
              }}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#dc2626]" />
              <span>
                If you lost both your Master Password and all Recovery Keys,
                your existing Vault cannot be decrypted. Wiping deletes all
                encrypted entries and files so you can create a fresh Vault.
              </span>
            </div>
            <div>
              <label
                className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                style={{ color: "var(--ink-muted)" }}
              >
                Type WIPE VAULT to confirm
              </label>
              <Input
                className="w-full"
                value={lockedWipeConfirm}
                onChange={(e) => setLockedWipeConfirm(e.target.value)}
                placeholder="WIPE VAULT"
              />
              {lockedWipeError && (
                <p className="text-[11px] mt-1" style={{ color: "#dc2626" }}>
                  {lockedWipeError}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setLockedWipeOpen(false)}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                disabled={
                  lockedWipeBusy || lockedWipeConfirm.trim() !== "WIPE VAULT"
                }
                onClick={() => void handleLockedWipe()}
              >
                {lockedWipeBusy ? "Wiping..." : "Permanently Wipe"}
              </Button>
            </div>
          </div>
        </Modal>
        )}
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // STATE 3: Unlocked Vault Workspace
  // --------------------------------------------------------------------------

  const navFilters: {
    id: VaultFilter;
    label: string;
    count: number;
    icon: typeof Shield;
  }[] = [
    { id: "all", label: "All Items", count: counts.all, icon: ShieldCheck },
    { id: "pinned", label: "Pinned", count: counts.pinned, icon: Pin },
    { id: "login", label: "Logins", count: counts.login, icon: KeyRound },
    { id: "api_key", label: "API / .env", count: counts.api_key, icon: Terminal },
    {
      id: "recovery_key",
      label: "Recovery Keys",
      count: counts.recovery_key,
      icon: FileKey2,
    },
    { id: "file", label: "Files", count: counts.file, icon: FileLock2 },
    { id: "note", label: "Secure Notes", count: counts.note, icon: FileText },
    { id: "license", label: "Licenses", count: counts.license, icon: Award },
  ];

  const activeWorkspaceName =
    workspaces.find((w) => w.id === activeWorkspaceId)?.name ?? "";

  return (
    <div className="flex-1 h-full flex min-h-0 overflow-hidden">
      {/* Column 1: Vault Category Rail */}
      <aside
        className="w-[186px] shrink-0 border-r flex flex-col justify-between p-2.5 select-none"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--rule)",
        }}
      >
        <div className="space-y-3 min-h-0 overflow-y-auto">
          <div className="px-2 pt-1 flex items-center justify-between">
            <div className="flex items-baseline gap-1.5">
              <span
                className="aterves-title text-[13px]"
                style={{ color: "var(--ink-primary)" }}
              >
                Vault
              </span>
              {bilingual && (
                <span
                  className="font-jp-display text-[10px] font-extralight tracking-[0.14em]"
                  style={{ color: "var(--ink-faint)" }}
                >
                  金庫
                </span>
              )}
            </div>
            <span
              className="font-mono-tech text-[9px] uppercase tracking-[0.12em] px-1.5 py-0.5 rounded-[2px] border"
              style={{
                borderColor: "var(--accent)",
                color: "var(--accent)",
                backgroundColor: "var(--accent-soft)",
              }}
            >
              E2EE
            </span>
          </div>

          <div className="space-y-0.5">
            {navFilters.map((f) => {
              const Icon = f.icon;
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className="w-full px-2.5 h-8 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                  style={{
                    backgroundColor: active
                      ? "var(--bg-active)"
                      : "transparent",
                    color: active ? "var(--ink-primary)" : "var(--ink-muted)",
                  }}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Icon
                      className="w-3.5 h-3.5 stroke-[1.3] shrink-0"
                      style={{
                        color: active ? "var(--accent)" : "var(--ink-muted)",
                      }}
                    />
                    <span
                      className="text-[11.5px] truncate"
                      style={{ fontWeight: active ? 500 : 300 }}
                    >
                      {f.label}
                    </span>
                  </span>
                  <span
                    className="font-mono-tech text-[10px] shrink-0"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {String(f.count).padStart(2, "0")}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Encrypted Folders */}
          <div
            className="pt-2.5 border-t space-y-1"
            style={{ borderColor: "var(--rule)" }}
          >
            <div className="px-2 flex items-center justify-between">
              <span
                className="font-mono-tech text-[9px] uppercase tracking-[0.16em]"
                style={{ color: "var(--ink-faint)" }}
              >
                Folders
              </span>
              <button
                type="button"
                onClick={() => {
                  setCreatingFolder((v) => !v);
                  setNewFolderName("");
                  setRenamingFolderId(null);
                  setConfirmDeleteFolderId(null);
                }}
                className="w-5 h-5 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ color: "var(--ink-muted)" }}
                title="New Folder"
              >
                <Plus className="w-3 h-3 stroke-[1.6]" />
              </button>
            </div>

            {creatingFolder && (
              <div className="px-1 flex items-center gap-1">
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleCreateFolder();
                    if (e.key === "Escape") {
                      setCreatingFolder(false);
                      setNewFolderName("");
                    }
                  }}
                  placeholder="Work, Personal..."
                  autoFocus
                  disabled={folderBusy}
                  className="flex-1 min-w-0 h-7 px-2 rounded-[2px] border text-[11px] outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: "var(--bg-base)",
                    borderColor: "var(--rule-strong)",
                    color: "var(--ink-primary)",
                  }}
                />
                <button
                  type="button"
                  disabled={folderBusy || !newFolderName.trim()}
                  onClick={() => void handleCreateFolder()}
                  className="w-6 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40"
                  style={{ color: "var(--accent)" }}
                  title="Create folder"
                >
                  <Check className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreatingFolder(false);
                    setNewFolderName("");
                  }}
                  className="w-6 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ color: "var(--ink-faint)" }}
                  title="Cancel"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            {folders.length === 0 && !creatingFolder ? (
              <button
                type="button"
                onClick={() => {
                  setCreatingFolder(true);
                  setNewFolderName("");
                }}
                className="w-full px-2.5 h-7 rounded-[2px] flex items-center gap-1.5 text-left text-[11px] hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ color: "var(--ink-faint)" }}
              >
                <Plus className="w-3 h-3 shrink-0" />
                <span className="truncate">New folder…</span>
              </button>
            ) : (
              <div className="space-y-0.5">
                {folders.map((folder) => {
                  const active = folderFilter === folder.id;
                  const count = folderCounts.byId[folder.id] ?? 0;

                  if (renamingFolderId === folder.id) {
                    return (
                      <div
                        key={folder.id}
                        className="px-1 flex items-center gap-1"
                      >
                        <input
                          type="text"
                          value={renameFolderName}
                          onChange={(e) => setRenameFolderName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter")
                              void handleRenameFolder(folder.id);
                            if (e.key === "Escape") {
                              setRenamingFolderId(null);
                              setRenameFolderName("");
                            }
                          }}
                          autoFocus
                          disabled={folderBusy}
                          className="flex-1 min-w-0 h-7 px-2 rounded-[2px] border text-[11px] outline-none focus:border-[var(--accent)]"
                          style={{
                            backgroundColor: "var(--bg-base)",
                            borderColor: "var(--rule-strong)",
                            color: "var(--ink-primary)",
                          }}
                        />
                        <button
                          type="button"
                          disabled={folderBusy || !renameFolderName.trim()}
                          onClick={() => void handleRenameFolder(folder.id)}
                          className="w-6 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40"
                          style={{ color: "var(--accent)" }}
                          title="Save name"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingFolderId(null);
                            setRenameFolderName("");
                          }}
                          className="w-6 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                          style={{ color: "var(--ink-faint)" }}
                          title="Cancel"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  }

                  if (confirmDeleteFolderId === folder.id) {
                    return (
                      <div
                        key={folder.id}
                        className="px-2 py-1 rounded-[2px] border flex items-center justify-between gap-1 text-[10.5px]"
                        style={{
                          borderColor: "rgba(220,38,38,0.45)",
                          backgroundColor: "rgba(220,38,38,0.06)",
                          color: "var(--ink-primary)",
                        }}
                      >
                        <span className="truncate">Delete?</span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={folderBusy}
                            onClick={() => void handleDeleteFolder(folder)}
                            className="px-1.5 h-5 rounded-[2px] font-mono-tech text-[9.5px] uppercase cursor-pointer"
                            style={{
                              backgroundColor: "#dc2626",
                              color: "#fff",
                            }}
                          >
                            Yes
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteFolderId(null)}
                            className="px-1.5 h-5 rounded-[2px] font-mono-tech text-[9.5px] uppercase hover:bg-[var(--bg-hover)] cursor-pointer"
                            style={{ color: "var(--ink-muted)" }}
                          >
                            No
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={folder.id}
                      className="group w-full px-2.5 h-7 rounded-[2px] flex items-center justify-between gap-1 hover:bg-[var(--bg-hover)] transition-colors"
                      style={{
                        backgroundColor: active
                          ? "var(--bg-active)"
                          : "transparent",
                        color: active
                          ? "var(--ink-primary)"
                          : "var(--ink-muted)",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setFolderFilter((cur) =>
                            cur === folder.id ? null : folder.id
                          )
                        }
                        className="flex items-center gap-2 min-w-0 flex-1 h-full text-left cursor-pointer"
                        title={
                          active
                            ? `Showing "${folder.name}" (click to show all folders)`
                            : `Filter by "${folder.name}"`
                        }
                      >
                        {active ? (
                          <FolderOpen
                            className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                            style={{ color: "var(--accent)" }}
                          />
                        ) : (
                          <Folder
                            className="w-3.5 h-3.5 stroke-[1.3] shrink-0"
                            style={{ color: "var(--ink-muted)" }}
                          />
                        )}
                        <span
                          className="text-[11.5px] truncate"
                          style={{ fontWeight: active ? 500 : 300 }}
                        >
                          {folder.name}
                        </span>
                      </button>

                      <div className="flex items-center shrink-0">
                        <span
                          className="font-mono-tech text-[10px] group-hover:hidden"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {String(count).padStart(2, "0")}
                        </span>
                        <div className="hidden group-hover:flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRenamingFolderId(folder.id);
                              setRenameFolderName(folder.name);
                              setConfirmDeleteFolderId(null);
                              setCreatingFolder(false);
                            }}
                            className="w-5 h-5 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer"
                            style={{ color: "var(--ink-muted)" }}
                            title="Rename folder"
                          >
                            <Edit3 className="w-2.5 h-2.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteFolderId(folder.id);
                              setRenamingFolderId(null);
                              setCreatingFolder(false);
                            }}
                            className="w-5 h-5 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer"
                            style={{ color: "var(--ink-muted)" }}
                            title="Delete folder (items move to Unfiled)"
                          >
                            <Trash2 className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {folders.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setFolderFilter((cur) =>
                        cur === UNFILED_FOLDER_FILTER
                          ? null
                          : UNFILED_FOLDER_FILTER
                      )
                    }
                    className="w-full px-2.5 h-7 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                    style={{
                      backgroundColor:
                        folderFilter === UNFILED_FOLDER_FILTER
                          ? "var(--bg-active)"
                          : "transparent",
                      color:
                        folderFilter === UNFILED_FOLDER_FILTER
                          ? "var(--ink-primary)"
                          : "var(--ink-faint)",
                    }}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Folder
                        className="w-3.5 h-3.5 stroke-[1.2] shrink-0 opacity-60"
                        style={{
                          color:
                            folderFilter === UNFILED_FOLDER_FILTER
                              ? "var(--accent)"
                              : "var(--ink-faint)",
                        }}
                      />
                      <span
                        className="text-[11px] truncate"
                        style={{
                          fontWeight:
                            folderFilter === UNFILED_FOLDER_FILTER ? 500 : 300,
                        }}
                      >
                        Unfiled
                      </span>
                    </span>
                    <span
                      className="font-mono-tech text-[10px] shrink-0"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      {String(folderCounts.unfiled).padStart(2, "0")}
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>

          {activeWorkspaceId && (
            <div
              className="pt-2.5 border-t space-y-1.5 px-1"
              style={{ borderColor: "var(--rule)" }}
            >
              <span
                className="block px-1 font-mono-tech text-[9px] uppercase tracking-[0.16em]"
                style={{ color: "var(--ink-faint)" }}
              >
                Scope
              </span>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setScopeCurrentWs(false)}
                  className="flex-1 h-6 rounded-[2px] border font-mono-tech text-[9.5px] uppercase cursor-pointer"
                  style={{
                    borderColor: !scopeCurrentWs
                      ? "var(--accent)"
                      : "var(--rule)",
                    color: !scopeCurrentWs
                      ? "var(--accent)"
                      : "var(--ink-muted)",
                    backgroundColor: !scopeCurrentWs
                      ? "var(--accent-soft)"
                      : "transparent",
                  }}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setScopeCurrentWs(true)}
                  className="flex-1 h-6 rounded-[2px] border font-mono-tech text-[9.5px] uppercase truncate px-1 cursor-pointer"
                  style={{
                    borderColor: scopeCurrentWs
                      ? "var(--accent)"
                      : "var(--rule)",
                    color: scopeCurrentWs
                      ? "var(--accent)"
                      : "var(--ink-muted)",
                    backgroundColor: scopeCurrentWs
                      ? "var(--accent-soft)"
                      : "transparent",
                  }}
                  title={`Only tagged with ${activeWorkspaceName}`}
                >
                  {activeWorkspaceName || "Workspace"}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Vault Controls */}
        <div
          className="pt-2.5 border-t space-y-1"
          style={{ borderColor: "var(--rule)" }}
        >
          <button
            type="button"
            onClick={() => {
              setGenApplyTarget(null);
              setGenOpen(true);
            }}
            className="w-full px-2.5 h-7 rounded-[2px] flex items-center gap-2 text-[11.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-secondary)" }}
          >
            <Dices className="w-3.5 h-3.5 stroke-[1.3]" />
            <span>Generator</span>
          </button>

          <button
            type="button"
            onClick={() => setSecurityOpen(true)}
            className="w-full px-2.5 h-7 rounded-[2px] flex items-center justify-between gap-2 text-[11.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-secondary)" }}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Settings2 className="w-3.5 h-3.5 stroke-[1.3] shrink-0" />
              <span className="truncate">Security &amp; Keys</span>
            </span>
            <span
              className="font-mono-tech text-[9.5px] px-1 rounded-[2px]"
              style={{
                color:
                  status.recoveryKeysRemaining <= 2
                    ? "#d97706"
                    : "var(--ink-faint)",
              }}
              title="Remaining single-use recovery keys"
            >
              {status.recoveryKeysRemaining}/6
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleLock()}
            className="w-full px-2.5 h-7 rounded-[2px] flex items-center justify-between gap-2 text-[11.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--accent)" }}
            title="Lock Vault (Ctrl+Shift+L)"
          >
            <span className="flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 stroke-[1.4]" />
              <span>Lock Vault</span>
            </span>
            <span className="font-mono-tech text-[9px] opacity-70">^⇧L</span>
          </button>
        </div>
      </aside>

      {/* Column 2: Searchable Vault Item List */}
      <section
        className="w-[270px] shrink-0 border-r flex flex-col min-h-0"
        style={{
          backgroundColor: "var(--bg-base)",
          borderColor: "var(--rule)",
        }}
      >
        <div
          className="p-2.5 border-b flex items-center gap-1.5"
          style={{ borderColor: "var(--rule)" }}
        >
          <div className="relative flex-1 min-w-0">
            <Search
              className="w-3.5 h-3.5 stroke-[1.3] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: "var(--ink-faint)" }}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search decrypted vault..."
              className="w-full h-8 pl-8 pr-2 rounded-[2px] border text-[12px] outline-none focus:border-[var(--accent)]"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--rule)",
                color: "var(--ink-primary)",
              }}
            />
          </div>

          <div ref={newMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setNewMenuOpen((v) => !v)}
              className="h-8 px-2.5 rounded-[2px] flex items-center gap-1 font-mono-tech text-[10.5px] uppercase tracking-[0.08em] cursor-pointer"
              style={{
                backgroundColor: "var(--accent)",
                color: "var(--accent-ink)",
              }}
            >
              <Plus className="w-3.5 h-3.5 stroke-[1.7]" />
              <span>New</span>
            </button>

            {newMenuOpen && (
              <div
                className="absolute right-0 top-[calc(100%+4px)] w-[216px] border rounded-[3px] py-1 z-40 backdrop-blur-xl shadow-lg"
                style={{
                  backgroundColor: "var(--bg-glass)",
                  borderColor: "var(--rule-strong)",
                }}
              >
                {[
                  {
                    label: "Login (+ TOTP 2FA)",
                    icon: KeyRound,
                    onClick: () => startCreateItem("login"),
                  },
                  {
                    label: "API Key / .env Secret",
                    icon: Terminal,
                    onClick: () => startCreateItem("api_key"),
                  },
                  {
                    label: "Recovery Key / Codes",
                    icon: FileKey2,
                    onClick: () => startCreateItem("recovery_key"),
                  },
                  {
                    label: "Secure Note",
                    icon: FileText,
                    onClick: () => startCreateItem("note"),
                  },
                  {
                    label: "License / Serial Key",
                    icon: Award,
                    onClick: () => startCreateItem("license"),
                  },
                ].map((opt) => {
                  const Icon = opt.icon;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={opt.onClick}
                      className="w-full px-3 h-8 flex items-center gap-2 text-left text-[12px] hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      <Icon
                        className="w-3.5 h-3.5 stroke-[1.35]"
                        style={{ color: "var(--accent)" }}
                      />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}

                <div
                  className="my-1 mx-2 border-t"
                  style={{ borderColor: "var(--rule)" }}
                />

                <button
                  type="button"
                  onClick={() => {
                    setNewMenuOpen(false);
                    setImportPasswordsOpen(true);
                  }}
                  className="w-full px-3 h-8 flex items-center gap-2 text-left text-[12px] hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ color: "var(--ink-primary)" }}
                >
                  <Upload
                    className="w-3.5 h-3.5 stroke-[1.35]"
                    style={{ color: "var(--accent)" }}
                  />
                  <span>Import Passwords…</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleImportFilesFromDisk()}
                  className="w-full px-3 h-8 flex items-center gap-2 text-left text-[12px] hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ color: "var(--ink-primary)" }}
                >
                  <Upload
                    className="w-3.5 h-3.5 stroke-[1.35]"
                    style={{ color: "var(--accent)" }}
                  />
                  <span>Encrypt File from Disk…</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setNewMenuOpen(false);
                    setNewTextFileOpen(true);
                  }}
                  className="w-full px-3 h-8 flex items-center gap-2 text-left text-[12px] hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ color: "var(--ink-primary)" }}
                >
                  <FilePlus2
                    className="w-3.5 h-3.5 stroke-[1.35]"
                    style={{ color: "var(--accent)" }}
                  />
                  <span>New Encrypted File…</span>
                </button>

                <Checkbox
                  checked={deleteOriginalOnImport}
                  onChange={(e) => setDeleteOriginalOnImport(e.target.checked)}
                  className="px-3 py-1.5 text-[10.5px]"
                  label={<span style={{ color: "var(--ink-muted)" }}>Delete original file on import</span>}
                />
              </div>
            )}
          </div>
        </div>

        {/* Active Folder Filter Pill */}
        {folderFilter !== null && (
          <div
            className="mx-2.5 mt-2 px-2.5 py-1.5 border rounded-[2px] flex items-center justify-between gap-2"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "var(--accent-soft)",
              color: "var(--ink-primary)",
            }}
          >
            <span className="flex items-center gap-1.5 min-w-0 font-mono-tech text-[10.5px]">
              <FolderOpen
                className="w-3 h-3 shrink-0"
                style={{ color: "var(--accent)" }}
              />
              <span className="truncate">
                {folderFilter === UNFILED_FOLDER_FILTER
                  ? "Unfiled"
                  : folderMap.get(folderFilter)?.name ?? "Folder"}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setFolderFilter(null)}
              className="w-4 h-4 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
              style={{ color: "var(--ink-muted)" }}
              title="Show all folders"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Recovery key low warning banner */}
        {status.recoveryKeysRemaining <= 2 && (
          <button
            type="button"
            onClick={() => setSecurityOpen(true)}
            className="mx-2.5 mt-2.5 p-2 border rounded-[2px] flex items-center gap-2 text-left text-[11px] cursor-pointer"
            style={{
              borderColor: "#d97706",
              backgroundColor: "rgba(217,119,6,0.08)",
              color: "var(--ink-primary)",
            }}
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-[#d97706]" />
            <span>
              Only <strong>{status.recoveryKeysRemaining}</strong> recovery{" "}
              {status.recoveryKeysRemaining === 1 ? "key" : "keys"} left. Click
              to regenerate.
            </span>
          </button>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-0.5">
          {filteredItems.length === 0 ? (
            <div className="p-6 text-center space-y-2">
              <FileKey2
                className="w-6 h-6 stroke-[1.2] mx-auto"
                style={{ color: "var(--ink-faint)" }}
              />
              <p className="text-[12px]" style={{ color: "var(--ink-muted)" }}>
                {items.length === 0
                  ? "Your encrypted vault is empty."
                  : "No matching items."}
              </p>
              {items.length === 0 && (
                <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => startCreateItem("login")}
                  >
                    + Login
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setImportPasswordsOpen(true)}
                  >
                    Import Passwords
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void handleImportFilesFromDisk()}
                  >
                    + Lock File
                  </Button>
                </div>
              )}
            </div>
          ) : (
            filteredItems.map((item) => {
              const meta = itemTypeMeta(item.itemType);
              const Icon = meta.icon;
              const active = !editing && selectedId === item.id;
              const itemFolderName =
                folderFilter === null && item.payload.folderId
                  ? folderMap.get(item.payload.folderId)?.name ?? ""
                  : "";
              const subtitle =
                item.itemType === "login"
                  ? item.payload.username || item.payload.urls[0] || "Login"
                  : item.itemType === "api_key"
                  ? item.payload.provider ||
                    `${item.payload.envEntries.length} env vars`
                  : item.itemType === "recovery_key"
                  ? (() => {
                      const codes = item.payload.recoveryCodes ?? [];
                      const codeLabel =
                        codes.length > 0
                          ? (() => {
                              const { total, unused } = countRecoveryCodes(codes);
                              return `${unused}/${total} codes unused`;
                            })()
                          : item.payload.recoveryKey?.trim()
                          ? "Raw recovery key"
                          : "Recovery Key";
                      const prefix =
                        item.payload.provider || item.payload.registeredEmail;
                      return prefix ? `${prefix} · ${codeLabel}` : codeLabel;
                    })()
                  : item.itemType === "file"
                  ? `${item.payload.fileName} · ${formatBytes(item.payload.originalSizeBytes)}`
                  : item.itemType === "license"
                  ? item.payload.registeredEmail || "License Key"
                  : item.payload.notes.split("\n")[0]?.slice(0, 40) ||
                    "Encrypted Note";

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setSelectedId(item.id);
                  }}
                  className="w-full px-2.5 py-2 rounded-[2px] flex items-start gap-2.5 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                  style={{
                    backgroundColor: active
                      ? "var(--bg-active)"
                      : "transparent",
                  }}
                >
                  <Icon
                    className="w-3.5 h-3.5 stroke-[1.35] shrink-0 mt-0.5"
                    style={{
                      color: active ? "var(--accent)" : "var(--ink-muted)",
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className="text-[12px] truncate"
                        style={{
                          color: active
                            ? "var(--ink-primary)"
                            : "var(--ink-secondary)",
                          fontWeight: active ? 500 : 400,
                        }}
                      >
                        {item.payload.title}
                      </span>
                      {item.pinned && (
                        <Pin
                          className="w-2.5 h-2.5 shrink-0"
                          style={{ color: "var(--accent)" }}
                        />
                      )}
                    </div>
                    <div
                      className="font-mono-tech text-[10px] truncate mt-0.5 flex items-center gap-1.5"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      {itemFolderName && (
                        <span
                          className="inline-flex items-center gap-0.5 px-1 py-px rounded-[2px] border shrink-0 max-w-[90px] truncate"
                          style={{
                            borderColor: "var(--rule)",
                            color: "var(--ink-muted)",
                          }}
                        >
                          <Folder className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate">{itemFolderName}</span>
                        </span>
                      )}
                      <span className="truncate">{subtitle}</span>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* Column 3: Detail Viewer / Inline Editor */}
      <main className="flex-1 min-w-0 h-full overflow-y-auto p-5">
        {editing ? (
          /* -------------------- EDIT / CREATE FORM -------------------- */
          <div className="max-w-[680px] mx-auto space-y-4">
            <div
              className="pb-3 border-b flex items-center justify-between gap-3"
              style={{ borderColor: "var(--rule)" }}
            >
              <div>
                <span
                  className="font-mono-tech text-[10px] uppercase tracking-[0.16em]"
                  style={{ color: "var(--accent)" }}
                >
                  {draftId ? "EDIT" : "NEW"} ·{" "}
                  {itemTypeMeta(draftType).label.toUpperCase()}
                </span>
                <h2
                  className="aterves-title text-[16px]"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {draftPayload.title || `New ${itemTypeMeta(draftType).label}`}
                </h2>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setEditing(false)}
                >
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={savingItem}
                  onClick={() => void handleSaveDraft()}
                >
                  <Save className="w-3.5 h-3.5 stroke-[1.4]" />
                  {savingItem ? "Encrypting..." : "Save Encrypted"}
                </Button>
              </div>
            </div>

            {/* Common Title + Folder + Workspace Scope */}
            <div className="space-y-2.5">
              <div>
                <label
                  className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Title
                </label>
                <Input
                  className="w-full"
                  value={draftPayload.title}
                  onChange={(e) =>
                    setDraftPayload((p) => ({ ...p, title: e.target.value }))
                  }
                  placeholder="e.g. GitHub, OpenAI Production, Server SSH"
                  autoFocus
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    Folder
                  </label>
                  <Dropdown
                    variant="field"
                    size="lg"
                    value={
                      draftPayload.folderId &&
                      folderMap.has(draftPayload.folderId)
                        ? draftPayload.folderId
                        : ""
                    }
                    options={[
                      { value: "", label: "Unfiled (No Folder)" },
                      ...folders.map((f) => ({
                        value: f.id,
                        label: f.name,
                      })),
                    ]}
                    onChange={(val) =>
                      setDraftPayload((p) => ({ ...p, folderId: val }))
                    }
                    ariaLabel="Vault folder"
                  />
                </div>
                <div>
                  <label
                    className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    Workspace Scope
                  </label>
                  <Dropdown
                    variant="field"
                    size="lg"
                    value={draftWorkspaceId}
                    options={[
                      { value: "", label: "Global (All Workspaces)" },
                      ...workspaces.map((ws) => ({
                        value: ws.id,
                        label: ws.name,
                      })),
                    ]}
                    onChange={setDraftWorkspaceId}
                    ariaLabel="Workspace scope"
                  />
                </div>
              </div>
            </div>

            {/* LOGIN FIELDS */}
            {draftType === "login" && (
              <div className="space-y-3">
                <div>
                  <label
                    className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    Username / Email
                  </label>
                  <Input
                    className="w-full"
                    value={draftPayload.username}
                    onChange={(e) =>
                      setDraftPayload((p) => ({
                        ...p,
                        username: e.target.value,
                      }))
                    }
                    placeholder="user@example.com"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setGenApplyTarget("password");
                        setGenOpen(true);
                      }}
                      className="font-mono-tech text-[10px] flex items-center gap-1 cursor-pointer"
                      style={{ color: "var(--accent)" }}
                    >
                      <Dices className="w-3 h-3" />
                      Generate
                    </button>
                  </div>
                  <Input
                    value={draftPayload.password}
                    onChange={(e) =>
                      setDraftPayload((p) => ({
                        ...p,
                        password: e.target.value,
                      }))
                    }
                    placeholder="Password"
                    className="w-full font-mono-tech"
                  />
                </div>

                <div>
                  <label
                    className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    Authenticator Key (TOTP Secret or otpauth:// URI)
                  </label>
                  <Input
                    value={draftPayload.totpSecret}
                    onChange={(e) =>
                      setDraftPayload((p) => ({
                        ...p,
                        totpSecret: e.target.value,
                      }))
                    }
                    placeholder="JBSWY3DPEHPK3PXP or otpauth://totp/..."
                    className="w-full font-mono-tech text-[11.5px]"
                  />
                </div>

                <VaultRecoveryEditor
                  key={draftId ?? `new-${draftType}`}
                  recoveryKey={draftPayload.recoveryKey}
                  recoveryCodes={draftPayload.recoveryCodes}
                  standalone={false}
                  onChangeRecoveryKey={(val) =>
                    setDraftPayload((p) => ({ ...p, recoveryKey: val }))
                  }
                  onChangeRecoveryCodes={(entries) =>
                    setDraftPayload((p) => ({ ...p, recoveryCodes: entries }))
                  }
                  onToast={showToast}
                />

                <div>
                  <label
                    className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    Website URLs (one per line)
                  </label>
                  <Textarea
                    rows={2}
                    value={draftUrlsText}
                    onChange={(e) => setDraftUrlsText(e.target.value)}
                    placeholder="https://github.com"
                    className="font-mono-tech text-[11.5px]"
                  />
                </div>
              </div>
            )}

            {/* API KEY / .ENV FIELDS */}
            {draftType === "api_key" && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      Provider / Service
                    </label>
                    <Input
                      className="w-full"
                      value={draftPayload.provider}
                      onChange={(e) =>
                        setDraftPayload((p) => ({
                          ...p,
                          provider: e.target.value,
                        }))
                      }
                      placeholder="OpenAI, Stripe, AWS, Cloudflare..."
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        Primary API Key / Token
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setGenApplyTarget("apiKey");
                          setGenOpen(true);
                        }}
                        className="font-mono-tech text-[10px] flex items-center gap-1 cursor-pointer"
                        style={{ color: "var(--accent)" }}
                      >
                        <Dices className="w-3 h-3" />
                        Generate
                      </button>
                    </div>
                    <Input
                      value={draftPayload.apiKey}
                      onChange={(e) =>
                        setDraftPayload((p) => ({
                          ...p,
                          apiKey: e.target.value,
                        }))
                      }
                      placeholder="sk-..."
                      className="w-full font-mono-tech text-[11.5px]"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label
                      className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      .env Key-Value Pairs
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const txt = await navigator.clipboard.readText();
                            handlePasteEnvBlock(txt);
                          } catch {
                            showToast("Could not read clipboard.");
                          }
                        }}
                        className="font-mono-tech text-[10px] cursor-pointer hover:underline"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        Paste .env from Clipboard
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftPayload((p) => ({
                            ...p,
                            envEntries: [
                              ...p.envEntries,
                              { key: "", value: "" },
                            ],
                          }))
                        }
                        className="font-mono-tech text-[10px] cursor-pointer hover:underline"
                        style={{ color: "var(--accent)" }}
                      >
                        + Add Row
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {draftPayload.envEntries.map((entry, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <Input
                          value={entry.key}
                          onChange={(e) => {
                            const v = e.target.value;
                            setDraftPayload((p) => {
                              const next = [...p.envEntries];
                              next[idx] = { ...next[idx], key: v };
                              return { ...p, envEntries: next };
                            });
                          }}
                          placeholder="DATABASE_URL"
                          className="w-[42%] font-mono-tech text-[11.5px]"
                        />
                        <Input
                          value={entry.value}
                          onChange={(e) => {
                            const v = e.target.value;
                            setDraftPayload((p) => {
                              const next = [...p.envEntries];
                              next[idx] = { ...next[idx], value: v };
                              return { ...p, envEntries: next };
                            });
                          }}
                          placeholder="value"
                          className="flex-1 font-mono-tech text-[11.5px]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDraftPayload((p) => ({
                              ...p,
                              envEntries: p.envEntries.filter(
                                (_, i) => i !== idx
                              ),
                            }))
                          }
                          className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* RECOVERY KEY FIELDS (STANDALONE) */}
            {draftType === "recovery_key" && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      Platform / Service
                    </label>
                    <Input
                      className="w-full"
                      value={draftPayload.provider}
                      onChange={(e) =>
                        setDraftPayload((p) => ({
                          ...p,
                          provider: e.target.value,
                        }))
                      }
                      placeholder="Apple ID, BitLocker, Ledger, GitHub..."
                    />
                  </div>
                  <div>
                    <label
                      className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      Account / Device Identifier
                    </label>
                    <Input
                      className="w-full"
                      value={draftPayload.registeredEmail}
                      onChange={(e) =>
                        setDraftPayload((p) => ({
                          ...p,
                          registeredEmail: e.target.value,
                        }))
                      }
                      placeholder="user@example.com or Device / Key ID"
                    />
                  </div>
                </div>

                <VaultRecoveryEditor
                  key={draftId ?? `new-${draftType}`}
                  recoveryKey={draftPayload.recoveryKey}
                  recoveryCodes={draftPayload.recoveryCodes}
                  standalone
                  onChangeRecoveryKey={(val) =>
                    setDraftPayload((p) => ({ ...p, recoveryKey: val }))
                  }
                  onChangeRecoveryCodes={(entries) =>
                    setDraftPayload((p) => ({ ...p, recoveryCodes: entries }))
                  }
                  onToast={showToast}
                />
              </div>
            )}

            {/* LICENSE FIELDS */}
            {draftType === "license" && (
              <div className="space-y-3">
                <div>
                  <label
                    className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    License / Serial Key
                  </label>
                  <Textarea
                    rows={3}
                    value={draftPayload.licenseKey}
                    onChange={(e) =>
                      setDraftPayload((p) => ({
                        ...p,
                        licenseKey: e.target.value,
                      }))
                    }
                    placeholder="XXXX-XXXX-XXXX-XXXX"
                    className="font-mono-tech text-[11.5px]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      Registered Email
                    </label>
                    <Input
                      className="w-full"
                      value={draftPayload.registeredEmail}
                      onChange={(e) =>
                        setDraftPayload((p) => ({
                          ...p,
                          registeredEmail: e.target.value,
                        }))
                      }
                      placeholder="owner@studio.dev"
                    />
                  </div>
                  <div>
                    <label
                      className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      Expires / Renewal
                    </label>
                    <Input
                      className="w-full"
                      value={draftPayload.expiresAt}
                      onChange={(e) =>
                        setDraftPayload((p) => ({
                          ...p,
                          expiresAt: e.target.value,
                        }))
                      }
                      placeholder="Lifetime / 2027-12-31"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* FILE METADATA FIELD */}
            {draftType === "file" && (
              <div>
                <label
                  className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Original Filename
                </label>
                <Input
                  value={draftPayload.fileName}
                  onChange={(e) =>
                    setDraftPayload((p) => ({ ...p, fileName: e.target.value }))
                  }
                  className="w-full font-mono-tech text-[11.5px]"
                />
              </div>
            )}

            {/* NOTES & TAGS */}
            <div>
              <label
                className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                style={{ color: "var(--ink-muted)" }}
              >
                {draftType === "note" ? "Encrypted Note Content" : "Notes"}
              </label>
              <Textarea
                rows={draftType === "note" ? 12 : 4}
                value={draftPayload.notes}
                onChange={(e) =>
                  setDraftPayload((p) => ({ ...p, notes: e.target.value }))
                }
                placeholder={
                  draftType === "note"
                    ? "Write recovery codes, private memos, SSH config notes..."
                    : "Additional encrypted notes..."
                }
                className="font-mono-tech text-[12px]"
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="flex-1">
                <label
                  className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Tags (comma separated)
                </label>
                <Input
                  className="w-full"
                  value={draftTagsText}
                  onChange={(e) => setDraftTagsText(e.target.value)}
                  placeholder="prod, ssh, personal"
                />
              </div>
              <Checkbox
                checked={draftPinned}
                onChange={(e) => setDraftPinned(e.target.checked)}
                className="text-[12px] pt-5"
                label={<span style={{ color: "var(--ink-secondary)" }}>Pin item</span>}
              />
            </div>
          </div>
        ) : selectedItem ? (
          /* -------------------- DETAIL VIEW -------------------- */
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
                    {itemTypeMeta(selectedItem.itemType).label}
                  </span>
                  {selectedItem.payload.folderId &&
                    folderMap.has(selectedItem.payload.folderId) && (
                      <button
                        type="button"
                        onClick={() =>
                          setFolderFilter(selectedItem.payload.folderId)
                        }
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
                        <span>
                          {folderMap.get(selectedItem.payload.folderId)?.name}
                        </span>
                      </button>
                    )}
                  {selectedItem.workspaceId && (
                    <span
                      className="font-mono-tech text-[9.5px] px-1.5 py-0.5 rounded-[2px] border"
                      style={{
                        borderColor: "var(--rule)",
                        color: "var(--ink-muted)",
                      }}
                    >
                      {workspaces.find((w) => w.id === selectedItem.workspaceId)
                        ?.name ?? "Workspace"}
                    </span>
                  )}
                </div>
                <h2
                  className="aterves-title text-[18px] mt-0.5 break-words"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {selectedItem.payload.title}
                </h2>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {selectedItem.itemType !== "file" && <Button variant="outline" size="sm" onClick={async()=>{try{setItemHistory(await vaultListItemHistory(selectedItem.id));}catch(err){showToast(err instanceof Error?err.message:String(err));}}}><History className="w-3.5 h-3.5"/>History</Button>}
                <button
                  type="button"
                  onClick={() => void handleTogglePin(selectedItem)}
                  className="w-8 h-8 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{
                    borderColor: selectedItem.pinned
                      ? "var(--accent)"
                      : "var(--rule)",
                    color: selectedItem.pinned
                      ? "var(--accent)"
                      : "var(--ink-muted)",
                  }}
                  title={selectedItem.pinned ? "Unpin" : "Pin"}
                >
                  <Pin className="w-3.5 h-3.5 stroke-[1.4]" />
                </button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => startEditItem(selectedItem)}
                >
                  <Edit3 className="w-3.5 h-3.5 stroke-[1.4]" />
                  Edit
                </Button>
                {confirmDeleteId === selectedItem.id ? (
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => void handleDeleteItem(selectedItem.id)}
                  >
                    Confirm Delete
                  </Button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(selectedItem.id)}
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

              {itemHistory && <div className="absolute z-30 right-5 top-20 w-[min(440px,90%)] max-h-[70%] overflow-auto border rounded p-3 space-y-2 shadow-xl" style={{background:"var(--bg-surface)",borderColor:"var(--rule-strong)"}}><div className="flex justify-between text-xs font-medium">Encrypted Vault history<button onClick={()=>setItemHistory(null)}><X className="w-3 h-3"/></button></div>{itemHistory.map((rev)=><div key={rev.id} className="border rounded p-2" style={{borderColor:"var(--rule)"}}><div className="flex justify-between"><span className="text-[10px]">{new Date(rev.item.updatedAt*1000).toLocaleString()}</span><button className="text-[10px] underline" onClick={async()=>{try{const restored=await vaultRestoreItemHistory(selectedItem.id,rev.id);setItems(prev=>prev.map(it=>it.id===restored.id?restored:it));setItemHistory(null);showToast("Vault version restored.");}catch(err){showToast(err instanceof Error?err.message:String(err));}}}>Restore</button></div><div className="text-xs font-medium">{rev.item.payload.title}</div><div className="text-[10px] text-[var(--ink-muted)] line-clamp-2">{rev.item.payload.notes}</div></div>)}</div>}
            </div>

            {/* LOGIN DETAIL */}
            {selectedItem.itemType === "login" && (
              <div className="space-y-3">
                {selectedItem.payload.username && (
                  <SecretFieldRow
                    label="Username"
                    value={selectedItem.payload.username}
                    onCopy={() =>
                      void handleCopySecret(
                        selectedItem.payload.username,
                        "Username"
                      )
                    }
                  />
                )}

                {selectedItem.payload.password && (
                  <SecretFieldRow
                    label="Password"
                    value={selectedItem.payload.password}
                    masked={!revealSecret}
                    onToggleReveal={() => setRevealSecret((v) => !v)}
                    onCopy={() =>
                      void handleCopySecret(
                        selectedItem.payload.password,
                        "Password"
                      )
                    }
                  />
                )}

                {selectedItem.payload.totpSecret && (
                  <div
                    className="p-3 border rounded-[2px] flex items-center justify-between gap-3"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--rule-strong)",
                    }}
                  >
                    <div className="space-y-1">
                      <div
                        className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em] flex items-center gap-1.5"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        <Clock className="w-3 h-3" />
                        <span>Authenticator 2FA (TOTP)</span>
                      </div>
                      {totp ? (
                        <div className="flex items-baseline gap-3">
                          <span
                            className="font-mono-tech text-[20px] tracking-[0.22em] font-medium"
                            style={{ color: "var(--accent)" }}
                          >
                            {totp.code.length === 6
                              ? `${totp.code.slice(0, 3)} ${totp.code.slice(3)}`
                              : totp.code}
                          </span>
                          <span
                            className="font-mono-tech text-[10.5px]"
                            style={{
                              color:
                                totp.remainingSeconds <= 5
                                  ? "#dc2626"
                                  : "var(--ink-muted)",
                            }}
                          >
                            {totp.remainingSeconds}s
                          </span>
                        </div>
                      ) : (
                        <span
                          className="text-[11.5px]"
                          style={{ color: "#dc2626" }}
                        >
                          {totpError || "Invalid TOTP secret"}
                        </span>
                      )}
                      {totp && (
                        <div
                          className="w-40 h-1 rounded-[1px] overflow-hidden"
                          style={{ backgroundColor: "var(--rule)" }}
                        >
                          <div
                            className="h-full transition-all duration-500"
                            style={{
                              width: `${(totp.remainingSeconds / totp.period) * 100}%`,
                              backgroundColor:
                                totp.remainingSeconds <= 5
                                  ? "#dc2626"
                                  : "var(--accent)",
                            }}
                          />
                        </div>
                      )}
                    </div>
                    {totp && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void handleCopySecret(totp.code, "TOTP code")}
                      >
                        <Copy className="w-3 h-3 stroke-[1.4]" />
                        Copy Code
                      </Button>
                    )}
                  </div>
                )}

                <VaultRecoveryViewer
                  itemId={selectedItem.id}
                  recoveryKey={selectedItem.payload.recoveryKey ?? ""}
                  recoveryCodes={selectedItem.payload.recoveryCodes ?? []}
                  togglingIdx={togglingRecoveryIdx}
                  onToggleCodeUsed={(idx) =>
                    void handleToggleRecoveryCodeUsed(selectedItem, idx)
                  }
                  onCopySecret={(val, label) =>
                    void handleCopySecret(val, label)
                  }
                />

                {selectedItem.payload.urls.length > 0 && (
                  <div
                    className="p-3 border rounded-[2px] space-y-1.5"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--rule)",
                    }}
                  >
                    <div
                      className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      Websites
                    </div>
                    {selectedItem.payload.urls.map((u, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-2 text-[12px]"
                      >
                        <span
                          className="flex items-center gap-1.5 font-mono-tech text-[11.5px] truncate"
                          style={{ color: "var(--ink-secondary)" }}
                        >
                          <Globe className="w-3 h-3 shrink-0" />
                          <span className="truncate">{u}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopySecret(u, "URL")}
                          className="p-1 rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* API KEY / .ENV DETAIL */}
            {selectedItem.itemType === "api_key" && (
              <div className="space-y-3">
                {selectedItem.payload.provider && (
                  <SecretFieldRow
                    label="Provider"
                    value={selectedItem.payload.provider}
                    onCopy={() =>
                      void handleCopySecret(
                        selectedItem.payload.provider,
                        "Provider"
                      )
                    }
                  />
                )}
                {selectedItem.payload.apiKey && (
                  <SecretFieldRow
                    label="API Key / Token"
                    value={selectedItem.payload.apiKey}
                    masked={!revealSecret}
                    onToggleReveal={() => setRevealSecret((v) => !v)}
                    onCopy={() =>
                      void handleCopySecret(
                        selectedItem.payload.apiKey,
                        "API Key"
                      )
                    }
                  />
                )}
                {selectedItem.payload.envEntries.length > 0 && (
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
                        Environment Variables (
                        {selectedItem.payload.envEntries.length})
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const envBlock = selectedItem.payload.envEntries
                            .map((e) => `${e.key}=${e.value}`)
                            .join("\n");
                          void handleCopySecret(envBlock, ".env block");
                        }}
                      >
                        <Copy className="w-3 h-3" />
                        Copy as .env
                      </Button>
                    </div>
                    <div
                      className="divide-y"
                      style={{ borderColor: "var(--rule)" }}
                    >
                      {selectedItem.payload.envEntries.map((env, idx) => {
                        const shown = Boolean(revealedEnvIdx[idx]);
                        return (
                          <div
                            key={idx}
                            className="px-3 py-2 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0 flex-1 font-mono-tech text-[11.5px]">
                              <span style={{ color: "var(--accent)" }}>
                                {env.key}
                              </span>
                              <span style={{ color: "var(--ink-faint)" }}>
                                =
                              </span>
                              <span
                                className="break-all"
                                style={{ color: "var(--ink-primary)" }}
                              >
                                {shown ? env.value : "••••••••••••"}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setRevealedEnvIdx((prev) => ({
                                    ...prev,
                                    [idx]: !prev[idx],
                                  }))
                                }
                                className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                                style={{ color: "var(--ink-muted)" }}
                              >
                                {shown ? (
                                  <EyeOff className="w-3 h-3" />
                                ) : (
                                  <Eye className="w-3 h-3" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopySecret(env.value, env.key)
                                }
                                className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                                style={{ color: "var(--ink-muted)" }}
                              >
                                <Copy className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* RECOVERY KEY DETAIL */}
            {selectedItem.itemType === "recovery_key" && (
              <div className="space-y-3">
                {selectedItem.payload.provider && (
                  <SecretFieldRow
                    label="Platform / Service"
                    value={selectedItem.payload.provider}
                    onCopy={() =>
                      void handleCopySecret(
                        selectedItem.payload.provider,
                        "Platform"
                      )
                    }
                  />
                )}
                {selectedItem.payload.registeredEmail && (
                  <SecretFieldRow
                    label="Account / Identifier"
                    value={selectedItem.payload.registeredEmail}
                    onCopy={() =>
                      void handleCopySecret(
                        selectedItem.payload.registeredEmail,
                        "Account"
                      )
                    }
                  />
                )}
                <VaultRecoveryViewer
                  itemId={selectedItem.id}
                  recoveryKey={selectedItem.payload.recoveryKey ?? ""}
                  recoveryCodes={selectedItem.payload.recoveryCodes ?? []}
                  togglingIdx={togglingRecoveryIdx}
                  onToggleCodeUsed={(idx) =>
                    void handleToggleRecoveryCodeUsed(selectedItem, idx)
                  }
                  onCopySecret={(val, label) =>
                    void handleCopySecret(val, label)
                  }
                />
              </div>
            )}

            {/* LICENSE DETAIL */}
            {selectedItem.itemType === "license" && (
              <div className="space-y-3">
                {selectedItem.payload.licenseKey && (
                  <SecretFieldRow
                    label="License Key"
                    value={selectedItem.payload.licenseKey}
                    masked={!revealSecret}
                    onToggleReveal={() => setRevealSecret((v) => !v)}
                    onCopy={() =>
                      void handleCopySecret(
                        selectedItem.payload.licenseKey,
                        "License Key"
                      )
                    }
                  />
                )}
                {selectedItem.payload.registeredEmail && (
                  <SecretFieldRow
                    label="Registered Email"
                    value={selectedItem.payload.registeredEmail}
                    onCopy={() =>
                      void handleCopySecret(
                        selectedItem.payload.registeredEmail,
                        "Email"
                      )
                    }
                  />
                )}
                {selectedItem.payload.expiresAt && (
                  <SecretFieldRow
                    label="Expires / Renewal"
                    value={selectedItem.payload.expiresAt}
                    onCopy={() =>
                      void handleCopySecret(
                        selectedItem.payload.expiresAt,
                        "Expiry"
                      )
                    }
                  />
                )}
              </div>
            )}

            {/* ENCRYPTED FILE DETAIL */}
            {selectedItem.itemType === "file" && (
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
                        {selectedItem.payload.fileName}
                      </div>
                      <div
                        className="font-mono-tech text-[10px] mt-0.5 flex flex-wrap items-center gap-2"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        <span>
                          {formatBytes(selectedItem.payload.originalSizeBytes)}
                        </span>
                        {selectedItem.payload.fileExt && (
                          <span className="uppercase">
                            .{selectedItem.payload.fileExt}
                          </span>
                        )}
                        {selectedItem.payload.sha256 && (
                          <span title={selectedItem.payload.sha256}>
                            SHA256 {selectedItem.payload.sha256.slice(0, 12)}…
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => void handleExportDecryptedFile(selectedItem)}
                  >
                    <Download className="w-3.5 h-3.5 stroke-[1.4]" />
                    Export Decrypted…
                  </Button>
                </div>

                {/* In-memory decrypted preview */}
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
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setEditingFileText(false);
                                setFileTextDraft(filePreview.textContent ?? "");
                              }}
                            >
                              Cancel
                            </Button>
                            <Button
                              variant="primary"
                              size="sm"
                              disabled={savingFileText}
                              onClick={() => void handleSaveEditedFileText()}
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
                                void handleCopySecret(
                                  filePreview.textContent ?? "",
                                  selectedItem.payload.fileName
                                )
                              }
                            >
                              <Copy className="w-3 h-3" />
                              Copy
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setFileTextDraft(filePreview.textContent ?? "");
                                setEditingFileText(true);
                              }}
                            >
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
                        onChange={(e) => setFileTextDraft(e.target.value)}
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
                      alt={selectedItem.payload.fileName}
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
                    <p
                      className="text-[12px]"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      Binary encrypted file stored safely in{" "}
                      <code className="font-mono-tech text-[11px]">
                        .aterves/vault_files/
                      </code>
                      .
                    </p>
                    <p
                      className="text-[11px]"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      Use &ldquo;Export Decrypted…&rdquo; above whenever you
                      need a decrypted copy.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* NOTES SECTION */}
            {selectedItem.payload.notes && (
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
                    {selectedItem.itemType === "note"
                      ? "Encrypted Note"
                      : "Notes"}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopySecret(selectedItem.payload.notes, "Note")
                    }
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
                  {selectedItem.payload.notes}
                </pre>
              </div>
            )}

            {/* TAGS & TIMESTAMPS */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap gap-1.5">
                {selectedItem.payload.tags.map((tag) => (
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
                Updated{" "}
                {new Date(selectedItem.updatedAt * 1000).toLocaleString()}
              </span>
            </div>
          </div>
        ) : (
          /* -------------------- EMPTY SELECTION STATE -------------------- */
          <div className="h-full flex flex-col items-center justify-center text-center max-w-[420px] mx-auto space-y-3">
            <div
              className="w-11 h-11 rounded-[2px] border flex items-center justify-center"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-surface)",
                color: "var(--accent)",
              }}
            >
              <ShieldCheck className="w-5 h-5 stroke-[1.3]" />
            </div>
            <h3
              className="aterves-title text-[15px]"
              style={{ color: "var(--ink-primary)" }}
            >
              Vault Unlocked
            </h3>
            <p
              className="text-[12px] leading-relaxed"
              style={{ color: "var(--ink-muted)" }}
            >
              Select an item to inspect or create a new encrypted login, API
              secret, recovery key, note, license, or locked file. Secrets
              copied from Vault bypass Windows Win+V history and auto-clear
              automatically.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => startCreateItem("login")}
              >
                <KeyRound className="w-3.5 h-3.5 stroke-[1.35]" />
                New Login
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => startCreateItem("api_key")}
              >
                <Terminal className="w-3.5 h-3.5 stroke-[1.35]" />
                New API / .env
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => startCreateItem("recovery_key")}
              >
                <FileKey2 className="w-3.5 h-3.5 stroke-[1.35]" />
                New Recovery Key
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleImportFilesFromDisk()}
              >
                <Upload className="w-3.5 h-3.5 stroke-[1.35]" />
                Encrypt File
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setNewTextFileOpen(true)}
              >
                <FilePlus2 className="w-3.5 h-3.5 stroke-[1.35]" />
                New Text File
              </Button>
            </div>
          </div>
        )}
      </main>

      {/* Modals */}
      <PasswordGeneratorModal
        open={genOpen}
        onClose={() => {
          setGenOpen(false);
          setGenApplyTarget(null);
        }}
        onUseValue={
          genApplyTarget
            ? (val) => {
                setDraftPayload((prev) => ({
                  ...prev,
                  [genApplyTarget]: val,
                }));
              }
            : undefined
        }
        onToast={showToast}
      />

      <VaultSecurityModal
        open={securityOpen}
        status={status}
        onClose={() => setSecurityOpen(false)}
        onStatusUpdated={syncStatus}
        onWiped={(next) => {
          syncStatus(next);
          showToast("Vault permanently wiped.");
        }}
        onToast={showToast}
      />

      <NewVaultTextFileModal
        open={newTextFileOpen}
        workspaceId={activeWorkspaceId}
        folders={folders}
        defaultFolderId={activeFolderId}
        onClose={() => setNewTextFileOpen(false)}
        onCreated={async (created) => {
          await refreshItems();
          const fresh = await vaultGetStatus();
          syncStatus(fresh);
          setSelectedId(created.id);
          setEditing(false);
          showToast(`Encrypted file "${created.payload.fileName}" created.`);
        }}
        onToast={showToast}
      />

      <VaultImportPasswordsModal
        open={importPasswordsOpen}
        folders={folders}
        workspaceId={scopeCurrentWs ? activeWorkspaceId : ""}
        onClose={() => setImportPasswordsOpen(false)}
        onImported={async (result) => {
          await refreshItems();
          const fresh = await vaultGetStatus();
          syncStatus(fresh);
          const parts: string[] = [];
          if (result.importedCount > 0) parts.push(`${result.importedCount} imported`);
          if (result.updatedCount > 0) parts.push(`${result.updatedCount} updated`);
          if (result.skippedCount > 0) parts.push(`${result.skippedCount} skipped`);
          if (result.createdFoldersCount > 0) {
            parts.push(`${result.createdFoldersCount} folder${result.createdFoldersCount === 1 ? "" : "s"} created`);
          }
          showToast(parts.length > 0 ? `Import complete: ${parts.join(", ")}.` : "Import complete.");
        }}
        onToast={showToast}
      />
    </div>
  );
}

// ============================================================================
// Reusable Masked Secret Field Row
// ============================================================================

function SecretFieldRow({
  label,
  value,
  masked = false,
  onToggleReveal,
  onCopy,
}: {
  label: string;
  value: string;
  masked?: boolean;
  onToggleReveal?: () => void;
  onCopy: () => void;
}) {
  return (
    <div
      className="p-3 border rounded-[2px] flex items-center justify-between gap-3"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--rule)",
      }}
    >
      <div className="min-w-0 flex-1">
        <div
          className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
          style={{ color: "var(--ink-faint)" }}
        >
          {label}
        </div>
        <div
          className="font-mono-tech text-[12.5px] mt-0.5 break-all"
          style={{ color: "var(--ink-primary)" }}
        >
          {masked ? "••••••••••••••••" : value}
        </div>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {onToggleReveal && (
          <button
            type="button"
            onClick={onToggleReveal}
            className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            title={masked ? "Reveal" : "Hide"}
          >
            {masked ? (
              <Eye className="w-3.5 h-3.5 stroke-[1.4]" />
            ) : (
              <EyeOff className="w-3.5 h-3.5 stroke-[1.4]" />
            )}
          </button>
        )}
        <button
          type="button"
          onClick={onCopy}
          className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ color: "var(--ink-secondary)" }}
          title={`Copy ${label}`}
        >
          <Copy className="w-3.5 h-3.5 stroke-[1.4]" />
        </button>
      </div>
    </div>
  );
}
