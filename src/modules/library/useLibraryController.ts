import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  DragSourceKind,
  DragState,
  FileClipboardState,
  LibraryBucket,
  LibraryItem,
  WorkspaceItem,
} from "../../core/types";
import { selectFileNameStem } from "../../core/formatting";
import { useMultiSelect } from "../../core/hooks/useMultiSelect";
import { useMarqueeSelect } from "../../core/hooks/useMarqueeSelect";
import { useVirtualGrid } from "../../core/hooks/useVirtualGrid";
import type { DragStartMeta } from "../../core/hooks/useDragAndDrop";
import { useExplorerDisplayPrefs } from "../../core/hooks/useExplorerDisplayPrefs";
import {
  compareExplorerItems,
  getIconGridConfig,
  isIconGridView,
} from "../../core/components/ExplorerCommandStrip";
import type { FileConflictChoice } from "../../core/components/FileConflictModal";
import { searchWorkspaceFiles, type WorkspaceSearchHit } from "../explorer/api";
import {
  createLibraryFile,
  createLibraryFolder,
  flickLibraryToAshtray,
  listLibraryBucket,
  renameLibraryItem,
  transferLibraryToWorkspace,
  transferPathToLibraryDir,
  type LibraryConflictStrategy,
} from "./api";
import {
  getBucketMeta,
  libraryItemToWorkspaceItem,
  type PendingConflictPrompt,
} from "./helpers";

export interface UseLibraryControllerOptions {
  bucket: LibraryBucket;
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
  onLibraryMutated: () => void;
  onWorkspaceMutated: () => Promise<void>;
  onThisPcMutated?: () => void;
  onOpenInAterves: (item: WorkspaceItem, siblings?: WorkspaceItem[]) => void;
  onDossierSelectionChange?: (item: WorkspaceItem | null) => void;
  isActive: boolean;
}

