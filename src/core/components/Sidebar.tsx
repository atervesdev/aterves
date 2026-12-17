import { useEffect, useRef, useState, type ComponentType } from "react";
import { createPortal } from "react-dom";
import {
  Bookmark,
  Boxes,
  Calculator,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  Film,
  Flame,
  Folder,
  GitBranch,
  GitCompare,
  HardDrive,
  Home,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  Lock,
  LockOpen,
  Monitor,
  Music,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  PlaySquare,
  Plus,
  Shield,
  ShieldCheck,
  Sparkles,
  StickyNote,
  Timer,
  Wallet,
  Wrench,
} from "lucide-react";
import type { Dictionary } from "../i18n";
import { isTauriRuntime } from "../ipc";
import type {
  DragState,
  FolderNode,
  LibraryBucket,
  LibraryCounts,
  WorkspaceEntry,
} from "../types";
import { savePreference } from "../../modules/preferences/api";
import { SidebarStreetMark } from "./ZineArt";
import { Button, Input, Modal } from "../ui";

interface SidebarProps {
  t: Dictionary;
  bilingual: boolean;
  workspaces: WorkspaceEntry[];
  activeWorkspaceId: string;
  onSelectWorkspace: (id: string) => void;
  onAddWorkspace: () => void;
  folderTree: FolderNode[];
  activeRelDir: string;
  onNavigateDir: (relDir: string) => void;
  homeOpen: boolean;
  onOpenHome: () => void;
  moodboardOpen: boolean;
  moodboardCount: number;
  onOpenMoodboard: () => void;
  notesOpen: boolean;
  notesCount: number;
  onOpenNotes: () => void;
  aiOpen: boolean;
  aiCount: number;
  onOpenAi: () => void;
  youtubeOpen: boolean;
  youtubeCount: number;
  onOpenYoutube: () => void;
  downloadsOpen: boolean;
  downloadsCount: number;
  onOpenDownloads: () => void;
  thisPcOpen: boolean;
  onOpenThisPc: () => void;
  vaultOpen: boolean;
  vaultUnlocked: boolean;
  vaultCount: number;
  onOpenVault: () => void;
  activeLibraryBucket: LibraryBucket | null;
  libraryCounts: LibraryCounts;
  libraryFolders: string[];
  onAddLibraryFolder: (name: string) => Promise<string>;
  onOpenLibraryBucket: (bucket: LibraryBucket) => void;
  calculatorOpen: boolean;
  onOpenCalculator: () => void;
  focusOpen: boolean;
  onOpenFocus: () => void;
  expensesOpen: boolean;
  onOpenExpenses: () => void;
  tasksOpen: boolean;
  onOpenTasks: () => void;
  bookmarksOpen: boolean;
  onOpenBookmarks: () => void;
  swatchesOpen: boolean;
  onOpenSwatches: () => void;
  compareOpen: boolean;
  onOpenCompare: () => void;
  storageOpen: boolean;
  onOpenStorage: () => void;
  gitOpen: boolean;
  onOpenGit: () => void;
  devToolsOpen: boolean;
  onOpenDevTools: () => void;
  vpnOpen: boolean;
  vpnConnected: boolean;
  onOpenVpn: () => void;
  ashtrayOpen: boolean;
  ashtrayCount: number;
  onOpenAshtray: () => void;
  onOpenExplorer: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  dragState: DragState | null;
}

type CategoryId = "organize" | "tools";

interface SidebarNavItem {
  key: string;
  active: boolean;
  count: number;
  label: string;
  onClick: () => void;
  icon: ComponentType<{ className?: string; style?: React.CSSProperties }>;
}

interface SidebarCategory {
  id: CategoryId;
  label: string;
  jpLabel: string;
  icon: ComponentType<{ className?: string; style?: React.CSSProperties }>;
  items: SidebarNavItem[];
}

const SIDEBAR_CATS_STORAGE_KEY = "atelier:sidebar:categories:v1";
const SIDEBAR_CATS_PREF_KEY = "sidebarCategories";

let cachedSidebarCats: Record<CategoryId, boolean> | null = null;
const sidebarCatListeners = new Set<(state: Record<CategoryId, boolean>) => void>();

function parseSidebarCats(raw: string): Record<CategoryId, boolean> | null {
  try {
    const parsed = JSON.parse(raw) as Partial<Record<CategoryId, boolean>>;
    return {
      organize: Boolean(parsed.organize),
      tools: Boolean(parsed.tools),
    };
  } catch {
    return null;
  }
}

export function hydrateSidebarFromPreferences(
  prefs: Record<string, string>
): void {
  const fromDb = prefs[SIDEBAR_CATS_PREF_KEY];
  if (fromDb) {
    const parsed = parseSidebarCats(fromDb);
    if (parsed) {
      cachedSidebarCats = parsed;
      sidebarCatListeners.forEach((fn) => fn(parsed));
    }
    return;
  }
  if (typeof window === "undefined") return;
  try {
    const legacy = window.localStorage.getItem(SIDEBAR_CATS_STORAGE_KEY);
    if (!legacy) return;
    const parsed = parseSidebarCats(legacy);
    if (parsed) {
      cachedSidebarCats = parsed;
      sidebarCatListeners.forEach((fn) => fn(parsed));
      if (isTauriRuntime()) {
        void savePreference(SIDEBAR_CATS_PREF_KEY, JSON.stringify(parsed));
        window.localStorage.removeItem(SIDEBAR_CATS_STORAGE_KEY);
      }
    }
  } catch {
    // Ignore storage read errors
  }
}

function loadCategoryState(): Record<CategoryId, boolean> {
  if (cachedSidebarCats) return cachedSidebarCats;
  if (!isTauriRuntime()) {
    try {
      const raw = window.localStorage.getItem(SIDEBAR_CATS_STORAGE_KEY);
      const parsed = raw ? parseSidebarCats(raw) : null;
      if (parsed) {
        cachedSidebarCats = parsed;
        return parsed;
      }
    } catch {
      // Ignore storage read errors
    }
  }
  return { organize: false, tools: false };
}

