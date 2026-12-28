import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { selectFileNameStem } from "../../core/formatting";
import { resolveEditorModule } from "../../core/registry";
import type {
  DragSourceKind,
  DragState,
  FileClipboardState,
  LibraryBucket,
  WorkspaceItem,
} from "../../core/types";
import type { FileConflictChoice } from "../../core/components/FileConflictModal";
import {
  compareExplorerItems,
  getIconGridConfig,
  isIconGridView,
} from "../../core/components/ExplorerCommandStrip";
import { useExplorerDisplayPrefs } from "../../core/hooks/useExplorerDisplayPrefs";
import { useMarqueeSelect } from "../../core/hooks/useMarqueeSelect";
import { useMultiSelect } from "../../core/hooks/useMultiSelect";
import { useVirtualGrid } from "../../core/hooks/useVirtualGrid";
import type { DragStartMeta } from "../../core/hooks/useDragAndDrop";
import { openWithDefault } from "../explorer/api";
import {
  createPcFile,
  createPcFolder,
  listPcDirectory,
  listPcOverview,
  pinPcFolder,
  renamePcItem,
  transferPathToPcDir,
  transferPcToLibrary,
  transferPcToWorkspace,
  trashPcItems,
  unpinPcFolder,
  type PcConflictStrategy,
  type PcDirectorySnapshot,
  type PcEntry,
  type PcOverview,
} from "./api";
import { toPseudoWorkspaceItem, type PendingConflictPrompt } from "./helpers";

export interface UseThisPcControllerOptions {
  revision: number;
  activeWorkspaceId: string;
  activeWorkspaceName: string;
  activeRelDir: string;
  fileClipboard: FileClipboardState | null;
  onCopyItemsToClipboard: (
    items: WorkspaceItem[],
    mode: "copy" | "cut",
    sourceMeta?: { sourceKind: DragSourceKind; sourceBucket?: LibraryBucket }
  ) => void;
  onClearFileClipboard: () => void;
  dragState: DragState | null;
  onStartDrag: (
    item: WorkspaceItem,
    e: React.PointerEvent,
    draggedItems?: WorkspaceItem[],
    meta?: DragStartMeta
  ) => void;
  onWorkspaceMutated: () => Promise<void>;
  onLibraryMutated: () => void;
  onOpenInAterves: (item: WorkspaceItem) => void;
  onDossierSelectionChange?: (item: WorkspaceItem | null) => void;
  isActive: boolean;
}

