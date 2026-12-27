import type { MutableRefObject } from "react";
import { Flame, Folder, Home, PanelLeftOpen } from "lucide-react";
import type { Dictionary } from "../../i18n";
import type { DragState, WorkspaceEntry } from "../../types";
import type {
  CategoryId,
  LibraryNavItem,
  SidebarCategory,
  SidebarNavItem,
} from "./types";

interface CollapsedIconRailProps {
  t: Dictionary;
  bilingual: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  homeOpen: boolean;
  onOpenHome: () => void;
  explorerActive: boolean;
  onOpenExplorer: () => void;
  activeWorkspace: WorkspaceEntry | undefined;
  coreItems: SidebarNavItem[];
  libraryItems: LibraryNavItem[];
  categories: SidebarCategory[];
  dragState: DragState | null;
  isRootDrop: boolean;
  isVaultDrop: boolean;
  isAshtrayDrop: boolean;
  ashtrayOpen: boolean;
  ashtrayCount: number;
  onOpenAshtray: () => void;
  railFlyoutCategoryId: CategoryId | null;
  railTriggerRefs: MutableRefObject<Record<CategoryId, HTMLButtonElement | null>>;
  onToggleRailFlyout: (categoryId: CategoryId) => void;
  onCloseRailFlyout: () => void;
}

export function CollapsedIconRail({
  t,
  bilingual,
  collapsed,
  onToggleCollapse,
  homeOpen,
  onOpenHome,
  explorerActive,
  onOpenExplorer,
  activeWorkspace,
  coreItems,
  libraryItems,
  categories,
  dragState,
  isRootDrop,
  isVaultDrop,
  isAshtrayDrop,
  ashtrayOpen,
  ashtrayCount,
  onOpenAshtray,
  railFlyoutCategoryId,
  railTriggerRefs,
  onToggleRailFlyout,
  onCloseRailFlyout,
}: CollapsedIconRailProps) {
  return (
    <div
      aria-hidden={!collapsed}
      inert={!collapsed || undefined}
      className={`w-[46px] h-full absolute inset-y-0 left-0 flex flex-col items-center py-2.5 px-1.5 ${
        collapsed
          ? "aterves-sidebar-layer-enter opacity-100 translate-x-0 pointer-events-auto"
          : "aterves-sidebar-layer opacity-0 -translate-x-2 pointer-events-none"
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
      </div>

      {/* Middle Scrollable: Core Pillars + Library + Category Flyout Triggers */}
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
                onCloseRailFlyout();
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
                onCloseRailFlyout();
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
          const isOpen = railFlyoutCategoryId === category.id;
          return (
            <button
              key={category.id}
              ref={(el) => {
                railTriggerRefs.current[category.id] = el;
              }}
              type="button"
              aria-haspopup="menu"
              aria-expanded={isOpen}
              onClick={() => onToggleRailFlyout(category.id)}
              className="relative w-8 h-8 shrink-0 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
              style={{
                backgroundColor:
                  isOpen || hasActive ? "var(--bg-active)" : "transparent",
                color:
                  isOpen || hasActive ? "var(--accent)" : "var(--ink-muted)",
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
            onCloseRailFlyout();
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
              {activeWorkspace?.jpLabel || "アテルヴェス"}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