function saveCategoryState(state: Record<CategoryId, boolean>): void {
  cachedSidebarCats = state;
  if (isTauriRuntime()) {
    void savePreference(SIDEBAR_CATS_PREF_KEY, JSON.stringify(state));
    return;
  }
  try {
    window.localStorage.setItem(SIDEBAR_CATS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage write errors
  }
}

function FolderTreeItem({
  node,
  activeRelDir,
  ashtrayOpen,
  onNavigateDir,
  dragState,
  dropEnabled,
  depth,
}: {
  node: FolderNode;
  activeRelDir: string;
  ashtrayOpen: boolean;
  onNavigateDir: (relDir: string) => void;
  dragState: DragState | null;
  dropEnabled: boolean;
  depth: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const active = !ashtrayOpen && activeRelDir === node.relPath;
  const isDropTarget =
    dragState?.dropKind === "folder" && dragState.dropRelDir === node.relPath;
  const hasChildren = node.children.length > 0;

  return (
    <div>
      <div
        className="flex items-center"
        style={{ paddingLeft: `${depth * 12}px` }}
      >
        {hasChildren ? (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="w-4 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
            style={{ color: "var(--ink-faint)" }}
            aria-label="Toggle subfolder"
          >
            <ChevronRight
              className="w-2.5 h-2.5 stroke-[1.3] transition-transform duration-150"
              style={{
                transform: expanded ? "rotate(90deg)" : "rotate(0deg)",
              }}
            />
          </button>
        ) : (
          <span className="w-4 shrink-0" />
        )}

        <button
          type="button"
          data-drop-kind={dropEnabled ? "folder" : undefined}
          data-drop-rel={dropEnabled ? node.relPath : undefined}
          onClick={() => onNavigateDir(node.relPath)}
          className="flex-1 min-w-0 px-1.5 h-7 flex items-center gap-2 text-left rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
          style={{
            backgroundColor: isDropTarget
              ? "var(--accent-soft)"
              : active
              ? "var(--bg-active)"
              : "transparent",
            color: isDropTarget
              ? "var(--accent)"
              : active
              ? "var(--ink-primary)"
              : "var(--ink-muted)",
            outline: isDropTarget ? "1px solid var(--accent)" : "none",
          }}
        >
          <span
            className="w-1 h-1 rounded-full shrink-0"
            style={{
              backgroundColor:
                active || isDropTarget ? "var(--accent)" : "var(--ink-faint)",
              opacity: active || isDropTarget ? 1 : 0.45,
            }}
          />
          <span
            className="text-[12px] truncate"
            style={{ fontWeight: active || isDropTarget ? 400 : 300 }}
          >
            {node.name}
          </span>
        </button>
      </div>

      {expanded &&
        hasChildren &&
        node.children.map((child) => (
          <FolderTreeItem
            key={child.relPath}
            node={child}
            activeRelDir={activeRelDir}
            ashtrayOpen={ashtrayOpen}
            onNavigateDir={onNavigateDir}
            dragState={dragState}
            dropEnabled={dropEnabled}
            depth={depth + 1}
          />
        ))}
    </div>
  );
}

export function Sidebar({
  t,
  bilingual,
  workspaces,
  activeWorkspaceId,
  onSelectWorkspace,
  onAddWorkspace,
  folderTree,
  activeRelDir,
  onNavigateDir,
  homeOpen,
  onOpenHome,
  moodboardOpen,
  moodboardCount,
  onOpenMoodboard,
  notesOpen,
  notesCount,
  onOpenNotes,
  aiOpen,
  aiCount,
  onOpenAi,
  youtubeOpen,
  youtubeCount,
  onOpenYoutube,
  downloadsOpen,
  downloadsCount,
  onOpenDownloads,
  thisPcOpen,
  onOpenThisPc,
  vaultOpen,
  vaultUnlocked,
  vaultCount,
  onOpenVault,
  activeLibraryBucket,
  libraryCounts,
  libraryFolders,
  onAddLibraryFolder,
  onOpenLibraryBucket,
  calculatorOpen,
  onOpenCalculator,
  focusOpen,
  onOpenFocus,
  expensesOpen,
  onOpenExpenses,
  tasksOpen,
  onOpenTasks,
  bookmarksOpen,
  onOpenBookmarks,
  swatchesOpen,
  onOpenSwatches,
  compareOpen,
  onOpenCompare,
  storageOpen,
  onOpenStorage,
  gitOpen,
  onOpenGit,
  devToolsOpen,
  onOpenDevTools,
  vpnOpen,
  vpnConnected,
  onOpenVpn,
  ashtrayOpen,
  ashtrayCount,
  onOpenAshtray,
  onOpenExplorer,
  collapsed,
  onToggleCollapse,
  dragState,
}: SidebarProps) {
  const [newLibraryOpen, setNewLibraryOpen] = useState(false);
  const [newLibraryName, setNewLibraryName] = useState("");
  const [creatingLibrary, setCreatingLibrary] = useState(false);
  const [libraryCreateError, setLibraryCreateError] = useState<string | null>(null);

  const createLibraryFolder = async () => {
    const name = newLibraryName.trim();
    if (!name || creatingLibrary) return;
    setCreatingLibrary(true);
    setLibraryCreateError(null);
    try {
      await onAddLibraryFolder(name);
      setNewLibraryOpen(false);
      setNewLibraryName("");
    } catch (error) {
      setLibraryCreateError(error instanceof Error ? error.message : String(error));
    } finally {
      setCreatingLibrary(false);
    }
  };
  const [wsOpen, setWsOpen] = useState(false);
  const [treeExpanded, setTreeExpanded] = useState(true);
  const [openCategories, setOpenCategories] =
    useState<Record<CategoryId, boolean>>(loadCategoryState);
  useEffect(() => {
    const onHydrate = (next: Record<CategoryId, boolean>) => {
      setOpenCategories(next);
    };
    sidebarCatListeners.add(onHydrate);
    return () => {
      sidebarCatListeners.delete(onHydrate);
    };
  }, []);
  const [railFlyout, setRailFlyout] = useState<{
    categoryId: CategoryId;
    top: number;
  } | null>(null);

  const wsRef = useRef<HTMLDivElement>(null);
  const flyoutRef = useRef<HTMLDivElement>(null);
  const railTriggerRefs = useRef<Record<CategoryId, HTMLButtonElement | null>>({
    organize: null,
    tools: null,
  });

  const explorerActive =
    !homeOpen &&
    !ashtrayOpen &&
    !youtubeOpen &&
    !moodboardOpen &&
    !notesOpen &&
    !aiOpen &&
    !downloadsOpen &&
    !thisPcOpen &&
    !vaultOpen &&
    !activeLibraryBucket &&
    !calculatorOpen &&
    !focusOpen &&
    !expensesOpen &&
    !tasksOpen &&
    !bookmarksOpen &&
    !swatchesOpen &&
    !compareOpen &&
    !storageOpen &&
    !gitOpen &&
    !devToolsOpen &&
    !vpnOpen;

  useEffect(() => {
    if (collapsed) {
      setWsOpen(false);
    } else {
      setRailFlyout(null);
    }
  }, [collapsed]);

  // Close workspace switcher on outside click or Escape
  useEffect(() => {
    if (!wsOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (!wsRef.current?.contains(e.target as Node)) {
        setWsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setWsOpen(false);
    };
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [wsOpen]);

  // Close collapsed rail flyout on outside click or Escape
  useEffect(() => {
    if (!railFlyout) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (flyoutRef.current?.contains(target)) return;
      const trigger = railTriggerRefs.current[railFlyout.categoryId];
      if (trigger?.contains(target)) return;
      setRailFlyout(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setRailFlyout(null);
      }
    };
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [railFlyout]);

  const toggleCategory = (id: CategoryId) => {
    setOpenCategories((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      saveCategoryState(next);
      return next;
    });
  };

  const toggleRailFlyout = (categoryId: CategoryId) => {
    setRailFlyout((prev) => {
      if (prev?.categoryId === categoryId) return null;
      const btn = railTriggerRefs.current[categoryId];
      const rect = btn?.getBoundingClientRect();
      const rawTop = rect ? rect.top : 160;
      const estimatedHeight = categoryId === "tools" ? 240 : 180;
      const clampedTop = Math.max(
        36,
        Math.min(rawTop, window.innerHeight - estimatedHeight - 16)
      );
      return { categoryId, top: clampedTop };
    });
  };

  const activeWorkspace =
    workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0];

  const isRootDrop =
    dragState?.dropKind === "folder" && dragState.dropRelDir === "";
  const isAshtrayDrop = dragState?.dropKind === "ashtray";
  const isVaultDrop = dragState?.dropKind === "vault";

  // Core studio pillars — always directly accessible
  const coreItems: SidebarNavItem[] = [
    {
      key: "ai",
      active: aiOpen,
      count: aiCount,
      label: t.aiTitle,
      onClick: onOpenAi,
      icon: Sparkles,
    },
    {
      key: "notes",
      active: notesOpen,
      count: notesCount,
      label: t.notesTitle,
      onClick: onOpenNotes,
      icon: StickyNote,
    },
    {
      key: "moodboard",
      active: moodboardOpen,
      count: moodboardCount,
      label: t.moodboardTitle,
      onClick: onOpenMoodboard,
      icon: LayoutDashboard,
    },
    {
      key: "youtube",
      active: youtubeOpen,
      count: youtubeCount,
      label: t.youtubeTitle,
      onClick: onOpenYoutube,
      icon: PlaySquare,
    },
    {
      key: "downloads",
      active: downloadsOpen,
      count: downloadsCount,
      label: t.downloadsTitle,
      onClick: onOpenDownloads,
      icon: Download,
    },
    {
      key: "this-pc",
      active: thisPcOpen,
      count: 0,
      label: t.thisPcTitle,
      onClick: onOpenThisPc,
      icon: Monitor,
    },
    {
      key: "vault",
      active: vaultOpen,
      count: vaultUnlocked ? vaultCount : 0,
      label: t.vaultTitle,
      onClick: onOpenVault,
      icon: vaultUnlocked ? LockOpen : Lock,
    },
  ];

  const libraryItems: (SidebarNavItem & { bucket: LibraryBucket })[] = [
    {
      key: "library-documents",
      bucket: "documents",
      active: activeLibraryBucket === "documents",
      count: libraryCounts.documents,
      label: t.libraryDocuments,
      onClick: () => onOpenLibraryBucket("documents"),
      icon: FileText,
    },
    {
      key: "library-pictures",
      bucket: "pictures",
      active: activeLibraryBucket === "pictures",
      count: libraryCounts.pictures,
      label: t.libraryPictures,
      onClick: () => onOpenLibraryBucket("pictures"),
      icon: ImageIcon,
    },
    {
      key: "library-audio",
      bucket: "audio",
      active: activeLibraryBucket === "audio",
      count: libraryCounts.audio,
      label: t.libraryAudio,
      onClick: () => onOpenLibraryBucket("audio"),
      icon: Music,
    },
    {
      key: "library-videos",
      bucket: "videos",
      active: activeLibraryBucket === "videos",
      count: libraryCounts.videos,
      label: t.libraryVideos,
      onClick: () => onOpenLibraryBucket("videos"),
      icon: Film,
    },
    ...libraryFolders.filter((name) => !["documents", "pictures", "audio", "videos"].includes(name.toLowerCase())).map((name) => ({ key: `library-${name}`, bucket: name, active: activeLibraryBucket === name, count: libraryCounts[name] ?? 0, label: name, onClick: () => onOpenLibraryBucket(name), icon: Folder })),
  ];

  // Categorized secondary modules (collapsible in expanded sidebar, flyout in icon rail)
  const categories: SidebarCategory[] = [
    {
      id: "organize",
      label: t.sidebarOrganize,
      jpLabel: "整理",
      icon: Layers,
      items: [
        {
          key: "tasks",
          active: tasksOpen,
          count: 0,
          label: t.tasksTitle,
          onClick: onOpenTasks,
          icon: CheckSquare,
        },
        {
          key: "focus",
          active: focusOpen,
          count: 0,
          label: t.focusTitle,
          onClick: onOpenFocus,
          icon: Timer,
        },
        {
          key: "expenses",
          active: expensesOpen,
          count: 0,
          label: t.expensesTitle,
          onClick: onOpenExpenses,
          icon: Wallet,
        },
        {
          key: "bookmarks",
          active: bookmarksOpen,
          count: 0,
          label: t.bookmarksTitle,
          onClick: onOpenBookmarks,
          icon: Bookmark,
        },
      ],
    },
    {
      id: "tools",
      label: t.sidebarTools,
      jpLabel: "道具",
      icon: Boxes,
      items: [
        {
          key: "calculator",
          active: calculatorOpen,
          count: 0,
          label: t.calcTitle,
          onClick: onOpenCalculator,
          icon: Calculator,
        },
        {
          key: "swatches",
          active: swatchesOpen,
          count: 0,
          label: t.swatchesTitle,
          onClick: onOpenSwatches,
          icon: Palette,
        },
        {
          key: "compare",
          active: compareOpen,
          count: 0,
          label: t.compareTitle,
          onClick: onOpenCompare,
          icon: GitCompare,
        },
        {
          key: "storage",
          active: storageOpen,
          count: 0,
          label: t.storageTitle,
          onClick: onOpenStorage,
          icon: HardDrive,
        },
        {
          key: "git",
          active: gitOpen,
          count: 0,
          label: t.gitTitle,
          onClick: onOpenGit,
          icon: GitBranch,
        },
        {
          key: "devtools",
          active: devToolsOpen,
          count: 0,
          label: t.devToolsTitle,
          onClick: onOpenDevTools,
          icon: Wrench,
        },
        {
          key: "vpn",
          active: vpnOpen,
          count: vpnConnected ? 1 : 0,
          label: vpnConnected ? `${t.vpnTitle} · ON` : t.vpnTitle,
          onClick: onOpenVpn,
          icon: vpnConnected ? ShieldCheck : Shield,
        },
      ],
    },
  ];

  const activeFlyoutCategory = railFlyout
    ? categories.find((c) => c.id === railFlyout.categoryId) ?? null
    : null;

  return (
    <>
      <aside
        className="atelier-sidebar-shell relative shrink-0 border-r overflow-hidden select-none"
        style={{
          width: collapsed ? 46 : 196,
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--rule)",
        }}
      >
        {/* Collapsed Icon Rail Layer */}
        <div
          aria-hidden={!collapsed}
          inert={!collapsed || undefined}
          className={`w-[46px] h-full absolute inset-y-0 left-0 flex flex-col items-center py-2.5 px-1.5 ${
            collapsed
              ? "atelier-sidebar-layer-enter opacity-100 translate-x-0 pointer-events-auto"
              : "atelier-sidebar-layer opacity-0 -translate-x-2 pointer-events-none"
          }`}
        >
          {/* Top Fixed: Expand, Home, Explorer */}
          <div className="shrink-0 flex flex-col items-center">
            <button
              type="button"
              onClick={onToggleCollapse}
              className="w-8 h-8 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer mb-2"
              style={{ color: "var(--ink-muted)" }}
              title="Expand sidebar"
              aria-label="Expand sidebar"
            >
              <PanelLeftOpen className="w-3.5 h-3.5 stroke-[1.3]" />
            </button>

            <button
              type="button"
              onClick={onOpenHome}
              className="relative w-8 h-8 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer mb-1"
              style={{
                backgroundColor: homeOpen ? "var(--bg-active)" : "transparent",
                color: homeOpen ? "var(--accent)" : "var(--ink-muted)",
              }}
              title={t.homeTitle}
              aria-label={t.homeTitle}
            >
              {homeOpen && (
                <span
                  className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r-[1px]"
                  style={{ backgroundColor: "var(--accent)" }}
                />
              )}
              <Home className="w-3.5 h-3.5 stroke-[1.3]" />
            </button>

            <button
              type="button"
              data-drop-kind={collapsed ? "folder" : undefined}
              data-drop-rel={collapsed ? "" : undefined}
              onClick={onOpenExplorer}
              className="relative w-8 h-8 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
              style={{
                backgroundColor: isRootDrop
                  ? "var(--accent-soft)"
                  : explorerActive
                  ? "var(--bg-active)"
                  : "transparent",
                color:
                  isRootDrop || explorerActive
                    ? "var(--accent)"
                    : "var(--ink-muted)",
                outline: isRootDrop ? "1px solid var(--accent)" : "none",
              }}
              title={
                activeWorkspace
                  ? `${activeWorkspace.name.toLowerCase()} (/)`
                  : "/"
              }
              aria-label={activeWorkspace ? activeWorkspace.name : "Explorer"}
            >
              {explorerActive && (
                <span
                  className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r-[1px]"
                  style={{ backgroundColor: "var(--accent)" }}
                />
              )}
              <Folder className="w-3.5 h-3.5 stroke-[1.3]" />
            </button>

            <div
              className="w-5 border-t my-2"
              style={{ borderColor: "var(--rule)" }}
            />
          </div>

          {/* Middle Scrollable: Core Pillars + Category Flyout Triggers */}
          <div className="flex-1 min-h-0 overflow-y-auto w-full flex flex-col items-center gap-1">
            {coreItems.map((item) => {
              const Icon = item.icon;
              const isVaultTarget = item.key === "vault" && isVaultDrop;
              const titleText =
                item.count > 0 ? `${item.label} (${item.count})` : item.label;
              return (
                <button
                  key={item.key}
                  type="button"
                  data-drop-kind={
                    collapsed && item.key === "vault" ? "vault" : undefined
                  }
                  onClick={() => {
                    setRailFlyout(null);
                    item.onClick();
                  }}
                  className="relative w-8 h-8 shrink-0 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                  style={{
                    backgroundColor: isVaultTarget
                      ? "var(--accent-soft)"
                      : item.active
                      ? "var(--bg-active)"
                      : "transparent",
                    color:
                      isVaultTarget || item.active
                        ? "var(--accent)"
                        : "var(--ink-muted)",
                    outline: isVaultTarget ? "1px solid var(--accent)" : "none",
                  }}
                  title={titleText}
                  aria-label={item.label}
                >
                  {item.active && (
                    <span
                      className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r-[1px]"
                      style={{ backgroundColor: "var(--accent)" }}
                    />
                  )}
                  <Icon className="w-3.5 h-3.5 stroke-[1.3]" />
                </button>
              );
            })}

            <div
              className="w-5 border-t my-1.5 shrink-0"
              style={{ borderColor: "var(--rule)" }}
            />

            {libraryItems.map((item) => {
              const Icon = item.icon;
              const isDropTarget =
                dragState?.dropKind === "library" &&
                dragState.dropRelDir === item.bucket;
              const titleText =
                item.count > 0 ? `${item.label} (${item.count})` : item.label;
              return (
                <button
                  key={item.key}
                  type="button"
                  data-drop-kind={collapsed ? "library" : undefined}
                  data-drop-rel={collapsed ? item.bucket : undefined}
                  onClick={() => {
                    setRailFlyout(null);
                    item.onClick();
                  }}
                  className="relative w-8 h-8 shrink-0 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                  style={{
                    backgroundColor: isDropTarget
                      ? "var(--accent-soft)"
                      : item.active
                      ? "var(--bg-active)"
                      : "transparent",
                    color:
                      isDropTarget || item.active
                        ? "var(--accent)"
                        : "var(--ink-muted)",
                    outline: isDropTarget ? "1px solid var(--accent)" : "none",
                  }}
                  title={titleText}
                  aria-label={item.label}
                >
                  {item.active && (
                    <span
                      className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r-[1px]"
                      style={{ backgroundColor: "var(--accent)" }}
                    />
                  )}
                  <Icon className="w-3.5 h-3.5 stroke-[1.3]" />
                </button>
              );
            })}

            <div
              className="w-5 border-t my-1.5 shrink-0"
              style={{ borderColor: "var(--rule)" }}
            />

            {categories.map((category) => {
              const Icon = category.icon;
              const hasActive = category.items.some((i) => i.active);
              const isOpen = railFlyout?.categoryId === category.id;
              return (
                <button
                  key={category.id}
                  ref={(el) => {
                    railTriggerRefs.current[category.id] = el;
                  }}
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={isOpen}
                  onClick={() => toggleRailFlyout(category.id)}
                  className="relative w-8 h-8 shrink-0 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                  style={{
                    backgroundColor:
                      isOpen || hasActive ? "var(--bg-active)" : "transparent",
                    color:
                      isOpen || hasActive
                        ? "var(--accent)"
                        : "var(--ink-muted)",
                  }}
                  title={`${category.label} (${category.items.length})`}
                  aria-label={category.label}
                >
                  {hasActive && (
                    <span
                      className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r-[1px]"
                      style={{ backgroundColor: "var(--accent)" }}
                    />
                  )}
                  <Icon className="w-3.5 h-3.5 stroke-[1.3]" />
                </button>
              );
            })}
          </div>

          {/* Bottom Pinned: Ashtray Drop Target + Vertical JP Spine */}
          <div className="shrink-0 flex flex-col items-center pt-1.5 w-full">
            <div
              className="w-5 border-t mb-2"
              style={{ borderColor: "var(--rule)" }}
            />

            <button
              type="button"
              data-drop-kind={collapsed ? "ashtray" : undefined}
              onClick={() => {
                setRailFlyout(null);
                onOpenAshtray();
              }}
              className="relative w-8 h-8 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
              style={{
                backgroundColor: isAshtrayDrop
                  ? "var(--accent-soft)"
                  : ashtrayOpen
                  ? "var(--bg-active)"
                  : "transparent",
                color:
                  isAshtrayDrop || ashtrayOpen
                    ? "var(--accent)"
                    : "var(--ink-muted)",
                outline: isAshtrayDrop ? "1px solid var(--accent)" : "none",
              }}
              title={
                ashtrayCount > 0
                  ? `${t.ashtrayTitle} (${ashtrayCount})`
                  : t.ashtrayTitle
              }
              aria-label={t.ashtrayTitle}
            >
              {ashtrayOpen && (
                <span
                  className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r-[1px]"
                  style={{ backgroundColor: "var(--accent)" }}
                />
              )}
              <Flame className="w-3.5 h-3.5 stroke-[1.3]" />
            </button>

            {bilingual && (
              <div
                className="mt-3 pb-1 flex flex-col items-center pointer-events-none"
                style={{ color: "var(--ink-faint)" }}
              >
                <span
                  className="font-jp-display text-[9px] tracking-[0.28em] font-extralight"
                  style={{ writingMode: "vertical-rl" }}
                >
                  {activeWorkspace?.jpLabel || "アトリエ"}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Expanded Sidebar Layer (fixed 196px width prevents text wrap/reflow during animation) */}
        <div
          aria-hidden={collapsed}
          inert={collapsed || undefined}
          className={`w-[196px] h-full flex flex-col px-2.5 py-3 ${
            !collapsed
              ? "atelier-sidebar-layer-enter opacity-100 translate-x-0 pointer-events-auto"
              : "atelier-sidebar-layer opacity-0 -translate-x-3 pointer-events-none"
          }`}
        >
          {/* Compact Workspace Switcher + Collapse Toggle */}
          <div ref={wsRef} className="relative mb-3 shrink-0 flex items-center gap-1">
            <button
              type="button"
              onClick={() => setWsOpen((v) => !v)}
              className="flex-1 min-w-0 px-2.5 py-2 rounded-[3px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
              style={{
                backgroundColor: wsOpen ? "var(--bg-active)" : "transparent",
              }}
            >
              <div className="min-w-0">
                <div
                  className="atelier-title text-[13px] truncate"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {activeWorkspace ? activeWorkspace.name.toLowerCase() : "—"}
                </div>
                {bilingual && activeWorkspace?.jpLabel && (
                  <div
                    className="font-jp-display text-[10px] tracking-[0.14em] font-extralight truncate"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {activeWorkspace.jpLabel}
                  </div>
                )}
              </div>
              <ChevronDown
                className="w-3.5 h-3.5 stroke-[1.3] shrink-0 transition-transform duration-150"
                style={{
                  color: "var(--ink-muted)",
                  transform: wsOpen ? "rotate(180deg)" : "rotate(0deg)",
                }}
              />
            </button>

            <button
              type="button"
              onClick={() => {
                setWsOpen(false);
                onToggleCollapse();
              }}
              className="w-7 h-7 shrink-0 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
              style={{ color: "var(--ink-faint)" }}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose className="w-3.5 h-3.5 stroke-[1.3]" />
            </button>

            {wsOpen && (
              <div
                className="absolute left-0 right-0 top-[calc(100%+4px)] border rounded-[3px] py-1 z-30 backdrop-blur-xl"
                style={{
                  backgroundColor: "var(--bg-glass)",
                  borderColor: "var(--rule-strong)",
                }}
              >
                {workspaces.map((ws) => {
                  const active = ws.id === activeWorkspaceId;
                  return (
                    <button
                      key={ws.id}
                      type="button"
                      onClick={() => {
                        onSelectWorkspace(ws.id);
                        setWsOpen(false);
                      }}
                      className="w-full px-2.5 py-1.5 text-left flex items-center gap-2 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                    >
                      <span
                        className="w-1 h-1 rounded-full shrink-0"
                        style={{
                          backgroundColor: active
                            ? "var(--accent)"
                            : "transparent",
                        }}
                      />
                      <span
                        className="text-[12px] truncate"
                        style={{
                          color: active
                            ? "var(--ink-primary)"
                            : "var(--ink-secondary)",
                          fontWeight: active ? 400 : 300,
                        }}
                      >
                        {ws.name.toLowerCase()}
                      </span>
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
                    setWsOpen(false);
                    onOpenThisPc();
                  }}
                  className="w-full px-2.5 py-1.5 text-left flex items-center justify-between gap-2 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                  style={{ color: thisPcOpen ? "var(--accent)" : "var(--ink-secondary)" }}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Monitor className="w-3 h-3 stroke-[1.4] shrink-0" />
                    <span className="text-[11.5px] font-light truncate">
                      {t.thisPcTitle}
                    </span>
                  </span>
                  <span
                    className="font-mono-tech text-[9px] uppercase"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    OS
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setWsOpen(false);
                    onAddWorkspace();
                  }}
                  className="w-full px-2.5 py-1.5 text-left flex items-center gap-2 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <Plus className="w-3 h-3 stroke-[1.4] shrink-0" />
                  <span className="text-[11.5px] font-light truncate">
                    New Workspace
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Scrollable Navigation Body: Workspace Files, Core Pillars & Categorized Tools */}
          <nav className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-0.5">
            {/* Home + Workspace Folder Tree */}
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={onOpenHome}
                className="w-full px-2.5 h-8 mb-1 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                style={{
                  backgroundColor: homeOpen
                    ? "var(--bg-active)"
                    : "transparent",
                  color: homeOpen ? "var(--ink-primary)" : "var(--ink-muted)",
                }}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Home
                    className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
                    style={{
                      color: homeOpen ? "var(--accent)" : "var(--ink-muted)",
                    }}
                  />
                  <span
                    className="atelier-control text-[11.5px] truncate"
                    style={{ fontWeight: homeOpen ? 500 : 300 }}
                  >
                    {t.homeTitle}
                  </span>
                </span>
                {bilingual && (
                  <span
                    className="font-jp-display text-[9.5px] font-extralight shrink-0"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    概
                  </span>
                )}
              </button>

              <div className="flex items-center">
                <button
                  type="button"
                  onClick={() => setTreeExpanded((v) => !v)}
                  className="w-4 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                  style={{ color: "var(--ink-faint)" }}
                  aria-label="Toggle folder tree"
                  aria-expanded={treeExpanded}
                >
                  <ChevronRight
                    className="w-2.5 h-2.5 stroke-[1.3] transition-transform duration-150"
                    style={{
                      transform: treeExpanded ? "rotate(90deg)" : "rotate(0deg)",
                    }}
                  />
                </button>
                <button
                  type="button"
                  data-drop-kind={!collapsed ? "folder" : undefined}
                  data-drop-rel={!collapsed ? "" : undefined}
                  onClick={() => onNavigateDir("")}
                  className="flex-1 px-1.5 h-7 flex items-center gap-2 text-left rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                  style={{
                    backgroundColor: isRootDrop
                      ? "var(--accent-soft)"
                      : explorerActive && activeRelDir === ""
                      ? "var(--bg-active)"
                      : "transparent",
                    color: isRootDrop
                      ? "var(--accent)"
                      : explorerActive && activeRelDir === ""
                      ? "var(--ink-primary)"
                      : "var(--ink-secondary)",
                    outline: isRootDrop ? "1px solid var(--accent)" : "none",
                  }}
                >
                  <span
                    className="text-[12px] truncate"
                    style={{
                      fontWeight:
                        explorerActive && activeRelDir === "" ? 400 : 300,
                    }}
                  >
                    /
                  </span>
                </button>
              </div>

              {treeExpanded &&
                folderTree.map((node) => (
                  <FolderTreeItem
                    key={node.relPath}
                    node={node}
                    activeRelDir={activeRelDir}
                    ashtrayOpen={!explorerActive}
                    onNavigateDir={onNavigateDir}
                    dragState={dragState}
                    dropEnabled={!collapsed}
                    depth={1}
                  />
                ))}
            </div>

            {/* Core Studio Pillars (Always Visible) */}
            <div
              className="pt-2.5 border-t space-y-0.5"
              style={{ borderColor: "var(--rule)" }}
            >
              <div className="px-2 pb-1 flex items-center justify-between gap-2">
                <div className="flex items-baseline gap-1.5 min-w-0">
                  <span
                    className="font-mono-tech text-[9.5px] uppercase tracking-[0.16em]"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {t.sidebarCore}
                  </span>
                  {bilingual && t.sidebarCore !== "主要" && (
                    <span
                      className="font-jp-display text-[9px] font-extralight tracking-[0.12em] truncate"
                      style={{ color: "var(--ink-faint)", opacity: 0.75 }}
                    >
                      主要
                    </span>
                  )}
                </div>
              </div>

              {coreItems.map((item) => {
                const Icon = item.icon;
                const isVaultTarget = item.key === "vault" && isVaultDrop;
                return (
                  <button
                    key={item.key}
                    type="button"
                    data-drop-kind={
                      !collapsed && item.key === "vault" ? "vault" : undefined
                    }
                    onClick={item.onClick}
                    className="w-full px-2.5 h-8 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                    style={{
                      backgroundColor: isVaultTarget
                        ? "var(--accent-soft)"
                        : item.active
                        ? "var(--bg-active)"
                        : "transparent",
                      color: isVaultTarget
                        ? "var(--accent)"
                        : item.active
                        ? "var(--ink-primary)"
                        : "var(--ink-muted)",
                      outline: isVaultTarget ? "1px solid var(--accent)" : "none",
                    }}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Icon
                        className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
                        style={{ color: "var(--accent)" }}
                      />
                      <span
                        className="atelier-control text-[11.5px] truncate"
                        style={{ fontWeight: item.active ? 500 : 300 }}
                      >
                        {item.label}
                      </span>
                    </span>

                    {item.count > 0 && (
                      <span
                        className="font-mono-tech text-[10px] shrink-0"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        {String(item.count).padStart(2, "0")}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Shared Library Buckets (Always Visible — Not Collapsible) */}
            <div
              className="pt-2.5 border-t space-y-0.5"
              style={{ borderColor: "var(--rule)" }}
            >
              <div className="px-2 pb-1 flex items-center justify-between gap-2">
                <div className="flex items-baseline gap-1.5 min-w-0">
                  <span
                    className="font-mono-tech text-[9.5px] uppercase tracking-[0.16em]"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {t.sidebarLibrary}
                  </span>
                  {bilingual && t.sidebarLibrary !== "書庫" && (
                    <span
                      className="font-jp-display text-[9px] font-extralight tracking-[0.12em] truncate"
                      style={{ color: "var(--ink-faint)", opacity: 0.75 }}
                    >
                      書庫
                    </span>
                  )}
                </div>
                <button type="button" title="Add Library folder" onClick={() => { setNewLibraryName(""); setLibraryCreateError(null); setNewLibraryOpen(true); }} className="w-5 h-5 rounded hover:bg-[var(--bg-hover)] flex items-center justify-center" style={{ color: "var(--ink-muted)" }}><Plus className="w-3 h-3" /></button>
              </div>

              {libraryItems.map((item) => {
                const Icon = item.icon;
                const isDropTarget =
                  dragState?.dropKind === "library" &&
                  dragState.dropRelDir === item.bucket;
                return (
                  <button
                    key={item.key}
                    type="button"
                    data-drop-kind={!collapsed ? "library" : undefined}
                    data-drop-rel={!collapsed ? item.bucket : undefined}
                    onClick={item.onClick}
                    className="w-full px-2.5 h-8 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                    style={{
                      backgroundColor: isDropTarget
                        ? "var(--accent-soft)"
                        : item.active
                        ? "var(--bg-active)"
                        : "transparent",
                      color: isDropTarget
                        ? "var(--accent)"
                        : item.active
                        ? "var(--ink-primary)"
                        : "var(--ink-muted)",
                      outline: isDropTarget ? "1px solid var(--accent)" : "none",
                    }}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Icon
                        className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
                        style={{ color: "var(--accent)" }}
                      />
                      <span
                        className="atelier-control text-[11.5px] truncate"
                        style={{
                          fontWeight: item.active || isDropTarget ? 500 : 300,
                        }}
                      >
                        {item.label}
                      </span>
                    </span>

                    {item.count > 0 && (
                      <span
                        className="font-mono-tech text-[10px] shrink-0"
                        style={{
                          color: isDropTarget ? "var(--accent)" : "var(--ink-faint)",
                        }}
                      >
                        {String(item.count).padStart(2, "0")}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Collapsible Categories (Organize & Tools) */}
            <div
              className="pt-2 border-t space-y-1"
              style={{ borderColor: "var(--rule)" }}
            >
              {categories.map((category) => {
                const isOpen = openCategories[category.id];
                const hasActive = category.items.some((i) => i.active);
                const showJp = bilingual && category.label !== category.jpLabel;

                return (
                  <div key={category.id}>
                    <button
                      type="button"
                      onClick={() => toggleCategory(category.id)}
                      aria-expanded={isOpen}
                      className="w-full px-1.5 h-7 rounded-[2px] flex items-center justify-between gap-1.5 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                      style={{
                        color:
                          hasActive && !isOpen
                            ? "var(--ink-primary)"
                            : "var(--ink-muted)",
                      }}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <ChevronRight
                          className="w-2.5 h-2.5 stroke-[1.4] shrink-0 transition-transform duration-150"
                          style={{
                            color:
                              hasActive && !isOpen
                                ? "var(--accent)"
                                : "var(--ink-faint)",
                            transform: isOpen ? "rotate(90deg)" : "rotate(0deg)",
                          }}
                        />
                        <span className="font-mono-tech text-[9.5px] uppercase tracking-[0.16em] truncate">
                          {category.label}
                        </span>
                        {showJp && (
                          <span
                            className="font-jp-display text-[9px] font-extralight tracking-[0.12em] shrink-0"
                            style={{ color: "var(--ink-faint)", opacity: 0.75 }}
                          >
                            {category.jpLabel}
                          </span>
                        )}
                      </span>

                      <span className="flex items-center gap-1.5 shrink-0 pr-0.5">
                        {hasActive && !isOpen && (
                          <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{ backgroundColor: "var(--accent)" }}
                          />
                        )}
                        <span
                          className="font-mono-tech text-[9.5px]"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {String(category.items.length).padStart(2, "0")}
                        </span>
                      </span>
                    </button>

                    {isOpen && (
                      <div
                        className="mt-0.5 ml-[10px] pl-1.5 border-l space-y-0.5"
                        style={{ borderColor: "var(--rule)" }}
                      >
                        {category.items.map((item) => {
                          const Icon = item.icon;
                          return (
                            <button
                              key={item.key}
                              type="button"
                              onClick={item.onClick}
                              className="w-full px-2 h-7 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                              style={{
                                backgroundColor: item.active
                                  ? "var(--bg-active)"
                                  : "transparent",
                                color: item.active
                                  ? "var(--ink-primary)"
                                  : "var(--ink-muted)",
                              }}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <Icon
                                  className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
                                  style={{
                                    color: item.active
                                      ? "var(--accent)"
                                      : "var(--ink-faint)",
                                  }}
                                />
                                <span
                                  className="atelier-control text-[11.5px] truncate"
                                  style={{ fontWeight: item.active ? 500 : 300 }}
                                >
                                  {item.label}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </nav>

          {/* Pinned Footer: Always-Reachable Ashtray Drop Target + Street Mark */}
          <div
            className="shrink-0 pt-2 mt-2 border-t"
            style={{ borderColor: "var(--rule)" }}
          >
            <button
              type="button"
              data-drop-kind={!collapsed ? "ashtray" : undefined}
              onClick={onOpenAshtray}
              className="w-full px-2.5 h-8 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
              style={{
                backgroundColor: isAshtrayDrop
                  ? "var(--accent-soft)"
                  : ashtrayOpen
                  ? "var(--bg-active)"
                  : "transparent",
                color: isAshtrayDrop
                  ? "var(--accent)"
                  : ashtrayOpen
                  ? "var(--ink-primary)"
                  : "var(--ink-muted)",
                outline: isAshtrayDrop ? "1px solid var(--accent)" : "none",
              }}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Flame
                  className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
                  style={{ color: "var(--accent)" }}
                />
                <span
                  className="atelier-control text-[11.5px] truncate"
                  style={{
                    fontWeight: ashtrayOpen || isAshtrayDrop ? 500 : 300,
                  }}
                >
                  {t.ashtrayTitle}
                </span>
              </span>

              {ashtrayCount > 0 && (
                <span
                  className="font-mono-tech text-[10px] shrink-0"
                  style={{
                    color: isAshtrayDrop ? "var(--accent)" : "var(--ink-faint)",
                  }}
                >
                  {String(ashtrayCount).padStart(2, "0")}
                </span>
              )}
            </button>

            {/* Bottom Japanese Street-Tag & Vertical Zine Spine Anchor */}
            <SidebarStreetMark
              jpLabel={activeWorkspace?.jpLabel || "アトリエ"}
              bilingual={bilingual}
            />
          </div>
        </div>
      </aside>
      {newLibraryOpen && (
        <Modal title="New Library folder" size="sm" onClose={() => !creatingLibrary && setNewLibraryOpen(false)}>
          <form className="p-4 space-y-3" onSubmit={(event) => { event.preventDefault(); void createLibraryFolder(); }}>
            <Input autoFocus value={newLibraryName} onChange={(event) => setNewLibraryName(event.target.value)} placeholder="Folder name" aria-label="Library folder name" />
            {libraryCreateError && <p className="text-xs" style={{ color: "var(--accent)" }}>{libraryCreateError}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" type="button" onClick={() => setNewLibraryOpen(false)}>{t.newFileCancel}</Button>
              <Button variant="primary" type="submit" disabled={!newLibraryName.trim() || creatingLibrary}>{creatingLibrary ? "Creating…" : "Create folder"}</Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Collapsed Rail Category Flyout Portal */}
      {collapsed &&
        railFlyout &&
        activeFlyoutCategory &&
        createPortal(
          <div
            ref={flyoutRef}
            role="menu"
            className="atelier-modal fixed z-50 min-w-[184px] py-1.5 border backdrop-blur-xl select-none"
            style={{
              left: 52,
              top: railFlyout.top,
              backgroundColor: "var(--bg-glass)",
              borderColor: "var(--rule-strong)",
              boxShadow: "0 10px 28px rgba(0,0,0,0.22)",
            }}
          >
            <div
              className="px-2.5 pb-1.5 mb-1 border-b flex items-baseline justify-between gap-2"
              style={{ borderColor: "var(--rule)" }}
            >
              <span
                className="font-mono-tech text-[9.5px] uppercase tracking-[0.16em]"
                style={{ color: "var(--ink-muted)" }}
              >
                {activeFlyoutCategory.label}
              </span>
              {bilingual &&
                activeFlyoutCategory.label !== activeFlyoutCategory.jpLabel && (
                  <span
                    className="font-jp-display text-[9px] font-extralight tracking-[0.12em]"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {activeFlyoutCategory.jpLabel}
                  </span>
                )}
            </div>

            <div className="px-1 space-y-0.5">
              {activeFlyoutCategory.items.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setRailFlyout(null);
                      item.onClick();
                    }}
                    className="w-full px-2 h-7 rounded-[2px] flex items-center gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                    style={{
                      backgroundColor: item.active
                        ? "var(--bg-active)"
                        : "transparent",
                      color: item.active
                        ? "var(--ink-primary)"
                        : "var(--ink-secondary)",
                    }}
                  >
                    <Icon
                      className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
                      style={{
                        color: item.active
                          ? "var(--accent)"
                          : "var(--ink-faint)",
                      }}
                    />
                    <span
                      className="atelier-control text-[11.5px] truncate"
                      style={{ fontWeight: item.active ? 500 : 300 }}
                    >
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