export function useThisPcController({
  revision,
  activeWorkspaceId,
  activeWorkspaceName,
  activeRelDir,
  fileClipboard,
  onCopyItemsToClipboard,
  onClearFileClipboard,
  dragState,
  onStartDrag,
  onWorkspaceMutated,
  onLibraryMutated,
  onOpenInAterves,
  onDossierSelectionChange,
  isActive,
}: UseThisPcControllerOptions) {
  const [overview, setOverview] = useState<PcOverview | null>(null);
  const [currentPath, setCurrentPath] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<PcDirectorySnapshot | null>(null);
  const [history, setHistory] = useState<(string | null)[]>([null]);
  const [historyIdx, setHistoryIdx] = useState(0);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [copiedPath, setCopiedPath] = useState(false);

  const [query, setQuery] = useState("");
  const display = useExplorerDisplayPrefs("this-pc");
  const [showHidden, setShowHidden] = useState(false);

  const [editingAddress, setEditingAddress] = useState(false);
  const [addressDraft, setAddressDraft] = useState("");
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [newFileModalOpen, setNewFileModalOpen] = useState(false);
  const [batchRenameEntries, setBatchRenameEntries] = useState<PcEntry[] | null>(null);
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [libMenuOpen, setLibMenuOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    entry: PcEntry | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [conflictPrompt, setConflictPrompt] = useState<PendingConflictPrompt | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const addressInputRef = useRef<HTMLInputElement>(null);
  const libMenuRef = useRef<HTMLDivElement>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const lastRenameSelectedRef = useRef<string | null>(null);
  const selection = useMultiSelect<string>();

  useEffect(() => {
    if (!renamingPath) lastRenameSelectedRef.current = null;
  }, [renamingPath]);

  const attachRenameRef = useCallback(
    (entry: PcEntry) => (el: HTMLInputElement | null) => {
      if (el && lastRenameSelectedRef.current !== entry.path) {
        lastRenameSelectedRef.current = entry.path;
        selectFileNameStem(el, entry.name, entry.isDir);
      }
    },
    []
  );

  const flashNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setStatusNotice(null), 3200);
  }, []);

  useEffect(() => () => {
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
  }, []);

  useEffect(() => {
    if (!libMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!libMenuRef.current?.contains(e.target as Node)) setLibMenuOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [libMenuOpen]);

  const loadCurrent = useCallback(async (targetPath: string | null, hiddenFlag: boolean) => {
    setLoading(true);
    setErrorMsg(null);
    setConfirmTrash(false);
    setLibMenuOpen(false);
    try {
      if (!targetPath) {
        setOverview(await listPcOverview());
        setSnapshot(null);
      } else {
        setSnapshot(await listPcDirectory(targetPath, hiddenFlag));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void listPcOverview().then(setOverview).catch((err) =>
      setErrorMsg(err instanceof Error ? err.message : String(err))
    );
  }, []);

  useEffect(() => {
    void loadCurrent(currentPath, showHidden);
  }, [currentPath, showHidden, revision, loadCurrent]);

  const navigateTo = useCallback(
    (nextPath: string | null) => {
      const trimmed = nextPath?.trim() || null;
      setCurrentPath(trimmed);
      setQuery("");
      setEditingAddress(false);
      setCreatingFolder(false);
      setRenamingPath(null);
      setConfirmTrash(false);
      selection.clearSelection();
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIdx + 1);
        if (sliced[sliced.length - 1] === trimmed) return sliced;
        const next = [...sliced, trimmed].slice(-40);
        setHistoryIdx(next.length - 1);
        return next;
      });
    },
    [historyIdx, selection]
  );

  const goBack = useCallback(() => {
    if (historyIdx <= 0) return;
    const nextIdx = historyIdx - 1;
    setHistoryIdx(nextIdx);
    setCurrentPath(history[nextIdx]);
    setQuery("");
    setEditingAddress(false);
    selection.clearSelection();
  }, [history, historyIdx, selection]);

  const goForward = useCallback(() => {
    if (historyIdx >= history.length - 1) return;
    const nextIdx = historyIdx + 1;
    setHistoryIdx(nextIdx);
    setCurrentPath(history[nextIdx]);
    setQuery("");
    setEditingAddress(false);
    selection.clearSelection();
  }, [history, historyIdx, selection]);

  const goUp = useCallback(() => {
    if (!currentPath) return;
    navigateTo(snapshot?.parentPath ?? null);
  }, [currentPath, snapshot?.parentPath, navigateTo]);

  const items = snapshot?.items ?? [];
  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = items.filter((it) => {
      if (display.categoryFilter !== "all" && display.categoryFilter !== "tagged" && it.category !== display.categoryFilter) {
        return false;
      }
      return !q || it.name.toLowerCase().includes(q) || it.ext.toLowerCase().includes(q);
    });
    return [...matched].sort((a, b) => compareExplorerItems(a, b, display.sortBy, display.sortDir));
  }, [items, query, display.categoryFilter, display.sortBy, display.sortDir]);

  const isIconGrid = isIconGridView(display.viewMode);
  const gridConfig = getIconGridConfig(display.viewMode);
  const isFiltered = display.categoryFilter !== "all" || query.trim() !== "";
  const orderedPaths = useMemo(() => filteredItems.map((it) => it.path), [filteredItems]);
  const selectedItems = useMemo(
    () => items.filter((it) => selection.selectedSet.has(it.path)),
    [items, selection.selectedSet]
  );

  const onDossierSelectionChangeRef = useRef(onDossierSelectionChange);
  onDossierSelectionChangeRef.current = onDossierSelectionChange;
  useEffect(() => {
    if (!isActive) return;
    onDossierSelectionChangeRef.current?.(
      selectedItems.length > 0 ? toPseudoWorkspaceItem(selectedItems[selectedItems.length - 1]) : null
    );
  }, [selectedItems, isActive]);

  useEffect(() => {
    const valid = new Set(items.map((it) => it.path));
    if (selection.selectedKeys.some((k) => !valid.has(k))) {
      selection.setSelection(selection.selectedKeys.filter((k) => valid.has(k)));
    }
  }, [items, selection]);

  const isCurrentPinned = useMemo(() => {
    if (!currentPath || !overview) return false;
    const norm = currentPath.replace(/[\\/]+$/, "").toLowerCase();
    return overview.pinnedFolders.some((p) => p.path.replace(/[\\/]+$/, "").toLowerCase() === norm);
  }, [currentPath, overview]);

  const handleTogglePinCurrent = useCallback(async () => {
    if (!currentPath) return;
    try {
      const nextPins = isCurrentPinned ? await unpinPcFolder(currentPath) : await pinPcFolder(currentPath);
      setOverview((prev) => (prev ? { ...prev, pinnedFolders: nextPins } : prev));
      flashNotice(isCurrentPinned ? "Unpinned folder" : "Pinned folder to This PC");
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : String(err));
    }
  }, [currentPath, isCurrentPinned, flashNotice]);

  const handleUnpin = useCallback(async (path: string) => {
    try {
      const nextPins = await unpinPcFolder(path);
      setOverview((prev) => (prev ? { ...prev, pinnedFolders: nextPins } : prev));
      flashNotice("Removed pinned folder");
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : String(err));
    }
  }, [flashNotice]);

  const openEntry = useCallback(
    (entry: PcEntry) => {
      if (entry.isDir) {
        navigateTo(entry.path);
        return;
      }
      const pseudo = toPseudoWorkspaceItem(entry);
      if (resolveEditorModule(pseudo)) onOpenInAterves(pseudo);
      else void openWithDefault(entry.path);
    },
    [navigateTo, onOpenInAterves]
  );

  const askConflictDecision = useCallback(
    (existingName: string, suggestedName: string, remainingCount: number, destLabel?: string) =>
      new Promise<{ choice: FileConflictChoice; applyToAll: boolean } | null>((resolve) => {
        setConflictPrompt({ existingName, suggestedName, targetLabel: destLabel, remainingCount, resolve });
      }),
    []
  );

  const handleTransferToWorkspace = useCallback(
    async (targets: PcEntry[], copyMode: boolean) => {
      if (!activeWorkspaceId || targets.length === 0 || busy) return;
      setBusy(true);
      let appliedStrategy: FileConflictChoice | null = null;
      let okCount = 0;
      let skippedCount = 0;
      let cancelled = false;
      try {
        for (let idx = 0; idx < targets.length; idx += 1) {
          const item = targets[idx];
          if (appliedStrategy === "skip") { skippedCount += 1; continue; }
          const initialStrategy: PcConflictStrategy =
            appliedStrategy === "replace" ? "replace" : appliedStrategy === "rename" ? "rename" : "ask";
          let res = await transferPcToWorkspace(item.path, activeWorkspaceId, activeRelDir, copyMode, initialStrategy);
          if (res.status === "conflict") {
            const decision = await askConflictDecision(res.existingName || item.name, res.suggestedName || item.name, targets.length - idx - 1);
            if (!decision) { cancelled = true; break; }
            if (decision.applyToAll) appliedStrategy = decision.choice;
            if (decision.choice === "skip") { skippedCount += 1; continue; }
            res = await transferPcToWorkspace(item.path, activeWorkspaceId, activeRelDir, copyMode, decision.choice);
          }
          if (res.status === "ok") okCount += 1;
        }
        if (okCount > 0) {
          await onWorkspaceMutated();
          if (!copyMode) { selection.clearSelection(); await loadCurrent(currentPath, showHidden); }
        }
        const verb = copyMode ? "Copied" : "Moved";
        if (okCount > 0) {
          flashNotice(`${verb} ${okCount} item${okCount > 1 ? "s" : ""} → ${activeWorkspaceName}${skippedCount > 0 ? ` · ${skippedCount} skipped` : ""}${cancelled ? " · stopped" : ""}`);
        } else if (skippedCount > 0) {
          flashNotice(`Skipped ${skippedCount} conflicting item${skippedCount > 1 ? "s" : ""}`);
        }
      } catch (err) {
        flashNotice(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    },
    [activeWorkspaceId, activeRelDir, activeWorkspaceName, askConflictDecision, busy, currentPath, flashNotice, loadCurrent, onWorkspaceMutated, selection, showHidden]
  );

  const handleTransferToLibrary = useCallback(
    async (targets: PcEntry[], explicitBucket: LibraryBucket | null, copyMode = false) => {
      if (targets.length === 0 || busy) return;
      setBusy(true);
      setLibMenuOpen(false);
      let okCount = 0;
      const errors: string[] = [];
      try {
        for (const item of targets) {
          try { await transferPcToLibrary(item.path, explicitBucket, copyMode); okCount += 1; }
          catch (err) { errors.push(`${item.name}: ${err instanceof Error ? err.message : String(err)}`); }
        }
        if (okCount > 0) {
          onLibraryMutated();
          if (!copyMode) { selection.clearSelection(); await loadCurrent(currentPath, showHidden); }
        }
        if (okCount > 0 && errors.length === 0) {
          flashNotice(`${copyMode ? "Copied" : "Moved"} ${okCount} item${okCount > 1 ? "s" : ""} → ${explicitBucket ? `Library/${explicitBucket}` : "Shared Library"}`);
        } else if (okCount > 0) {
          flashNotice(`Moved ${okCount} to Library · ${errors.length} skipped (unsupported format)`);
        } else if (errors.length > 0) {
          flashNotice(errors[0]);
        }
      } finally {
        setBusy(false);
      }
    },
    [busy, currentPath, flashNotice, loadCurrent, onLibraryMutated, selection, showHidden]
  );

  const cutPathSet = useMemo(
    () => fileClipboard?.mode === "cut" ? new Set(fileClipboard.items.map((it) => it.path.replace(/\//g, "\\").toLowerCase())) : new Set<string>(),
    [fileClipboard]
  );
  const draggedPathSet = useMemo(
    () => new Set((dragState?.items ?? []).map((it) => it.path.replace(/\//g, "\\").toLowerCase())),
    [dragState]
  );
  const isEntryCut = (e: PcEntry) => cutPathSet.has(e.path.replace(/\//g, "\\").toLowerCase());
  const isEntryDragged = (e: PcEntry) => draggedPathSet.has(e.path.replace(/\//g, "\\").toLowerCase());
  const isFolderDropTarget = (e: PcEntry) =>
    e.isDir && dragState?.dropKind === "pc-folder" && dragState.dropRelDir?.replace(/\//g, "\\").toLowerCase() === e.path.replace(/\//g, "\\").toLowerCase();

  const vGrid = useVirtualGrid({
    containerRef,
    itemCount: currentPath ? filteredItems.length : 0,
    viewMode: display.viewMode,
    topOffset: display.viewMode === "details" ? 28 : 0,
  });
  const visibleItems = useMemo(() => filteredItems.slice(vGrid.startIndex, vGrid.endIndex), [filteredItems, vGrid.startIndex, vGrid.endIndex]);
  const marquee = useMarqueeSelect<string>({
    containerRef,
    selectedKeys: selection.selectedKeys,
    anchorKey: selection.anchorKey,
    onSelectKeys: selection.setSelection,
    virtualHitTest: vGrid.virtualized
      ? (rect) => vGrid.getHitIndicesForViewportRect(rect).map((i) => filteredItems[i]?.path).filter((k): k is string => Boolean(k))
      : undefined,
    enabled: Boolean(currentPath) && !renamingPath && !conflictPrompt && !newFileModalOpen && !batchRenameEntries,
  });

  const handleCopyCurrentPath = useCallback(() => {
    if (!currentPath) return;
    void navigator.clipboard?.writeText(currentPath);
    setCopiedPath(true);
    flashNotice("Copied folder path");
    window.setTimeout(() => setCopiedPath(false), 1400);
  }, [currentPath, flashNotice]);

  const handleCreateFolder = useCallback(async () => {
    if (!currentPath || !newFolderName.trim()) return;
    const clean = newFolderName.trim();
    setBusy(true);
    try {
      await createPcFolder(currentPath, clean);
      setCreatingFolder(false);
      setNewFolderName("");
      await loadCurrent(currentPath, showHidden);
      flashNotice(`Created folder "${clean}"`);
    } catch (err) { flashNotice(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }, [currentPath, newFolderName, loadCurrent, showHidden, flashNotice]);

  const handleCreateFile = useCallback(async (filename: string) => {
    if (!currentPath) return;
    setBusy(true);
    try {
      await createPcFile(currentPath, filename);
      await loadCurrent(currentPath, showHidden);
      flashNotice(`Created file "${filename}"`);
    } catch (err) { flashNotice(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }, [currentPath, loadCurrent, showHidden, flashNotice]);

  const handleCommitRename = useCallback(async () => {
    if (!renamingPath) return;
    const clean = renameDraft.trim();
    if (!clean) { setRenamingPath(null); return; }
    setBusy(true);
    try {
      await renamePcItem(renamingPath, clean);
      setRenamingPath(null);
      setRenameDraft("");
      await loadCurrent(currentPath, showHidden);
      flashNotice(`Renamed to "${clean}"`);
    } catch (err) { flashNotice(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }, [renamingPath, renameDraft, currentPath, showHidden, loadCurrent, flashNotice]);

  const handleCopyOrCutSelected = useCallback((targets: PcEntry[], mode: "copy" | "cut") => {
    if (targets.length === 0) return;
    onCopyItemsToClipboard(targets.map(toPseudoWorkspaceItem), mode, { sourceKind: "this-pc" });
    flashNotice(`${mode === "cut" ? "Cut" : "Copied"} ${targets.length} item${targets.length > 1 ? "s" : ""}`);
  }, [flashNotice, onCopyItemsToClipboard]);

  const handlePasteClipboard = useCallback(async () => {
    if (!currentPath || !fileClipboard || fileClipboard.items.length === 0 || busy) return;
    setBusy(true);
    const copyMode = fileClipboard.mode === "copy";
    const sourceKind = fileClipboard.sourceKind;
    let appliedStrategy: FileConflictChoice | null = null;
    let okCount = 0;
    let skippedCount = 0;
    const errors: string[] = [];
    try {
      for (let idx = 0; idx < fileClipboard.items.length; idx += 1) {
        const src = fileClipboard.items[idx];
        if (appliedStrategy === "skip") { skippedCount += 1; continue; }
        const initialStrategy: PcConflictStrategy =
          appliedStrategy === "replace" ? "replace" : appliedStrategy === "rename" ? "rename" : "ask";
        try {
          let res = await transferPathToPcDir(src.path, currentPath, copyMode, initialStrategy);
          if (res.status === "conflict") {
            const decision = await askConflictDecision(res.existingName || src.name, res.suggestedName || src.name, fileClipboard.items.length - idx - 1, currentPath);
            if (!decision) break;
            if (decision.applyToAll) appliedStrategy = decision.choice;
            if (decision.choice === "skip") { skippedCount += 1; continue; }
            res = await transferPathToPcDir(src.path, currentPath, copyMode, decision.choice);
          }
          if (res.status === "ok") okCount += 1;
        } catch (err) { errors.push(`${src.name}: ${err instanceof Error ? err.message : String(err)}`); }
      }
      if (okCount > 0) {
        if (!copyMode) onClearFileClipboard();
        await loadCurrent(currentPath, showHidden);
        if (sourceKind === "workspace") await onWorkspaceMutated();
        if (sourceKind === "library") onLibraryMutated();
      }
      if (errors.length > 0) flashNotice(`${copyMode ? "Copied" : "Moved"} ${okCount} · ${errors[0]}`);
      else if (okCount > 0) flashNotice(`${copyMode ? "Copied" : "Moved"} ${okCount} item${okCount > 1 ? "s" : ""}${skippedCount > 0 ? ` · ${skippedCount} skipped` : ""}`);
      else if (skippedCount > 0) flashNotice(`Skipped ${skippedCount} conflicting item${skippedCount > 1 ? "s" : ""}`);
    } finally { setBusy(false); }
  }, [askConflictDecision, busy, currentPath, fileClipboard, flashNotice, loadCurrent, onClearFileClipboard, onLibraryMutated, onWorkspaceMutated, showHidden]);

  const handleTrashSelected = useCallback(async () => {
    if (selectedItems.length === 0 || busy) return;
    setBusy(true);
    setConfirmTrash(false);
    try {
      const res = await trashPcItems(selectedItems.map((it) => it.path));
      selection.clearSelection();
      await loadCurrent(currentPath, showHidden);
      if (res.errors.length > 0) flashNotice(`Sent ${res.okCount} to Recycle Bin · ${res.errors[0]}`);
      else if (res.okCount > 0) flashNotice(`Sent ${res.okCount} item${res.okCount > 1 ? "s" : ""} to Windows Recycle Bin`);
    } catch (err) { flashNotice(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }, [selectedItems, busy, selection, loadCurrent, currentPath, showHidden, flashNotice]);

  const handleEntryPointerDown = (e: React.PointerEvent, entry: PcEntry) => {
    if (e.button !== 0 || renamingPath === entry.path) return;
    const targets = selection.selectedSet.has(entry.path) ? items.filter((it) => selection.selectedSet.has(it.path)) : [entry];
    onStartDrag(toPseudoWorkspaceItem(entry), e, targets.map(toPseudoWorkspaceItem), { sourceKind: "this-pc" });
  };

  const handleEntryContextMenu = (e: React.MouseEvent, entry: PcEntry) => {
    e.preventDefault();
    e.stopPropagation();
    if (!selection.selectedSet.has(entry.path)) selection.selectOne(entry.path);
    setContextMenu({ x: e.clientX, y: e.clientY, entry });
  };

  return {
    overview, currentPath, snapshot, history, historyIdx, loading, errorMsg, setErrorMsg,
    statusNotice, setStatusNotice, copiedPath, query, setQuery, display, showHidden, setShowHidden,
    editingAddress, setEditingAddress, addressDraft, setAddressDraft, creatingFolder, setCreatingFolder,
    newFolderName, setNewFolderName, newFileModalOpen, setNewFileModalOpen, batchRenameEntries,
    setBatchRenameEntries, renamingPath, setRenamingPath, renameDraft, setRenameDraft,
    confirmTrash, setConfirmTrash, libMenuOpen, setLibMenuOpen, contextMenu, setContextMenu,
    busy, conflictPrompt, setConflictPrompt, containerRef, addressInputRef, libMenuRef,
    selection, attachRenameRef, flashNotice, loadCurrent, navigateTo, goBack, goForward, goUp,
    items, filteredItems, visibleItems, isIconGrid, gridConfig, isFiltered, orderedPaths,
    selectedItems, isCurrentPinned, handleTogglePinCurrent, handleUnpin, openEntry,
    handleTransferToWorkspace, handleTransferToLibrary, isEntryCut, isEntryDragged,
    isFolderDropTarget, vGrid, marquee, handleCopyCurrentPath, handleCreateFolder,
    handleCreateFile, handleCommitRename, handleCopyOrCutSelected, handlePasteClipboard,
    handleTrashSelected, handleEntryPointerDown, handleEntryContextMenu,
  };
}
