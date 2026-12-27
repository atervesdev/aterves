import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Flame } from "lucide-react";
import { getModulesSnapshot, subscribeModules } from "../registry";
import { SidebarStreetMark } from "./ZineArt";
import { CollapsedIconRail } from "./sidebar/CollapsedIconRail";
import { WorkspaceFolderTree } from "./sidebar/FolderTreeItem";
import {
  buildLibraryNavItems,
  LibrarySection,
  NewLibraryFolderModal,
} from "./sidebar/LibrarySection";
import {
  buildSidebarPluginSections,
  CollapsedRailFlyout,
  CorePillarsSection,
  PluginCategoriesSection,
} from "./sidebar/SidebarPluginSections";
import {
  hydrateSidebarFromPreferences,
  loadCategoryState,
  saveCategoryState,
  subscribeSidebarCategories,
} from "./sidebar/sidebarStorage";
import type { CategoryId, SidebarProps } from "./sidebar/types";
import { WorkspaceSwitcher } from "./sidebar/WorkspaceSwitcher";

export { hydrateSidebarFromPreferences };

export function Sidebar({
  t,
  bilingual,
  workspaces,
  activeWorkspaceId,
  onSelectWorkspace,
  onAddWorkspace,
  onCloneWorkspace,
  showGitIndicators = false,
  folderTree,
  activeRelDir,
  onNavigateDir,
  homeOpen,
  onOpenHome,
  thisPcOpen,
  onOpenThisPc,
  activeLibraryBucket,
  libraryCounts,
  libraryFolders,
  onAddLibraryFolder,
  onOpenLibraryBucket,
  vaultUnlocked,
  vpnConnected,
  ashtrayOpen,
  ashtrayCount,
  onOpenAshtray,
  onOpenExplorer,
  collapsed,
  onToggleCollapse,
  dragState,
  activePluginId,
  onOpenPlugin,
  pluginCounts,
}: SidebarProps) {
  const [newLibraryOpen, setNewLibraryOpen] = useState(false);
  const [openCategories, setOpenCategories] =
    useState<Record<CategoryId, boolean>>(loadCategoryState);
  const [railFlyout, setRailFlyout] = useState<{
    categoryId: CategoryId;
    top: number;
  } | null>(null);

  const flyoutRef = useRef<HTMLDivElement>(null);
  const railTriggerRefs = useRef<Record<CategoryId, HTMLButtonElement | null>>({
    organize: null,
    tools: null,
  });

  useEffect(() => subscribeSidebarCategories(setOpenCategories), []);

  useEffect(() => {
    if (!collapsed) {
      setRailFlyout(null);
    }
  }, [collapsed]);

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

  const explorerActive =
    !homeOpen &&
    !ashtrayOpen &&
    !thisPcOpen &&
    !activeLibraryBucket &&
    !activePluginId;

  const activeWorkspace =
    workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0];

  const isRootDrop =
    dragState?.dropKind === "folder" && dragState.dropRelDir === "";
  const isAshtrayDrop = dragState?.dropKind === "ashtray";
  const isVaultDrop = dragState?.dropKind === "vault";

  const registeredModules = useSyncExternalStore(
    subscribeModules,
    getModulesSnapshot
  );

  const { coreItems, categories } = buildSidebarPluginSections({
    modules: registeredModules,
    t,
    activePluginId,
    onOpenPlugin,
    pluginCounts,
    vaultUnlocked,
    vpnConnected,
  });

  const libraryItems = buildLibraryNavItems({
    t,
    activeLibraryBucket,
    libraryCounts,
    libraryFolders,
    onOpenLibraryBucket,
  });

  const activeFlyoutCategory = railFlyout
    ? categories.find((c) => c.id === railFlyout.categoryId) ?? null
    : null;

  return (
    <>
      <aside
        className="aterves-sidebar-shell relative shrink-0 border-r overflow-hidden select-none"
        style={{
          width: collapsed ? 46 : 196,
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--rule)",
        }}
      >
        <CollapsedIconRail
          t={t}
          bilingual={bilingual}
          collapsed={collapsed}
          onToggleCollapse={onToggleCollapse}
          homeOpen={homeOpen}
          onOpenHome={onOpenHome}
          explorerActive={explorerActive}
          onOpenExplorer={onOpenExplorer}
          activeWorkspace={activeWorkspace}
          coreItems={coreItems}
          libraryItems={libraryItems}
          categories={categories}
          dragState={dragState}
          isRootDrop={isRootDrop}
          isVaultDrop={isVaultDrop}
          isAshtrayDrop={isAshtrayDrop}
          ashtrayOpen={ashtrayOpen}
          ashtrayCount={ashtrayCount}
          onOpenAshtray={onOpenAshtray}
          railFlyoutCategoryId={railFlyout?.categoryId ?? null}
          railTriggerRefs={railTriggerRefs}
          onToggleRailFlyout={toggleRailFlyout}
          onCloseRailFlyout={() => setRailFlyout(null)}
        />

        {/* Expanded Sidebar Layer (fixed 196px width prevents text wrap/reflow during animation) */}
        <div
          aria-hidden={collapsed}
          inert={collapsed || undefined}
          className={`w-[196px] h-full flex flex-col px-2.5 py-3 ${
            !collapsed
              ? "aterves-sidebar-layer-enter opacity-100 translate-x-0 pointer-events-auto"
              : "aterves-sidebar-layer opacity-0 -translate-x-3 pointer-events-none"
          }`}
        >
          <WorkspaceSwitcher
            t={t}
            bilingual={bilingual}
            workspaces={workspaces}
            activeWorkspaceId={activeWorkspaceId}
            activeWorkspace={activeWorkspace}
            showGitIndicators={showGitIndicators}
            thisPcOpen={thisPcOpen}
            collapsed={collapsed}
            onSelectWorkspace={onSelectWorkspace}
            onOpenThisPc={onOpenThisPc}
            onAddWorkspace={onAddWorkspace}
            onCloneWorkspace={onCloneWorkspace}
            onToggleCollapse={onToggleCollapse}
          />

          <nav className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-0.5">
            <WorkspaceFolderTree
              t={t}
              bilingual={bilingual}
              homeOpen={homeOpen}
              onOpenHome={onOpenHome}
              explorerActive={explorerActive}
              activeRelDir={activeRelDir}
              onNavigateDir={onNavigateDir}
              folderTree={folderTree}
              dragState={dragState}
              collapsed={collapsed}
              isRootDrop={isRootDrop}
            />

            <CorePillarsSection
              t={t}
              bilingual={bilingual}
              coreItems={coreItems}
              collapsed={collapsed}
              isVaultDrop={isVaultDrop}
            />

            <LibrarySection
              t={t}
              bilingual={bilingual}
              libraryItems={libraryItems}
              dragState={dragState}
              collapsed={collapsed}
              onOpenNewLibraryModal={() => setNewLibraryOpen(true)}
            />

            <PluginCategoriesSection
              categories={categories}
              openCategories={openCategories}
              bilingual={bilingual}
              onToggleCategory={toggleCategory}
            />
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
                  className="aterves-control text-[11.5px] truncate"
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

            <SidebarStreetMark
              jpLabel={activeWorkspace?.jpLabel || "アテルヴェス"}
              bilingual={bilingual}
            />
          </div>
        </div>
      </aside>

      {newLibraryOpen && (
        <NewLibraryFolderModal
          t={t}
          libraryFolders={libraryFolders}
          onAddLibraryFolder={onAddLibraryFolder}
          onClose={() => setNewLibraryOpen(false)}
        />
      )}

      {collapsed && railFlyout && activeFlyoutCategory && (
        <CollapsedRailFlyout
          flyoutRef={flyoutRef}
          category={activeFlyoutCategory}
          top={railFlyout.top}
          bilingual={bilingual}
          onClose={() => setRailFlyout(null)}
        />
      )}
    </>
  );
}