export function useLibraryController({
  bucket,
  revision,
  activeWorkspaceId,
  activeWorkspaceName,
  activeRelDir,
  fileClipboard,
  onCopyItemsToClipboard,
  onClearFileClipboard,
  dragState,
  onStartDrag,
  onLibraryMutated,
  onWorkspaceMutated,
  onThisPcMutated,
  onOpenInAterves,
  onDossierSelectionChange,
  isActive,
}: UseLibraryControllerOptions) {
  const meta = getBucketMeta(bucket);
  const [relDir, setRelDir] = useState("");
  const [currentDir, setCurrentDir] = useState("");
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [query, setQuery] = useState("");
  const [deepResults, setDeepResults] = useState<WorkspaceSearchHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const display = useExplorerDisplayPrefs(`library-${bucket}`);
  const [refreshing, setRefreshing] = useState(false);
  const [busyPaths, setBusyPaths] = useState<Set<string>>(new Set());
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [copiedPath, setCopiedPath] = useState(false);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [newFileModalOpen, setNewFileModalOpen] = useState(false);
  const [batchRenameItemsList, setBatchRenameItemsList] = useState<LibraryItem[] | null>(null);
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [conflictPrompt, setConflictPrompt] = useState<PendingConflictPrompt | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    item: LibraryItem | null;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const selection = useMultiSelect<string>();
  const noticeTimerRef = useRef<number | null>(null);
  const loadGenerationRef = useRef(0);
  const lastRenameSelectedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!renamingPath) lastRenameSelectedRef.current = null;
  }, [renamingPath]);

  const attachRenameRef = useCallback(
    (item: LibraryItem) => (el: HTMLInputElement | null) => {
      if (el && lastRenameSelectedRef.current !== item.relPath) {
        lastRenameSelectedRef.current = item.relPath;
        selectFileNameStem(el, item.name, item.isDir);
      }
    },
    []
  );

  const flashNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setStatusNotice((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  const loadBucket = useCallback(async () => {
    const generation = ++loadGenerationRef.current;
    setRefreshing(true);
    try {
      const snap = await listLibraryBucket(bucket, relDir);
      if (generation !== loadGenerationRef.current) return;
      setCurrentDir(snap.currentDir);
      setItems(snap.items);
    } catch (err) {
      if (generation !== loadGenerationRef.current) return;
      console.error("Failed to list library bucket:", err);
      if (relDir) setRelDir("");
    } finally {
      if (generation === loadGenerationRef.current) setRefreshing(false);
    }
  }, [bucket, relDir]);

  useEffect(() => {
    void loadBucket();
  }, [loadBucket, revision, refreshNonce]);

  useEffect(() => {
    if (containerRef.current) containerRef.current.scrollTop = 0;
  }, [display.categoryFilter, query, bucket]);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setDeepResults(null);
      setSearching(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSearching(true);
      void searchWorkspaceFiles({
        workspaceId: activeWorkspaceId,
        libraryBucket: bucket,
        rootPath: relDir,
        query: q,
        includeContent: true,
        limit: 60,
      })
        .then((hits) => {
          if (!cancelled) setDeepResults(hits);
        })
        .catch((err) => {
          console.error("Library search failed:", err);
          if (!cancelled) setDeepResults([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, activeWorkspaceId, bucket, relDir]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = items.filter((it) => {
      if (display.categoryFilter !== "all" && display.categoryFilter !== "tagged") {
        if (it.category !== display.categoryFilter) return false;
      }
      if (!q) return true;
      return it.name.toLowerCase().includes(q) || it.ext.toLowerCase().includes(q);
    });
    return [...matched].sort((a, b) => compareExplorerItems(a, b, display.sortBy, display.sortDir));
  }, [items, query, display.categoryFilter, display.sortBy, display.sortDir]);

  const isIconGrid = isIconGridView(display.viewMode);
  const gridConfig = getIconGridConfig(display.viewMode);
  const isFiltered = display.categoryFilter !== "all" || query.trim() !== "";
  const orderedKeys = useMemo(() => filtered.map((it) => it.relPath), [filtered]);
  const selectedItems = useMemo(
    () => items.filter((it) => selection.selectedSet.has(it.relPath)),
    [items, selection.selectedSet]
  );

  const onDossierSelectionChangeRef = useRef(onDossierSelectionChange);
  onDossierSelectionChangeRef.current = onDossierSelectionChange;
  useEffect(() => {
    if (!isActive) return;
    onDossierSelectionChangeRef.current?.(
      selectedItems.length > 0
        ? libraryItemToWorkspaceItem(selectedItems[selectedItems.length - 1])
        : null
    );
  }, [selectedItems, isActive]);

  const cutPathSet = useMemo(() => {
    if (fileClipboard?.mode !== "cut") return new Set<string>();
    return new Set(
      fileClipboard.items.map((it) => it.path.replace(/\//g, "\\").toLowerCase())
    );
  }, [fileClipboard]);

  const draggedPathSet = useMemo(
    () =>
      new Set(
        (dragState?.items ?? []).map((it) => it.path.replace(/\//g, "\\").toLowerCase())
      ),
    [dragState]
  );

  const isItemCut = (item: LibraryItem) =>
    cutPathSet.has(item.path.replace(/\//g, "\\").toLowerCase());
  const isItemDragged = (item: LibraryItem) =>
    draggedPathSet.has(item.path.replace(/\//g, "\\").toLowerCase());
  const isFolderDropTarget = (item: LibraryItem) =>
    item.isDir &&
    dragState?.dropKind === "library-folder" &&
    dragState.dropBucket === bucket &&
    dragState.dropRelDir === item.relPath;

  const vGrid = useVirtualGrid({
    containerRef,
    itemCount: filtered.length,
    viewMode: display.viewMode,
    topOffset: display.viewMode === "details" ? 28 : 0,
    extraRowHeight: display.viewMode === "details" ? 2 : 0,
  });

  const visibleItems = useMemo(
    () => filtered.slice(vGrid.startIndex, vGrid.endIndex),
    [filtered, vGrid.startIndex, vGrid.endIndex]
  );

  const marquee = useMarqueeSelect<string>({
    containerRef,
    selectedKeys: selection.selectedKeys,
    anchorKey: selection.anchorKey,
    onSelectKeys: selection.setSelection,
    enabled: !renamingPath && !conflictPrompt && !newFileModalOpen && !batchRenameItemsList,
    virtualHitTest: vGrid.virtualized
      ? (rect) =>
          vGrid
            .getHitIndicesForViewportRect(rect)
            .map((idx) => filtered[idx]?.relPath)
            .filter((k): k is string => Boolean(k))
      : undefined,
  });

  useEffect(() => {
    const valid = new Set(items.map((it) => it.relPath));
    if (selection.selectedKeys.some((k) => !valid.has(k))) {
      selection.setSelection(selection.selectedKeys.filter((k) => valid.has(k)));
    }
  }, [items, selection]);

  const targetLabel = activeRelDir
    ? `${activeWorkspaceName}/${activeRelDir}`
    : activeWorkspaceName || "Workspace";
  const currentLibraryLabel = relDir
    ? `Library/${meta.title}/${relDir}`
    : `Library/${meta.title}`;

  const askConflict = useCallback(
    (
      existingName: string,
      suggestedName: string,
      remainingCount: number,
      destLabel?: string
    ) =>
      new Promise<{ choice: FileConflictChoice; applyToAll: boolean } | null>((resolve) => {
        setConflictPrompt({
          existingName,
          suggestedName,
          targetLabel: destLabel,
          remainingCount,
          resolve,
        });
      }),
    []
  );

  const handleOpenItem = useCallback(
    (item: LibraryItem) => {
      if (item.isDir) {
        setRelDir(item.relPath);
        selection.clearSelection();
        return;
      }
      onOpenInAterves(
        libraryItemToWorkspaceItem(item),
        filtered.map(libraryItemToWorkspaceItem)
      );
    },
    [filtered, onOpenInAterves, selection]
  );

  const handleNavigateUp = useCallback(() => {
    if (!relDir) return;
    const parts = relDir.split("/").filter(Boolean);
    parts.pop();
    setRelDir(parts.join("/"));
    selection.clearSelection();
  }, [relDir, selection]);

  const handleCopyCurrentPath = useCallback(() => {
    if (!currentDir) return;
    void navigator.clipboard?.writeText(currentDir);
    setCopiedPath(true);
    flashNotice("Copied folder path");
    window.setTimeout(() => setCopiedPath(false), 1400);
  }, [currentDir, flashNotice]);

  const handleCreateFolder = async () => {
    const clean = newFolderName.trim();
    if (!clean) return;
    try {
      await createLibraryFolder(bucket, relDir, clean);
      setNewFolderName("");
      setCreatingFolder(false);
      await loadBucket();
      onLibraryMutated();
      flashNotice(`Created folder "${clean}"`);
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCreateFile = async (filename: string) => {
    try {
      await createLibraryFile(bucket, relDir, filename);
      await loadBucket();
      onLibraryMutated();
      flashNotice(`Created file "${filename}"`);
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCommitRename = async (item: LibraryItem) => {
    const next = renameValue.trim();
    setRenamingPath(null);
    if (!next || next === item.name) return;
    try {
      await renameLibraryItem(bucket, item.relPath, next);
      await loadBucket();
      onLibraryMutated();
      flashNotice(`Renamed → "${next}"`);
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCopyOrCutSelected = useCallback(
    (targets: LibraryItem[], mode: "copy" | "cut") => {
      if (targets.length === 0) return;
      onCopyItemsToClipboard(targets.map(libraryItemToWorkspaceItem), mode, {
        sourceKind: "library",
        sourceBucket: bucket,
      });
      flashNotice(`${mode === "cut" ? "Cut" : "Copied"} ${targets.length} item${targets.length > 1 ? "s" : ""}`);
    },
    [bucket, flashNotice, onCopyItemsToClipboard]
  );

  const handlePasteClipboard = useCallback(async () => {
    if (!fileClipboard || fileClipboard.items.length === 0 || busyPaths.size > 0) return;
    const isCopy = fileClipboard.mode === "copy";
    const sourceKind = fileClipboard.sourceKind;
    setBusyPaths(new Set(["__paste__"]));
    let defaultChoice: FileConflictChoice | null = null;
    let pasted = 0;
    let skipped = 0;
    let lastError: string | null = null;

    try {
      for (let i = 0; i < fileClipboard.items.length; i += 1) {
        const src = fileClipboard.items[i];
        if (defaultChoice === "skip") { skipped += 1; continue; }
        const strategy: LibraryConflictStrategy =
          defaultChoice === "replace" ? "replace" : defaultChoice === "rename" ? "rename" : "ask";
        try {
          let res = await transferPathToLibraryDir(src.path, bucket, relDir, isCopy, strategy);
          if (res.status === "conflict") {
            const decision = await askConflict(res.existingName || src.name, res.suggestedName || src.name, fileClipboard.items.length - i, currentLibraryLabel);
            if (!decision) break;
            if (decision.applyToAll) defaultChoice = decision.choice;
            if (decision.choice === "skip") { skipped += 1; continue; }
            res = await transferPathToLibraryDir(src.path, bucket, relDir, isCopy, decision.choice);
          }
          if (res.status === "ok") pasted += 1;
        } catch (err) {
          lastError = err instanceof Error ? err.message : String(err);
        }
      }
      if (pasted > 0) {
        if (!isCopy) onClearFileClipboard();
        await loadBucket();
        onLibraryMutated();
        if (sourceKind === "workspace") await onWorkspaceMutated();
        if (sourceKind === "this-pc") onThisPcMutated?.();
        flashNotice(`${isCopy ? "Copied" : "Moved"} ${pasted} item${pasted > 1 ? "s" : ""}${skipped > 0 ? ` (${skipped} skipped)` : ""}`);
      } else if (lastError) flashNotice(lastError);
      else if (skipped > 0) flashNotice(`Skipped ${skipped} existing item${skipped > 1 ? "s" : ""}`);
    } finally {
      setBusyPaths(new Set());
    }
  }, [askConflict, bucket, busyPaths.size, currentLibraryLabel, fileClipboard, flashNotice, loadBucket, onClearFileClipboard, onLibraryMutated, onThisPcMutated, onWorkspaceMutated, relDir]);

  const transferBatch = useCallback(
    async (targets: LibraryItem[], copyMode: boolean) => {
      if (targets.length === 0 || !activeWorkspaceId) return;
      setBusyPaths(new Set(targets.map((t) => t.relPath)));
      let defaultChoice: FileConflictChoice | null = null;
      let transferred = 0;
      let skipped = 0;
      let lastLabel = "";
      try {
        for (let i = 0; i < targets.length; i++) {
          const item = targets[i];
          const strategy: LibraryConflictStrategy =
            defaultChoice === "replace" ? "replace" : defaultChoice === "rename" ? "rename" : "ask";
          const res = await transferLibraryToWorkspace(bucket, item.relPath, activeWorkspaceId, activeRelDir, copyMode, strategy);
          if (res.status === "conflict") {
            if (defaultChoice === "skip") { skipped++; continue; }
            const decision = await askConflict(res.existingName || item.name, res.suggestedName || item.name, targets.length - i, targetLabel);
            if (!decision) break;
            if (decision.applyToAll) defaultChoice = decision.choice;
            if (decision.choice === "skip") { skipped++; continue; }
            const retry = await transferLibraryToWorkspace(bucket, item.relPath, activeWorkspaceId, activeRelDir, copyMode, decision.choice);
            if (retry.status === "ok") { transferred++; lastLabel = retry.relPath?.split("/").pop() || item.name; }
          } else if (res.status === "ok") {
            transferred++;
            lastLabel = res.relPath?.split("/").pop() || item.name;
          }
        }
        if (transferred > 0) {
          const verb = copyMode ? "Copied" : "Moved";
          flashNotice(
            transferred === 1 && targets.length === 1
              ? `${verb} "${lastLabel}" → ${targetLabel}`
              : `${verb} ${transferred} items → ${targetLabel}${skipped > 0 ? ` (${skipped} skipped)` : ""}`
          );
          if (!copyMode) selection.clearSelection();
          await loadBucket();
          onLibraryMutated();
          await onWorkspaceMutated();
        } else if (skipped > 0) flashNotice(`Skipped ${skipped} existing item${skipped > 1 ? "s" : ""}`);
      } finally {
        setBusyPaths(new Set());
      }
    },
    [activeRelDir, activeWorkspaceId, askConflict, bucket, flashNotice, loadBucket, onLibraryMutated, onWorkspaceMutated, selection, targetLabel]
  );

  const flickBatchToAshtray = useCallback(
    async (targets: LibraryItem[]) => {
      if (targets.length === 0) return;
      setBusyPaths(new Set(targets.map((t) => t.relPath)));
      try {
        for (const item of targets) {
          await flickLibraryToAshtray(bucket, item.relPath, activeWorkspaceId || null);
        }
        selection.clearSelection();
        await loadBucket();
        onLibraryMutated();
        await onWorkspaceMutated();
        flashNotice(targets.length === 1 ? `Flicked "${targets[0].name}" to Ashtray` : `Flicked ${targets.length} items to Ashtray`);
      } finally {
        setBusyPaths(new Set());
      }
    },
    [activeWorkspaceId, bucket, flashNotice, loadBucket, onLibraryMutated, onWorkspaceMutated, selection]
  );

  const handleItemPointerDown = (e: React.PointerEvent, item: LibraryItem) => {
    if (e.button !== 0 || renamingPath === item.relPath) return;
    const targets = selection.selectedSet.has(item.relPath)
      ? items.filter((it) => selection.selectedSet.has(it.relPath))
      : [item];
    onStartDrag(libraryItemToWorkspaceItem(item), e, targets.map(libraryItemToWorkspaceItem), {
      sourceKind: "library",
      sourceBucket: bucket,
    });
  };

  const handleItemContextMenu = (e: React.MouseEvent, item: LibraryItem) => {
    e.preventDefault();
    e.stopPropagation();
    if (!selection.selectedSet.has(item.relPath)) selection.selectOne(item.relPath);
    setContextMenu({ x: e.clientX, y: e.clientY, item });
  };

  return {
    meta,
    relDir,
    setRelDir,
    currentDir,
    items,
    filtered,
    visibleItems,
    query,
    setQuery,
    deepResults,
    searching,
    display,
    isIconGrid,
    gridConfig,
    isFiltered,
    refreshing,
    busyPaths,
    statusNotice,
    copiedPath,
    creatingFolder,
    setCreatingFolder,
    newFolderName,
    setNewFolderName,
    newFileModalOpen,
    setNewFileModalOpen,
    batchRenameItemsList,
    setBatchRenameItemsList,
    renamingPath,
    setRenamingPath,
    renameValue,
    setRenameValue,
    attachRenameRef,
    conflictPrompt,
    setConflictPrompt,
    contextMenu,
    setContextMenu,
    containerRef,
    selection,
    orderedKeys,
    selectedItems,
    isItemCut,
    isItemDragged,
    isFolderDropTarget,
    vGrid,
    marquee,
    targetLabel,
    flashNotice,
    loadBucket,
    triggerRefresh: () => setRefreshNonce((v) => v + 1),
    handleOpenItem,
    handleNavigateUp,
    handleCopyCurrentPath,
    handleCreateFolder,
    handleCreateFile,
    handleCommitRename,
    handleCopyOrCutSelected,
    handlePasteClipboard,
    transferBatch,
    flickBatchToAshtray,
    handleItemPointerDown,
    handleItemContextMenu,
  };
}
