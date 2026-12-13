import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { applyThemeAttributes, type AccentMode, type ThemeMode } from "./core/theme";
import { dictionaries, type Locale } from "./core/i18n";
import { getContextActionsFor } from "./core/registry";
import { isTauriRuntime } from "./core/ipc";
import { MOCK_FOLDERS, MOCK_ITEMS, MOCK_WORKSPACES } from "./core/mockData";
import type {
  AshtrayItem,
  BackgroundJob,
  ContextAction,
  DragState,
  FolderNode,
  MediaSpecs,
  WorkspaceEntry,
  WorkspaceItem,
} from "./core/types";

// Tiny Module APIs
import { loadPreferences, savePreference } from "./modules/preferences/api";
import {
  addWorkspace,
  listWorkspaces,
  pickFolderDialog,
  updateWorkspaceMemo,
  watchWorkspace,
} from "./modules/workspaces/api";
import {
  copyItem,
  listDirectory,
  listFolderTree,
  moveItem,
  openInBrowser,
  openInTerminal,
  openWithDefault,
  renameItem,
  revealInExplorer,
} from "./modules/explorer/api";
import { createFile } from "./modules/quick-create/api";
import { saveFileMetadata } from "./modules/metadata/api";
import {
  burnAshtrayItem,
  clearAshtray,
  flickToAshtray,
  listAshtray,
  retrieveFromAshtray,
} from "./modules/ashtray/api";
import {
  probeMedia,
  runFfmpegJob,
  runImageJob,
  type FfmpegJobRequest,
  type ImageJobRequest,
  type JobProgressPayload,
} from "./modules/media/api";
import {
  runImageEdit,
  splitImage,
  type ImageEditRequest,
  type SplitImageRequest,
} from "./modules/image-editor/api";
import { TextEditorPane } from "./modules/text-editor/TextEditorPane";
import { ImageEditorPane } from "./modules/image-editor/ImageEditorPane";
import { AshtrayPane } from "./modules/ashtray/AshtrayPane";
import { MediaStudioModal } from "./modules/media/MediaStudioModal";
import { ImageStudioModal } from "./modules/media/ImageStudioModal";

// Core Shell Components
import { TitleBar } from "./core/components/TitleBar";
import { OnboardingView } from "./core/components/OnboardingView";
import { SettingsView } from "./core/components/SettingsView";
import { Sidebar } from "./core/components/Sidebar";
import { ExplorerPane } from "./core/components/ExplorerPane";
import { InspectorPane } from "./core/components/InspectorPane";
import { ContextMenu } from "./core/components/ContextMenu";
import { NewFileModal } from "./core/components/NewFileModal";
import { RenameModal } from "./core/components/RenameModal";
import { StatusBar } from "./core/components/StatusBar";

function detectDropTarget(
  x: number,
  y: number,
  draggedItem: WorkspaceItem
): { dropKind: "ashtray" | "folder" | null; dropRelDir: string | null } {
  const elements = document.elementsFromPoint(x, y);
  for (const el of elements) {
    const htmlEl = el as HTMLElement;
    const kind = htmlEl.dataset?.dropKind;
    if (kind === "ashtray") {
      return { dropKind: "ashtray", dropRelDir: null };
    }
    if (kind === "folder") {
      const targetRel = htmlEl.dataset?.dropRel ?? "";
      // Block dropping a folder onto itself or inside its own subtree
      if (
        draggedItem.category === "folder" &&
        (targetRel === draggedItem.relPath ||
          targetRel.startsWith(`${draggedItem.relPath}/`))
      ) {
        return { dropKind: null, dropRelDir: null };
      }
      return { dropKind: "folder", dropRelDir: targetRel };
    }
  }
  return { dropKind: null, dropRelDir: null };
}

