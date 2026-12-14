import { useEffect, useState } from "react";
import {
  Bookmark,
  Calculator,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Download,
  Flame,
  Folder,
  GitBranch,
  GitCompare,
  HardDrive,
  Home,
  LayoutDashboard,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  PlaySquare,
  Plus,
  Sparkles,
  StickyNote,
  Timer,
  Wallet,
  Wrench,
} from "lucide-react";
import type { Dictionary } from "../i18n";
import type { DragState, FolderNode, WorkspaceEntry } from "../types";
import { SidebarStreetMark } from "./ZineArt";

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
  ashtrayOpen: boolean;
  ashtrayCount: number;
  onOpenAshtray: () => void;
  onOpenExplorer: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  dragState: DragState | null;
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
  ashtrayOpen,
  ashtrayCount,
  onOpenAshtray,
  onOpenExplorer,
  collapsed,
  onToggleCollapse,
  dragState,
}: SidebarProps) {
  const [wsOpen, setWsOpen] = useState(false);
  const [treeExpanded, setTreeExpanded] = useState(true);
  const explorerActive =
    !homeOpen &&
    !ashtrayOpen &&
    !youtubeOpen &&
    !moodboardOpen &&
    !notesOpen &&
    !aiOpen &&
    !downloadsOpen &&
    !calculatorOpen &&
    !focusOpen &&
    !expensesOpen &&
    !tasksOpen &&
    !bookmarksOpen &&
    !swatchesOpen &&
    !compareOpen &&
    !storageOpen &&
    !gitOpen &&
    !devToolsOpen;

  useEffect(() => {
    if (collapsed) {
      setWsOpen(false);
    }
  }, [collapsed]);

  const activeWorkspace =
    workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0];

  const isRootDrop =
    dragState?.dropKind === "folder" && dragState.dropRelDir === "";
  const isAshtrayDrop = dragState?.dropKind === "ashtray";

  const railItems = [
    {
      key: "ai",
      active: aiOpen,
      count: aiCount,
      label: t.aiTitle,
      onClick: onOpenAi,
      icon: Sparkles,
      isDrop: false,
      dropKind: undefined as string | undefined,
    },
    {
      key: "notes",
      active: notesOpen,
      count: notesCount,
      label: t.notesTitle,
      onClick: onOpenNotes,
      icon: StickyNote,
      isDrop: false,
      dropKind: undefined as string | undefined,
    },
    {
      key: "moodboard",
      active: moodboardOpen,
      count: moodboardCount,
      label: t.moodboardTitle,
      onClick: onOpenMoodboard,
      icon: LayoutDashboard,
      isDrop: false,
      dropKind: undefined as string | undefined,
    },
    {
      key: "youtube",
      active: youtubeOpen,
      count: youtubeCount,
      label: t.youtubeTitle,
      onClick: onOpenYoutube,
      icon: PlaySquare,
      isDrop: false,
      dropKind: undefined as string | undefined,
    },
    {
      key: "downloads",
      active: downloadsOpen,
      count: downloadsCount,
      label: "Downloads",
      onClick: onOpenDownloads,
      icon: Download,
      isDrop: false,
      dropKind: undefined as string | undefined,
    },
    {
      key: "calculator",
      active: calculatorOpen,
      count: 0,
      label: t.calcTitle,
      onClick: onOpenCalculator,
      icon: Calculator,
      isDrop: false,
      dropKind: undefined as string | undefined,
    },
    {
      key: "focus",
      active: focusOpen,
      count: 0,
      label: t.focusTitle,
      onClick: onOpenFocus,
      icon: Timer,
      isDrop: false,
      dropKind: undefined as string | undefined,
    },
    {
      key: "expenses",
      active: expensesOpen,
      count: 0,
      label: t.expensesTitle,
      onClick: onOpenExpenses,
      icon: Wallet,
      isDrop: false,
      dropKind: undefined as string | undefined,
    },
    {
      key: "tasks",
      active: tasksOpen,
      count: 0,
      label: "Tasks",
      onClick: onOpenTasks,
      icon: CheckSquare,
      isDrop: false,
      dropKind: undefined as string | undefined,
    },
    {
      key: "bookmarks",
      active: bookmarksOpen,
      count: 0,
      label: "Bookmarks",
      onClick: onOpenBookmarks,
      icon: Bookmark,
      isDrop: false,
      dropKind: undefined as string | undefined,
    },
    {
      key: "swatches",
      active: swatchesOpen,
      count: 0,
      label: "Swatches",
      onClick: onOpenSwatches,
      icon: Palette,
      isDrop: false,
      dropKind: undefined as string | undefined,
    },
    {
      key: "compare",
      active: compareOpen,
      count: 0,
      label: "Compare",
      onClick: onOpenCompare,
      icon: GitCompare,
      isDrop: false,
      dropKind: undefined as string | undefined,
    },
    {
      key: "storage",
      active: storageOpen,
      count: 0,
      label: "Storage",
      onClick: onOpenStorage,
      icon: HardDrive,
      isDrop: false,
      dropKind: undefined as string | undefined,
    },
    {
      key: "git",
      active: gitOpen,
      count: 0,
      label: "Git",
      onClick: onOpenGit,
      icon: GitBranch,
      isDrop: false,
      dropKind: undefined as string | undefined,
    },
    {
      key: "devtools",
      active: devToolsOpen,
      count: 0,
      label: "Dev Tools",
      onClick: onOpenDevTools,
      icon: Wrench,
      isDrop: false,
      dropKind: undefined as string | undefined,
    },
    {
      key: "ashtray",
      active: ashtrayOpen,
      count: ashtrayCount,
      label: t.ashtrayTitle,
      onClick: onOpenAshtray,
      icon: Flame,
      isDrop: isAshtrayDrop,
      dropKind: "ashtray",
    },
  ];

  return (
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
            activeWorkspace ? `${activeWorkspace.name.toLowerCase()} (/)` : "/"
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

        <div className="flex flex-col items-center gap-1">
          {railItems.map((item) => {
            const Icon = item.icon;
            const titleText =
              item.count > 0 ? `${item.label} (${item.count})` : item.label;
            return (
              <button
                key={item.key}
                type="button"
                data-drop-kind={collapsed ? item.dropKind : undefined}
                onClick={item.onClick}
                className="relative w-8 h-8 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                style={{
                  backgroundColor: item.isDrop
                    ? "var(--accent-soft)"
                    : item.active
                    ? "var(--bg-active)"
                    : "transparent",
                  color:
                    item.isDrop || item.active
                      ? "var(--accent)"
                      : "var(--ink-muted)",
                  outline: item.isDrop ? "1px solid var(--accent)" : "none",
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
        </div>

        {bilingual && (
          <div
            className="mt-auto pb-1 flex flex-col items-center pointer-events-none"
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
      <div className="relative mb-4 flex items-center gap-1">
        <button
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
                  onClick={() => {
                    onSelectWorkspace(ws.id);
                    setWsOpen(false);
                  }}
                  className="w-full px-2.5 py-1.5 text-left flex items-center gap-2 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                >
                  <span
                    className="w-1 h-1 rounded-full shrink-0"
                    style={{
                      backgroundColor: active ? "var(--accent)" : "transparent",
                    }}
                  />
                  <span
                    className="text-[12px] truncate"
                    style={{
                      color: active ? "var(--ink-primary)" : "var(--ink-secondary)",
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
              onClick={() => {
                setWsOpen(false);
                onAddWorkspace();
              }}
              className="w-full px-2.5 py-1.5 text-left flex items-center gap-2 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
            >
              <Plus className="w-3 h-3 stroke-[1.4] shrink-0" />
              <span className="text-[11.5px] font-light truncate">
                {t.settingsChangeFolder}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Home Overview Entry + Minimalist Collapsible Folder Tree */}
      <nav className="flex-1 overflow-y-auto space-y-0.5">
        <button
          type="button"
          onClick={onOpenHome}
          className="w-full px-2.5 h-8 mb-1.5 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
          style={{
            backgroundColor: homeOpen ? "var(--bg-active)" : "transparent",
            color: homeOpen ? "var(--ink-primary)" : "var(--ink-muted)",
          }}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Home
              className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
              style={{ color: homeOpen ? "var(--accent)" : "var(--ink-muted)" }}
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
            onClick={() => setTreeExpanded((v) => !v)}
            className="w-4 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
            style={{ color: "var(--ink-faint)" }}
            aria-label="Toggle folder tree"
          >
            <ChevronRight
              className="w-2.5 h-2.5 stroke-[1.3] transition-transform duration-150"
              style={{
                transform: treeExpanded ? "rotate(90deg)" : "rotate(0deg)",
              }}
            />
          </button>
          <button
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
                fontWeight: explorerActive && activeRelDir === "" ? 400 : 300,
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
      </nav>

      {/* AI + Notes + Moodboard + Embedded YouTube + Ashtray Section */}
      <div className="pt-2.5 mt-2 border-t space-y-0.5" style={{ borderColor: "var(--rule)" }}>
        <button
          onClick={onOpenAi}
          className="w-full px-2.5 h-8 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
          style={{
            backgroundColor: aiOpen ? "var(--bg-active)" : "transparent",
            color: aiOpen ? "var(--ink-primary)" : "var(--ink-muted)",
          }}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Sparkles
              className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
              style={{ color: "var(--accent)" }}
            />
            <span
              className="atelier-control text-[11.5px] truncate"
              style={{ fontWeight: aiOpen ? 500 : 300 }}
            >
              {t.aiTitle}
            </span>
          </span>

          {aiCount > 0 && (
            <span
              className="font-mono-tech text-[10px] shrink-0"
              style={{ color: "var(--ink-faint)" }}
            >
              {String(aiCount).padStart(2, "0")}
            </span>
          )}
        </button>

        <button
          onClick={onOpenNotes}
          className="w-full px-2.5 h-8 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
          style={{
            backgroundColor: notesOpen ? "var(--bg-active)" : "transparent",
            color: notesOpen ? "var(--ink-primary)" : "var(--ink-muted)",
          }}
        >
          <span className="flex items-center gap-2 min-w-0">
            <StickyNote
              className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
              style={{ color: "var(--accent)" }}
            />
            <span
              className="atelier-control text-[11.5px] truncate"
              style={{ fontWeight: notesOpen ? 500 : 300 }}
            >
              {t.notesTitle}
            </span>
          </span>

          {notesCount > 0 && (
            <span
              className="font-mono-tech text-[10px] shrink-0"
              style={{ color: "var(--ink-faint)" }}
            >
              {String(notesCount).padStart(2, "0")}
            </span>
          )}
        </button>

        <button
          onClick={onOpenMoodboard}
          className="w-full px-2.5 h-8 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
          style={{
            backgroundColor: moodboardOpen ? "var(--bg-active)" : "transparent",
            color: moodboardOpen ? "var(--ink-primary)" : "var(--ink-muted)",
          }}
        >
          <span className="flex items-center gap-2 min-w-0">
            <LayoutDashboard
              className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
              style={{ color: "var(--accent)" }}
            />
            <span
              className="atelier-control text-[11.5px] truncate"
              style={{ fontWeight: moodboardOpen ? 500 : 300 }}
            >
              {t.moodboardTitle}
            </span>
          </span>

          {moodboardCount > 0 && (
            <span
              className="font-mono-tech text-[10px] shrink-0"
              style={{ color: "var(--ink-faint)" }}
            >
              {String(moodboardCount).padStart(2, "0")}
            </span>
          )}
        </button>

        <button
          onClick={onOpenYoutube}
          className="w-full px-2.5 h-8 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
          style={{
            backgroundColor: youtubeOpen ? "var(--bg-active)" : "transparent",
            color: youtubeOpen ? "var(--ink-primary)" : "var(--ink-muted)",
          }}
        >
          <span className="flex items-center gap-2 min-w-0">
            <PlaySquare
              className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
              style={{ color: "var(--accent)" }}
            />
            <span
              className="atelier-control text-[11.5px] truncate"
              style={{ fontWeight: youtubeOpen ? 500 : 300 }}
            >
              {t.youtubeTitle}
            </span>
          </span>

          {youtubeCount > 0 && (
            <span
              className="font-mono-tech text-[10px] shrink-0"
              style={{ color: "var(--ink-faint)" }}
            >
              {String(youtubeCount).padStart(2, "0")}
            </span>
          )}
        </button>

        <button
          onClick={onOpenDownloads}
          className="w-full px-2.5 h-8 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
          style={{
            backgroundColor: downloadsOpen ? "var(--bg-active)" : "transparent",
            color: downloadsOpen ? "var(--ink-primary)" : "var(--ink-muted)",
          }}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Download
              className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
              style={{ color: "var(--accent)" }}
            />
            <span
              className="atelier-control text-[11.5px] truncate"
              style={{ fontWeight: downloadsOpen ? 500 : 300 }}
            >
              Downloads
            </span>
          </span>

          {downloadsCount > 0 && (
            <span
              className="font-mono-tech text-[10px] shrink-0"
              style={{ color: "var(--ink-faint)" }}
            >
              {String(downloadsCount).padStart(2, "0")}
            </span>
          )}
        </button>

        <button
          onClick={onOpenCalculator}
          className="w-full px-2.5 h-8 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
          style={{
            backgroundColor: calculatorOpen ? "var(--bg-active)" : "transparent",
            color: calculatorOpen ? "var(--ink-primary)" : "var(--ink-muted)",
          }}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Calculator
              className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
              style={{ color: "var(--accent)" }}
            />
            <span
              className="atelier-control text-[11.5px] truncate"
              style={{ fontWeight: calculatorOpen ? 500 : 300 }}
            >
              {t.calcTitle}
            </span>
          </span>
        </button>

        <button
          onClick={onOpenFocus}
          className="w-full px-2.5 h-8 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
          style={{
            backgroundColor: focusOpen ? "var(--bg-active)" : "transparent",
            color: focusOpen ? "var(--ink-primary)" : "var(--ink-muted)",
          }}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Timer
              className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
              style={{ color: "var(--accent)" }}
            />
            <span
              className="atelier-control text-[11.5px] truncate"
              style={{ fontWeight: focusOpen ? 500 : 300 }}
            >
              {t.focusTitle}
            </span>
          </span>
        </button>

        <button
          onClick={onOpenExpenses}
          className="w-full px-2.5 h-8 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
          style={{
            backgroundColor: expensesOpen ? "var(--bg-active)" : "transparent",
            color: expensesOpen ? "var(--ink-primary)" : "var(--ink-muted)",
          }}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Wallet
              className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
              style={{ color: "var(--accent)" }}
            />
            <span
              className="atelier-control text-[11.5px] truncate"
              style={{ fontWeight: expensesOpen ? 500 : 300 }}
            >
              {t.expensesTitle}
            </span>
          </span>
        </button>

        {[
          { key: "tasks", active: tasksOpen, label: "Tasks", onClick: onOpenTasks, Icon: CheckSquare },
          { key: "bookmarks", active: bookmarksOpen, label: "Bookmarks", onClick: onOpenBookmarks, Icon: Bookmark },
          { key: "swatches", active: swatchesOpen, label: "Swatches", onClick: onOpenSwatches, Icon: Palette },
          { key: "compare", active: compareOpen, label: "Compare", onClick: onOpenCompare, Icon: GitCompare },
          { key: "storage", active: storageOpen, label: "Storage", onClick: onOpenStorage, Icon: HardDrive },
          { key: "git", active: gitOpen, label: "Git", onClick: onOpenGit, Icon: GitBranch },
          { key: "devtools", active: devToolsOpen, label: "Dev Tools", onClick: onOpenDevTools, Icon: Wrench },
        ].map(({ key, active, label, onClick, Icon }) => (
          <button
            key={key}
            onClick={onClick}
            className="w-full px-2.5 h-7 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
            style={{
              backgroundColor: active ? "var(--bg-active)" : "transparent",
              color: active ? "var(--ink-primary)" : "var(--ink-muted)",
            }}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Icon
                className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
                style={{ color: active ? "var(--accent)" : "var(--ink-faint)" }}
              />
              <span
                className="atelier-control text-[11.5px] truncate"
                style={{ fontWeight: active ? 500 : 300 }}
              >
                {label}
              </span>
            </span>
          </button>
        ))}

        <button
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
              style={{ fontWeight: ashtrayOpen || isAshtrayDrop ? 500 : 300 }}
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
      </div>

      {/* Bottom Japanese Street-Tag & Vertical Zine Spine Anchor */}
      <SidebarStreetMark
        jpLabel={activeWorkspace?.jpLabel || "アトリエ"}
        bilingual={bilingual}
      />
      </div>
    </aside>
  );
}