export function App() {
  const [hydrated, setHydrated] = useState(false);
  const [screen, setScreen] = useState<"onboarding" | "workspace" | "settings">("workspace");

  // Preferences (backed by SQLite)
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [accent, setAccent] = useState<AccentMode>("ember");
  const [locale, setLocale] = useState<Locale>("en");
  const [bilingual, setBilingual] = useState<boolean>(true);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(true);
  const [ffmpegPath, setFfmpegPath] = useState<string>("");
  const [ffprobePath, setFfprobePath] = useState<string>("");

  // Workspaces, Explorer & Ashtray (backed by SQLite + Real FS)
  const [workspaces, setWorkspaces] = useState<WorkspaceEntry[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>("");
  const [activeRelDir, setActiveRelDir] = useState<string>("");
  const [folderTree, setFolderTree] = useState<FolderNode[]>([]);
  const [items, setItems] = useState<WorkspaceItem[]>([]);
  const [ashtrayItems, setAshtrayItems] = useState<AshtrayItem[]>([]);
  const [ashtrayOpen, setAshtrayOpen] = useState<boolean>(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);

  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    item: WorkspaceItem | null;
  } | null>(null);

  const [newFileOpen, setNewFileOpen] = useState<boolean>(false);
  const [renameTarget, setRenameTarget] = useState<WorkspaceItem | null>(null);
  const [mediaStudioTarget, setMediaStudioTarget] = useState<{
    item: WorkspaceItem;
    targetMb?: number | null;
  } | null>(null);
  const [imageStudioTarget, setImageStudioTarget] = useState<WorkspaceItem | null>(null);
  const [activeJob, setActiveJob] = useState<BackgroundJob | null>(null);
  const jobClearTimer = useRef<number | null>(null);
  const probedIdsRef = useRef<Set<string>>(new Set());

  // Pointer-based Drag & Drop state (Ashtray + Move / Ctrl+Copy to folders)
  const [dragState, setDragState] = useState<DragState | null>(null);
  const pendingDragRef = useRef<{
    item: WorkspaceItem;
    startX: number;
    startY: number;
  } | null>(null);
  const dragStateRef = useRef<DragState | null>(null);
  dragStateRef.current = dragState;

  const metaSaveTimer = useRef<number | null>(null);
  const memoSaveTimer = useRef<number | null>(null);

  // Refresh active directory, folder tree & ashtray from Rust/SQLite
  const refreshWorkspaceFiles = useCallback(
    async (wsId: string, relDir: string) => {
      if (!isTauriRuntime() || !wsId) return;
      try {
        const [dirItems, tree, ash] = await Promise.all([
          listDirectory(wsId, relDir),
          listFolderTree(wsId),
          listAshtray(wsId),
        ]);
        setItems(dirItems);
        setFolderTree(tree);
        setAshtrayItems(ash);
      } catch (err) {
        console.error("Failed to refresh workspace files:", err);
      }
    },
    []
  );

  // Initial Hydration from SQLite
  useEffect(() => {
    let cancelled = false;
    async function hydrate() {
      if (!isTauriRuntime()) {
        setWorkspaces(MOCK_WORKSPACES);
        setActiveWorkspaceId(MOCK_WORKSPACES[0].id);
        setFolderTree(MOCK_FOLDERS);
        setItems(MOCK_ITEMS);
        setSelectedId("F-0002");
        setHydrated(true);
        return;
      }

      try {
        const [prefs, wsList] = await Promise.all([
          loadPreferences(),
          listWorkspaces(),
        ]);
        if (cancelled) return;

        if (prefs.theme === "light" || prefs.theme === "dark" || prefs.theme === "system") {
          setTheme(prefs.theme);
        }
        if (prefs.accent === "ember" || prefs.accent === "brass" || prefs.accent === "mono") {
          setAccent(prefs.accent);
        }
        if (prefs.locale === "en" || prefs.locale === "ja") {
          setLocale(prefs.locale);
        }
        if (prefs.bilingual === "true" || prefs.bilingual === "false") {
          setBilingual(prefs.bilingual === "true");
        }
        if (prefs.inspectorOpen === "true" || prefs.inspectorOpen === "false") {
          setInspectorOpen(prefs.inspectorOpen === "true");
        }
        if (prefs.ffmpegPath) setFfmpegPath(prefs.ffmpegPath);
        if (prefs.ffprobePath) setFfprobePath(prefs.ffprobePath);

        setWorkspaces(wsList);
        if (wsList.length === 0) {
          setScreen("onboarding");
        } else {
          const preferredId =
            prefs.activeWorkspaceId &&
            wsList.some((w) => w.id === prefs.activeWorkspaceId)
              ? prefs.activeWorkspaceId
              : wsList[0].id;
          setActiveWorkspaceId(preferredId);
          setScreen("workspace");
        }
      } catch (err) {
        console.error("SQLite hydration failed:", err);
      } finally {
        if (!cancelled) setHydrated(true);
      }
    }
    void hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  // Watch & load directory whenever active workspace or relDir changes
  useEffect(() => {
    if (!hydrated || !activeWorkspaceId || !isTauriRuntime()) return;
    void watchWorkspace(activeWorkspaceId).catch(console.error);
    void refreshWorkspaceFiles(activeWorkspaceId, activeRelDir);
  }, [hydrated, activeWorkspaceId, activeRelDir, refreshWorkspaceFiles]);

  // Listen to live Rust filesystem watcher events
  useEffect(() => {
    if (!isTauriRuntime() || !activeWorkspaceId) return;
    let unlisten: (() => void) | undefined;
    void listen("atelier://workspace-changed", () => {
      void refreshWorkspaceFiles(activeWorkspaceId, activeRelDir);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, [activeWorkspaceId, activeRelDir, refreshWorkspaceFiles]);

  // Apply theme & accent attributes to <html>
  useEffect(() => {
    applyThemeAttributes(theme, accent);
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => applyThemeAttributes("system", accent);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, [theme, accent]);

  // Ashtray & Move/Copy handlers
  const handleFlickToAsh = useCallback(
    async (item: WorkspaceItem) => {
      if (!activeWorkspaceId) return;
      if (editingItemId === item.id) setEditingItemId(null);
      if (selectedId === item.id) setSelectedId(null);

      if (isTauriRuntime()) {
        try {
          await flickToAshtray(activeWorkspaceId, item.relPath);
          await refreshWorkspaceFiles(activeWorkspaceId, activeRelDir);
        } catch (err) {
          console.error("Failed to flick to ashtray:", err);
        }
        return;
      }

      // Browser preview fallback
      setItems((prev) => prev.filter((i) => i.id !== item.id));
      setAshtrayItems((prev) => [
        {
          id: `ASH-${Date.now()}`,
          fileId: item.id,
          workspaceId: activeWorkspaceId,
          originalRelPath: item.relPath,
          name: item.name,
          ext: item.ext,
          category: item.category,
          sizeBytes: item.sizeBytes,
          sizeLabel: item.sizeLabel,
          tags: item.tags,
          note: item.note,
          deletedAt: "now",
        },
        ...prev,
      ]);
    },
    [activeWorkspaceId, activeRelDir, editingItemId, selectedId, refreshWorkspaceFiles]
  );

  const handleMoveOrCopy = useCallback(
    async (item: WorkspaceItem, targetRelDir: string, copyMode: boolean) => {
      if (!activeWorkspaceId) return;
      // Skip no-op move into the exact same parent directory
      const parentRel = item.relPath.includes("/")
        ? item.relPath.slice(0, item.relPath.lastIndexOf("/"))
        : "";
      if (!copyMode && parentRel === targetRelDir) return;

      if (isTauriRuntime()) {
        try {
          if (copyMode) {
            await copyItem(activeWorkspaceId, item.relPath, targetRelDir);
          } else {
            await moveItem(activeWorkspaceId, item.relPath, targetRelDir);
            if (selectedId === item.id) setSelectedId(null);
            if (editingItemId === item.id) setEditingItemId(null);
          }
          await refreshWorkspaceFiles(activeWorkspaceId, activeRelDir);
        } catch (err) {
          console.error(copyMode ? "Copy failed:" : "Move failed:", err);
        }
      }
    },
    [activeWorkspaceId, activeRelDir, selectedId, editingItemId, refreshWorkspaceFiles]
  );

  // Global pointer drag listeners
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const pending = pendingDragRef.current;
      const active = dragStateRef.current;

      if (!active && pending) {
        const dx = e.clientX - pending.startX;
        const dy = e.clientY - pending.startY;
        if (Math.hypot(dx, dy) > 6) {
          const hit = detectDropTarget(e.clientX, e.clientY, pending.item);
          setDragState({
            item: pending.item,
            x: e.clientX,
            y: e.clientY,
            copyMode: e.ctrlKey,
            dropKind: hit.dropKind,
            dropRelDir: hit.dropRelDir,
          });
        }
        return;
      }

      if (active) {
        const hit = detectDropTarget(e.clientX, e.clientY, active.item);
        setDragState({
          ...active,
          x: e.clientX,
          y: e.clientY,
          copyMode: e.ctrlKey,
          dropKind: hit.dropKind,
          dropRelDir: hit.dropRelDir,
        });
      }
    };

    const onPointerUp = () => {
      const active = dragStateRef.current;
      pendingDragRef.current = null;
      if (!active) return;

      setDragState(null);
      if (active.dropKind === "ashtray") {
        void handleFlickToAsh(active.item);
      } else if (active.dropKind === "folder" && active.dropRelDir !== null) {
        void handleMoveOrCopy(active.item, active.dropRelDir, active.copyMode);
      }
    };

    const onKeyToggleCtrl = (e: KeyboardEvent) => {
      if (e.key === "Control" && dragStateRef.current) {
        setDragState((prev) => (prev ? { ...prev, copyMode: e.ctrlKey } : null));
      }
      if (e.key === "Escape" && (dragStateRef.current || pendingDragRef.current)) {
        pendingDragRef.current = null;
        setDragState(null);
      }
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("keydown", onKeyToggleCtrl);
    window.addEventListener("keyup", onKeyToggleCtrl);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("keydown", onKeyToggleCtrl);
      window.removeEventListener("keyup", onKeyToggleCtrl);
    };
  }, [handleFlickToAsh, handleMoveOrCopy]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      const inInput =
        tag === "INPUT" || tag === "TEXTAREA" || Boolean(targetEl?.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n") {
        e.preventDefault();
        if (screen === "workspace" && activeWorkspaceId && !ashtrayOpen) {
          setContextMenu(null);
          setNewFileOpen(true);
        }
        return;
      }
      if (
        e.key === "Enter" &&
        !inInput &&
        !editingItemId &&
        !ashtrayOpen &&
        !newFileOpen &&
        !renameTarget &&
        selectedId
      ) {
        const target = items.find((i) => i.id === selectedId);
        if (target) {
          e.preventDefault();
          handleOpenItem(target);
        }
        return;
      }
      if (e.key === "Delete" && !inInput && !editingItemId && !ashtrayOpen && selectedId) {
        const target = items.find((i) => i.id === selectedId);
        if (target) {
          e.preventDefault();
          void handleFlickToAsh(target);
        }
        return;
      }
      if (e.key === "F2" && !inInput && !ashtrayOpen && selectedId) {
        const target = items.find((i) => i.id === selectedId);
        if (target) {
          e.preventDefault();
          setRenameTarget(target);
        }
        return;
      }
      if (e.key === "Escape" && !inInput) {
        if (screen === "settings") {
          setScreen("workspace");
        } else if (editingItemId) {
          setEditingItemId(null);
        } else {
          setSelectedId(null);
        }
        setContextMenu(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    screen,
    activeWorkspaceId,
    selectedId,
    items,
    editingItemId,
    ashtrayOpen,
    newFileOpen,
    renameTarget,
    handleFlickToAsh,
  ]);

  // Listen to real FFmpeg & Image background job progress events from Rust
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | undefined;
    void listen<JobProgressPayload>("atelier://job-progress", (event) => {
      const p = event.payload;
      if (jobClearTimer.current) {
        window.clearTimeout(jobClearTimer.current);
        jobClearTimer.current = null;
      }
      setActiveJob({
        id: p.id,
        moduleId: "media-ffmpeg",
        label: p.status,
        targetFile: p.targetFile,
        progress: p.progress,
        status: p.status,
        detail: p.detail ?? undefined,
      });
      if (p.status === "done") {
        if (activeWorkspaceId) {
          void refreshWorkspaceFiles(activeWorkspaceId, activeRelDir);
        }
        jobClearTimer.current = window.setTimeout(() => {
          setActiveJob(null);
        }, 3500);
      }
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, [activeWorkspaceId, activeRelDir, refreshWorkspaceFiles]);

  // Auto-probe media telemetry via ffprobe when selecting a media file with empty codec
  useEffect(() => {
    if (!isTauriRuntime() || !selectedId) return;
    const item = items.find((i) => i.id === selectedId);
    if (!item) return;
    if (
      item.category !== "video" &&
      item.category !== "audio" &&
      item.category !== "image"
    ) {
      return;
    }
    if (item.media?.codec || probedIdsRef.current.has(item.id)) return;
    probedIdsRef.current.add(item.id);

    void probeMedia(item.id, item.path)
      .then((res) => {
        if (!res) return;
        setItems((prev) =>
          prev.map((it) =>
            it.id === item.id ? { ...it, media: res.media } : it
          )
        );
      })
      .catch(console.error);
  }, [selectedId, items]);

  // Preference setters (persisted to SQLite)
  const handleThemeChange = (next: ThemeMode) => {
    setTheme(next);
    void savePreference("theme", next);
  };
  const handleAccentChange = (next: AccentMode) => {
    setAccent(next);
    void savePreference("accent", next);
  };
  const handleLocaleChange = (next: Locale) => {
    setLocale(next);
    void savePreference("locale", next);
  };
  const handleBilingualChange = (next: boolean) => {
    setBilingual(next);
    void savePreference("bilingual", String(next));
  };
  const handleToggleInspector = () => {
    setInspectorOpen((prev) => {
      const next = !prev;
      void savePreference("inspectorOpen", String(next));
      return next;
    });
  };
  const handleSelectWorkspace = (wsId: string) => {
    setActiveWorkspaceId(wsId);
    setActiveRelDir("");
    setSelectedId(null);
    setEditingItemId(null);
    setAshtrayOpen(false);
    void savePreference("activeWorkspaceId", wsId);
  };

  // Pick a real Windows folder and save to SQLite
  const handlePickWatchedFolder = async () => {
    if (!isTauriRuntime()) {
      setScreen("workspace");
      return;
    }
    const chosen = await pickFolderDialog();
    if (!chosen) return;
    try {
      const ws = await addWorkspace(chosen);
      const updated = await listWorkspaces();
      setWorkspaces(updated);
      setActiveWorkspaceId(ws.id);
      setActiveRelDir("");
      setSelectedId(null);
      setAshtrayOpen(false);
      setScreen("workspace");
      void savePreference("activeWorkspaceId", ws.id);
    } catch (err) {
      console.error("Failed to add workspace:", err);
    }
  };

  const t = dictionaries[locale];
  const activeWorkspace =
    workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0];
  const selectedItem = items.find((i) => i.id === selectedId) ?? null;
  const editingItem = items.find((i) => i.id === editingItemId) ?? null;

  const currentFullPath = activeWorkspace
    ? activeRelDir
      ? `${activeWorkspace.path}\\${activeRelDir.replace(/\//g, "\\")}`
      : activeWorkspace.path
    : "";

  // Persist file metadata changes to SQLite
  const persistFileMeta = (item: WorkspaceItem, immediate = false) => {
    if (!isTauriRuntime()) return;
    const run = () => {
      void saveFileMetadata(
        item.id,
        item.tags,
        item.note,
        item.media ?? null
      ).catch(console.error);
    };
    if (metaSaveTimer.current) {
      window.clearTimeout(metaSaveTimer.current);
      metaSaveTimer.current = null;
    }
    if (immediate) {
      run();
    } else {
      metaSaveTimer.current = window.setTimeout(run, 300);
    }
  };

  const handleUpdateMedia = (id: string, patch: Partial<MediaSpecs>) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id || !it.media) return it;
        const next: WorkspaceItem = { ...it, media: { ...it.media, ...patch } };
        persistFileMeta(next, false);
        return next;
      })
    );
  };

  const handleUpdateNote = (id: string, note: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const next: WorkspaceItem = { ...it, note };
        persistFileMeta(next, false);
        return next;
      })
    );
  };

  const handleAddTag = (id: string, tag: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id || it.tags.includes(tag)) return it;
        const next: WorkspaceItem = { ...it, tags: [...it.tags, tag] };
        persistFileMeta(next, true);
        return next;
      })
    );
  };

  const handleRemoveTag = (id: string, tag: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const next: WorkspaceItem = {
          ...it,
          tags: it.tags.filter((tg) => tg !== tag),
        };
        persistFileMeta(next, true);
        return next;
      })
    );
  };

  const handleUpdateWorkspaceMemo = (memo: string) => {
    if (!activeWorkspace) return;
    const wsId = activeWorkspace.id;
    setWorkspaces((prev) =>
      prev.map((w) => (w.id === wsId ? { ...w, memo } : w))
    );
    if (memoSaveTimer.current) window.clearTimeout(memoSaveTimer.current);
    memoSaveTimer.current = window.setTimeout(() => {
      void updateWorkspaceMemo(wsId, memo).catch(console.error);
    }, 350);
  };

  const handleCreateFile = async (filename: string) => {
    if (!activeWorkspace) return;
    if (isTauriRuntime()) {
      try {
        const created = await createFile(activeWorkspace.id, activeRelDir, filename);
        await refreshWorkspaceFiles(activeWorkspace.id, activeRelDir);
        setSelectedId(created.id);
        if (created.category === "code" || created.category === "text") {
          setEditingItemId(created.id);
        }
      } catch (err) {
        console.error("Failed to create file:", err);
      }
      return;
    }

    const nextNum = String(items.length + 1).padStart(2, "0");
    const lastDot = filename.lastIndexOf(".");
    const extRaw =
      lastDot > 0 && lastDot < filename.length - 1
        ? filename.slice(lastDot + 1).toLowerCase()
        : "file";
    const newItem: WorkspaceItem = {
      id: `F-${Date.now()}`,
      index: nextNum,
      name: filename,
      ext: extRaw.toUpperCase(),
      category: "code",
      path: `${currentFullPath}\\${filename}`,
      relPath: activeRelDir ? `${activeRelDir}/${filename}` : filename,
      sizeBytes: 0,
      sizeLabel: "0 B",
      modified: "now",
      tags: [],
      note: "",
    };
    setItems((prev) => [newItem, ...prev]);
    setSelectedId(newItem.id);
    setEditingItemId(newItem.id);
  };

  const handleRenameConfirm = async (newName: string) => {
    if (!renameTarget || !activeWorkspace) return;
    if (isTauriRuntime()) {
      try {
        await renameItem(activeWorkspace.id, renameTarget.relPath, newName);
        await refreshWorkspaceFiles(activeWorkspace.id, activeRelDir);
      } catch (err) {
        console.error("Rename failed:", err);
      }
      return;
    }
    setItems((prev) =>
      prev.map((it) => (it.id === renameTarget.id ? { ...it, name: newName } : it))
    );
  };

  const handleRetrieveAshtray = async (ashtrayId: string) => {
    if (!activeWorkspace) return;
    if (isTauriRuntime()) {
      try {
        await retrieveFromAshtray(ashtrayId);
        await refreshWorkspaceFiles(activeWorkspace.id, activeRelDir);
      } catch (err) {
        console.error("Retrieve failed:", err);
      }
      return;
    }
    setAshtrayItems((prev) => prev.filter((a) => a.id !== ashtrayId));
  };

  const handleBurnAshtray = async (ashtrayId: string) => {
    if (!activeWorkspace) return;
    if (isTauriRuntime()) {
      try {
        await burnAshtrayItem(ashtrayId);
        await refreshWorkspaceFiles(activeWorkspace.id, activeRelDir);
      } catch (err) {
        console.error("Burn failed:", err);
      }
      return;
    }
    setAshtrayItems((prev) => prev.filter((a) => a.id !== ashtrayId));
  };

  const handleClearAshtray = async () => {
    if (!activeWorkspace) return;
    if (isTauriRuntime()) {
      try {
        await clearAshtray(activeWorkspace.id);
        await refreshWorkspaceFiles(activeWorkspace.id, activeRelDir);
      } catch (err) {
        console.error("Clear ashtray failed:", err);
      }
      return;
    }
    setAshtrayItems([]);
  };

  const handleOpenItem = (item: WorkspaceItem) => {
    if (item.category === "folder") {
      setActiveRelDir(item.relPath);
      setSelectedId(null);
      setEditingItemId(null);
    } else if (
      item.category === "code" ||
      item.category === "text" ||
      item.category === "image"
    ) {
      setSelectedId(item.id);
      setEditingItemId(item.id);
    } else {
      void openWithDefault(item.path).catch(console.error);
    }
  };

  const handleNavigateUp = () => {
    if (!activeRelDir) return;
    const parts = activeRelDir.split("/").filter(Boolean);
    parts.pop();
    setActiveRelDir(parts.join("/"));
    setSelectedId(null);
    setEditingItemId(null);
  };

  const handleRunFfmpeg = async (req: FfmpegJobRequest) => {
    if (!isTauriRuntime()) {
      setActiveJob({
        id: `job-${Date.now()}`,
        moduleId: "media-ffmpeg",
        label: "running",
        targetFile: req.outputFilename,
        progress: 100,
        status: "done",
        detail: "preview",
      });
      return;
    }
    try {
      await runFfmpegJob(req);
    } catch (err) {
      setActiveJob({
        id: `err-${Date.now()}`,
        moduleId: "media-ffmpeg",
        label: "error",
        targetFile: req.outputFilename,
        progress: 0,
        status: "error",
        detail: typeof err === "string" ? err : String(err),
      });
    }
  };

  const handleRunImage = async (req: ImageJobRequest) => {
    if (!isTauriRuntime()) {
      setActiveJob({
        id: `img-${Date.now()}`,
        moduleId: "media-ffmpeg",
        label: "done",
        targetFile: req.outputFilename,
        progress: 100,
        status: "done",
        detail: "preview",
      });
      return;
    }
    try {
      await runImageJob(req);
    } catch (err) {
      setActiveJob({
        id: `err-${Date.now()}`,
        moduleId: "media-ffmpeg",
        label: "error",
        targetFile: req.outputFilename,
        progress: 0,
        status: "error",
        detail: typeof err === "string" ? err : String(err),
      });
    }
  };

  const handleRunImageEdit = async (req: ImageEditRequest) => {
    if (!isTauriRuntime()) return;
    try {
      await runImageEdit(req);
    } catch (err) {
      setActiveJob({
        id: `err-${Date.now()}`,
        moduleId: "image-editor",
        label: "error",
        targetFile: req.outputFilename,
        progress: 0,
        status: "error",
        detail: typeof err === "string" ? err : String(err),
      });
    }
  };

  const handleSplitImage = async (req: SplitImageRequest) => {
    if (!isTauriRuntime()) return;
    try {
      await splitImage(req);
    } catch (err) {
      setActiveJob({
        id: `err-${Date.now()}`,
        moduleId: "image-editor",
        label: "error",
        targetFile: "split",
        progress: 0,
        status: "error",
        detail: typeof err === "string" ? err : String(err),
      });
    }
  };

  const handleQuickCompress = (item: WorkspaceItem, targetMb: number) => {
    const dot = item.name.lastIndexOf(".");
    const stem = dot > 0 ? item.name.slice(0, dot) : item.name;
    void handleRunFfmpeg({
      inputPath: item.path,
      outputFilename: `${stem}_${targetMb}mb.mp4`,
      mode: "ui",
      format: "mp4_h264",
      targetMb,
      audioBitrateKbps: 128,
    });
  };

  const handleContextAction = (action: ContextAction, item: WorkspaceItem | null) => {
    if (action.id === "new-file") {
      setNewFileOpen(true);
    } else if (action.id === "edit-in-atelier" && item) {
      setSelectedId(item.id);
      setEditingItemId(item.id);
    } else if (action.id === "open-in-browser" && item) {
      void openInBrowser(item.path).catch(console.error);
    } else if (action.id === "open-default" && item) {
      if (item.category === "folder") {
        handleOpenItem(item);
      } else {
        void openWithDefault(item.path).catch(console.error);
      }
    } else if (action.id === "reveal-explorer") {
      const targetPath = item ? item.path : currentFullPath;
      if (targetPath) void revealInExplorer(targetPath).catch(console.error);
    } else if (action.id === "open-in-terminal") {
      const targetPath = item ? item.path : currentFullPath;
      if (targetPath) void openInTerminal(targetPath).catch(console.error);
    } else if (action.id === "rename" && item) {
      setRenameTarget(item);
    } else if (action.id === "flick-to-ash" && item) {
      void handleFlickToAsh(item);
    } else if (action.id === "copy-path") {
      void navigator.clipboard?.writeText(item ? item.path : currentFullPath);
    } else if (action.id === "meta-edit" && item) {
      setSelectedId(item.id);
      setInspectorOpen(true);
      void savePreference("inspectorOpen", "true");
    } else if (action.id.startsWith("tag:") && item) {
      handleAddTag(item.id, action.id.slice(4));
    } else if (action.id === "open-ffmpeg-studio" && item) {
      setMediaStudioTarget({ item });
    } else if (action.id === "open-image-studio" && item) {
      setImageStudioTarget(item);
    } else if (action.id === "compress-8mb" && item) {
      handleQuickCompress(item, 8);
    } else if (action.id === "compress-25mb" && item) {
      handleQuickCompress(item, 25);
    } else if (action.id === "compress-50mb" && item) {
      handleQuickCompress(item, 50);
    } else if (action.id === "convert-mp4" && item) {
      const stem = item.name.replace(/\.[^.]+$/, "");
      void handleRunFfmpeg({
        inputPath: item.path,
        outputFilename: `${stem}_h264.mp4`,
        mode: "ui",
        format: "mp4_h264",
        crf: 23,
        audioBitrateKbps: 128,
      });
    } else if (action.id === "convert-webm" && item) {
      const stem = item.name.replace(/\.[^.]+$/, "");
      void handleRunFfmpeg({
        inputPath: item.path,
        outputFilename: `${stem}.webm`,
        mode: "ui",
        format: "webm_vp9",
        crf: 30,
        audioBitrateKbps: 128,
      });
    } else if (action.id === "convert-mp3" && item) {
      const stem = item.name.replace(/\.[^.]+$/, "");
      void handleRunFfmpeg({
        inputPath: item.path,
        outputFilename: `${stem}.mp3`,
        mode: "ui",
        format: "mp3",
        audioBitrateKbps: 192,
      });
    } else if (
      (action.id === "convert-webp" ||
        action.id === "convert-jpg" ||
        action.id === "convert-png") &&
      item
    ) {
      const fmt = action.id.replace("convert-", "") as "webp" | "jpg" | "png";
      const stem = item.name.replace(/\.[^.]+$/, "");
      const sameExt = item.ext.toLowerCase() === fmt;
      void handleRunImage({
        inputPath: item.path,
        outputFilename: sameExt ? `${stem}_opt.${fmt}` : `${stem}.${fmt}`,
        format: fmt,
        quality: fmt === "png" ? 90 : 84,
        lossless: fmt === "png",
        keepAspect: true,
        stripMetadata: true,
        grayscale: false,
      });
    }
  };

  const dragBadgeLabel = dragState
    ? dragState.dropKind === "ashtray"
      ? t.dragAsh
      : dragState.copyMode
      ? t.dragCopy
      : t.dragMove
    : "";

  return (
    <div
      onContextMenu={(e) => {
        const targetEl = e.target as HTMLElement | null;
        const tag = targetEl?.tagName;
        if (tag !== "INPUT" && tag !== "TEXTAREA" && !targetEl?.isContentEditable) {
          e.preventDefault();
          setContextMenu(null);
        }
      }}
      className="h-screen w-screen flex flex-col border overflow-hidden relative"
      style={{
        backgroundColor: "var(--bg-canvas)",
        borderColor: "var(--rule-strong)",
        cursor: dragState ? (dragState.copyMode ? "copy" : "grabbing") : undefined,
      }}
    >
      {/* Ultra-subtle analog matte grain */}
      <div className="atelier-grain" aria-hidden="true" />

      <TitleBar
        t={t}
        settingsOpen={screen === "settings"}
        onToggleSettings={() =>
          setScreen((prev) =>
            prev === "settings"
              ? workspaces.length > 0
                ? "workspace"
                : "onboarding"
              : "settings"
          )
        }
      />

      {!hydrated ? (
        <main className="flex-1" style={{ backgroundColor: "var(--bg-canvas)" }} />
      ) : screen === "onboarding" || !activeWorkspace ? (
        <OnboardingView
          t={t}
          locale={locale}
          bilingual={bilingual}
          hasWorkspaces={workspaces.length > 0}
          onPickFolder={() => void handlePickWatchedFolder()}
          onEnterWorkspace={() => setScreen("workspace")}
        />
      ) : screen === "settings" ? (
        <SettingsView
          t={t}
          locale={locale}
          onLocaleChange={handleLocaleChange}
          bilingual={bilingual}
          onBilingualChange={handleBilingualChange}
          theme={theme}
          onThemeChange={handleThemeChange}
          accent={accent}
          onAccentChange={handleAccentChange}
          ffmpegPath={ffmpegPath}
          onFfmpegPathChange={setFfmpegPath}
          ffprobePath={ffprobePath}
          onFfprobePathChange={setFfprobePath}
          onBack={() => setScreen("workspace")}
          onOpenOnboarding={() => void handlePickWatchedFolder()}
        />
      ) : (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <Sidebar
            t={t}
            bilingual={bilingual}
            workspaces={workspaces}
            activeWorkspaceId={activeWorkspace.id}
            onSelectWorkspace={handleSelectWorkspace}
            onAddWorkspace={() => void handlePickWatchedFolder()}
            folderTree={folderTree}
            activeRelDir={activeRelDir}
            onNavigateDir={(rel) => {
              setAshtrayOpen(false);
              setActiveRelDir(rel);
              setSelectedId(null);
              setEditingItemId(null);
            }}
            ashtrayOpen={ashtrayOpen}
            ashtrayCount={ashtrayItems.length}
            onOpenAshtray={() => {
              setAshtrayOpen(true);
              setEditingItemId(null);
              setSelectedId(null);
            }}
            dragState={dragState}
          />

          {ashtrayOpen ? (
            <AshtrayPane
              t={t}
              locale={locale}
              bilingual={bilingual}
              items={ashtrayItems}
              onRetrieve={(id) => void handleRetrieveAshtray(id)}
              onBurn={(id) => void handleBurnAshtray(id)}
              onClearAll={() => void handleClearAshtray()}
            />
          ) : editingItem && editingItem.category === "image" ? (
            <ImageEditorPane
              t={t}
              item={editingItem}
              onClose={() => setEditingItemId(null)}
              onOpenExternal={(p) => void openWithDefault(p).catch(console.error)}
              onExport={(req) => void handleRunImageEdit(req)}
              onSplit={(req) => void handleSplitImage(req)}
            />
          ) : editingItem ? (
            <TextEditorPane
              t={t}
              item={editingItem}
              onClose={() => setEditingItemId(null)}
              onOpenExternal={(p) => void openWithDefault(p).catch(console.error)}
              onOpenInBrowser={(p) => void openInBrowser(p).catch(console.error)}
              onSaved={() =>
                void refreshWorkspaceFiles(activeWorkspace.id, activeRelDir)
              }
              inspectorOpen={inspectorOpen}
              onToggleInspector={handleToggleInspector}
            />
          ) : (
            <ExplorerPane
              t={t}
              currentFullPath={currentFullPath}
              activeRelDir={activeRelDir}
              items={items}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onOpenItem={handleOpenItem}
              onNavigateUp={handleNavigateUp}
              onContextMenu={(e, item) => {
                e.preventDefault();
                e.stopPropagation();
                setContextMenu({ x: e.clientX, y: e.clientY, item });
              }}
              onStartDrag={(item, e) => {
                pendingDragRef.current = {
                  item,
                  startX: e.clientX,
                  startY: e.clientY,
                };
              }}
              dragState={dragState}
              inspectorOpen={inspectorOpen}
              onToggleInspector={handleToggleInspector}
            />
          )}

          {inspectorOpen && !ashtrayOpen && editingItem?.category !== "image" && (
            <InspectorPane
              t={t}
              locale={locale}
              bilingual={bilingual}
              workspace={activeWorkspace}
              itemCount={items.length}
              workspaceMemo={activeWorkspace.memo}
              onChangeWorkspaceMemo={handleUpdateWorkspaceMemo}
              item={selectedItem}
              onClose={handleToggleInspector}
              onOpenInEditor={(it) => {
                setSelectedId(it.id);
                setEditingItemId(it.id);
              }}
              onOpenInBrowser={(p) => void openInBrowser(p).catch(console.error)}
              onOpenMediaStudio={(it) => setMediaStudioTarget({ item: it })}
              onOpenImageStudio={(it) => setImageStudioTarget(it)}
              onUpdateMedia={handleUpdateMedia}
              onUpdateNote={handleUpdateNote}
              onAddTag={handleAddTag}
              onRemoveTag={handleRemoveTag}
              onTriggerMediaJob={(it) => handleQuickCompress(it, 8)}
            />
          )}
        </div>
      )}

      <StatusBar activeJob={activeJob} onDismiss={() => setActiveJob(null)} />

      {/* Sleek Floating Drag Pill */}
      {dragState && (
        <div
          className="fixed z-50 pointer-events-none px-3 py-1.5 border rounded-[3px] backdrop-blur-xl flex items-center gap-2.5 select-none"
          style={{
            left: dragState.x + 14,
            top: dragState.y + 12,
            backgroundColor: "var(--bg-glass)",
            borderColor:
              dragState.dropKind !== null ? "var(--accent)" : "var(--rule-strong)",
          }}
        >
          <span
            className="text-[12px] font-light max-w-[180px] truncate"
            style={{ color: "var(--ink-primary)" }}
          >
            {dragState.item.name}
          </span>
          <span
            className="font-mono-tech text-[9.5px] tracking-[0.12em] px-1.5 py-[1px] rounded-[2px]"
            style={{
              backgroundColor:
                dragState.dropKind !== null ? "var(--accent)" : "var(--bg-active)",
              color:
                dragState.dropKind !== null
                  ? "var(--accent-ink)"
                  : "var(--ink-muted)",
            }}
          >
            {dragBadgeLabel}
          </span>
        </div>
      )}

      {contextMenu && (
        <ContextMenu
          t={t}
          x={contextMenu.x}
          y={contextMenu.y}
          item={contextMenu.item}
          actions={getContextActionsFor(
            contextMenu.item ? "item" : "background",
            contextMenu.item?.category,
            contextMenu.item?.ext
          )}
          onClose={() => setContextMenu(null)}
          onAction={handleContextAction}
        />
      )}

      {newFileOpen && (
        <NewFileModal
          t={t}
          onClose={() => setNewFileOpen(false)}
          onCreate={(filename) => void handleCreateFile(filename)}
        />
      )}

      {renameTarget && (
        <RenameModal
          t={t}
          currentName={renameTarget.name}
          onClose={() => setRenameTarget(null)}
          onRename={(newName) => void handleRenameConfirm(newName)}
        />
      )}

      {mediaStudioTarget && (
        <MediaStudioModal
          t={t}
          item={mediaStudioTarget.item}
          initialTargetMb={mediaStudioTarget.targetMb}
          onClose={() => setMediaStudioTarget(null)}
          onSubmit={(req) => void handleRunFfmpeg(req)}
        />
      )}

      {imageStudioTarget && (
        <ImageStudioModal
          t={t}
          item={imageStudioTarget}
          onClose={() => setImageStudioTarget(null)}
          onSubmit={(req) => void handleRunImage(req)}
        />
      )}
    </div>
  );
}

export default App;
