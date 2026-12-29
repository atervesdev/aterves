import { useEffect, useRef, useState } from "react";
import {
  Archive,
  Columns2,
  FileCode,
  FileText,
  Film,
  Flame,
  Folder,
  Home,
  Image as ImageIcon,
  Monitor,
  Music,
  Pin,
  PinOff,
  Plus,
  Table2,
  X,
} from "lucide-react";
import type { Dictionary } from "../i18n";
import type { WorkspaceTab } from "../types";
import { getModuleById } from "../registry";
import { resolvePluginIcon } from "../pluginIcons";

interface TabBarProps {
  t: Dictionary;
  workspaceName: string;
  tabs: WorkspaceTab[];
  activeTabId: string;
  onActivate: (tabId: string) => void;
  onClose: (tabId: string) => void;
  onReorderTab?: (sourceTabId: string, targetTabId: string) => void;
  onCloseOthers: (tabId: string) => void;
  onCloseToRight: (tabId: string) => void;
  onCloseAll: () => void;
  onTogglePin: (tabId: string) => void;
  onNewExplorerTab: () => void;
  splitTabId?: string | null;
  onToggleSplitTab?: (tabId: string) => void;
}

function getTabIcon(tab: WorkspaceTab) {
  switch (tab.kind) {
    case "home":
      return Home;
    case "explorer":
      return Folder;
    case "this-pc":
      return Monitor;
    case "library-documents":
      return FileText;
    case "library-pictures":
      return ImageIcon;
    case "library-audio":
      return Music;
    case "library-videos":
      return Film;
    case "library-custom":
      return Folder;
    case "ashtray":
      return Flame;
    case "plugin": {
      const mod = tab.pluginId ? getModuleById(tab.pluginId) : undefined;
      return resolvePluginIcon(mod?.tab?.icon ?? mod?.sidebar?.icon);
    }
    case "editor": {
      const ext = tab.item?.ext.toLowerCase() ?? "";
      if (ext === "csv" || ext === "tsv") return Table2;
      if (ext === "zip" || ext === "tar" || ext === "tgz" || ext === "rar" || tab.item?.name.toLowerCase().endsWith(".tar.gz")) return Archive;
      if (tab.item?.category === "image") return ImageIcon;
      if (tab.item?.category === "video") return Film;
      if (tab.item?.category === "audio") return Music;
      if (tab.item?.category === "code") return FileCode;
      return FileText;
    }
    default:
      return FileText;
  }
}

function getTabLabel(tab: WorkspaceTab, workspaceName: string, t: Dictionary): string {
  switch (tab.kind) {
    case "home":
      return t.homeTitle || "Home";
    case "explorer": {
      const rel = tab.relDir?.trim();
      if (!rel) return workspaceName || "Explorer";
      const parts = rel.split("/").filter(Boolean);
      return parts[parts.length - 1] || workspaceName || "Explorer";
    }
    case "editor":
      return tab.item?.name ?? "Untitled";
    case "this-pc":
      return t.thisPcTitle || "This PC";
    case "library-documents":
      return t.libraryDocuments || "Documents";
    case "library-pictures":
      return t.libraryPictures || "Pictures";
    case "library-audio":
      return t.libraryAudio || "Audio";
    case "library-videos":
      return t.libraryVideos || "Videos";
    case "library-custom":
      return tab.libraryFolder || "Library";
    case "ashtray":
      return t.ashtrayTitle || "Ashtray";
    case "plugin": {
      const mod = tab.pluginId ? getModuleById(tab.pluginId) : undefined;
      const titleKey = mod?.tab?.titleKey;
      const localized = titleKey ? t[titleKey] : undefined;
      return (typeof localized === "string" ? localized : undefined) || mod?.tab?.title || mod?.name || tab.pluginId || "Plugin";
    }
    default:
      return "Tab";
  }
}

function getTabTitleTooltip(tab: WorkspaceTab, workspaceName: string, t: Dictionary): string {
  if (tab.kind === "editor" && tab.item) {
    return tab.item.relPath || tab.item.path;
  }
  if (tab.kind === "explorer") {
    return tab.relDir ? `${workspaceName}/${tab.relDir}` : workspaceName;
  }
  return getTabLabel(tab, workspaceName, t);
}

export function TabBar({
  t,
  workspaceName,
  tabs,
  activeTabId,
  onActivate,
  onClose,
  onReorderTab,
  onCloseOthers,
  onCloseToRight,
  onCloseAll,
  onTogglePin,
  onNewExplorerTab,
  splitTabId = null,
  onToggleSplitTab,
}: TabBarProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [draggedTabId, setDraggedTabId] = useState<string | null>(null);
  const [dropTabId, setDropTabId] = useState<string | null>(null);
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const didDragRef = useRef(false);
  const dropTabIdRef = useRef<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; tab: WorkspaceTab } | null>(null);

  useEffect(() => {
    if (!menu) return;
    const onPointerDown = () => setMenu(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(null);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menu]);

  // Keep active tab scrolled into view
  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>(
      `[data-tab-id="${CSS.escape(activeTabId)}"]`
    );
    activeEl?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeTabId]);

  return (
    <div
      className="h-[32px] shrink-0 flex items-stretch border-b select-none relative"
      style={{
        backgroundColor: "var(--bg-canvas)",
        borderColor: "var(--rule)",
      }}
    >
      <div
        ref={scrollRef}
        onWheel={(e) => {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && scrollRef.current) {
            scrollRef.current.scrollLeft += e.deltaY;
          }
        }}
        className="flex-1 flex items-stretch overflow-x-auto min-w-0"
        style={{ scrollbarWidth: "none" }}
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          const Icon = getTabIcon(tab);
          const label = getTabLabel(tab, workspaceName, t);
          const tooltip = getTabTitleTooltip(tab, workspaceName, t);
          const isHome = tab.kind === "home";
          const canClose = !isHome && !tab.pinned;

          return (
            <div
              key={tab.id}
              data-tab-id={tab.id}
              role="tab"
              aria-selected={isActive}
              title={tooltip}
              onPointerDown={(e) => {
                if (e.button !== 0 || isHome) return;
                if ((e.target as HTMLElement).closest("button")) return;

                const startX = e.clientX;
                const sourceId = tab.id;
                let dragging = false;
                didDragRef.current = false;
                dropTabIdRef.current = null;

                const onPointerMove = (ev: PointerEvent) => {
                  if (!dragging && Math.abs(ev.clientX - startX) > 5) {
                    dragging = true;
                    didDragRef.current = true;
                    setDraggedTabId(sourceId);
                    document.body.style.cursor = "grabbing";
                  }
                  if (!dragging) return;
                  setDragOffsetX(ev.clientX - startX);

                  const el = document
                    .elementFromPoint(ev.clientX, ev.clientY)
                    ?.closest<HTMLElement>("[data-tab-id]");
                  const targetId = el?.dataset.tabId ?? null;
                  const targetTab = targetId
                    ? tabs.find((item) => item.id === targetId)
                    : undefined;

                  if (
                    targetTab &&
                    targetTab.kind !== "home" &&
                    targetTab.id !== sourceId
                  ) {
                    dropTabIdRef.current = targetTab.id;
                    setDropTabId(targetTab.id);
                  } else {
                    dropTabIdRef.current = null;
                    setDropTabId(null);
                  }
                };

                const finishDrag = () => {
                  window.removeEventListener("pointermove", onPointerMove);
                  window.removeEventListener("pointerup", finishDrag);
                  window.removeEventListener("pointercancel", finishDrag);
                  const targetId = dropTabIdRef.current;
                  document.body.style.cursor = "";
                  setDraggedTabId(null);
                  setDropTabId(null);
                  setDragOffsetX(0);
                  dropTabIdRef.current = null;
                  if (dragging && targetId && targetId !== sourceId) {
                    onReorderTab?.(sourceId, targetId);
                  }
                };

                window.addEventListener("pointermove", onPointerMove);
                window.addEventListener("pointerup", finishDrag);
                window.addEventListener("pointercancel", finishDrag);
              }}
              onClick={() => {
                if (didDragRef.current) {
                  didDragRef.current = false;
                  return;
                }
                onActivate(tab.id);
              }}
              onMouseDown={(e) => {
                if (e.button === 1 && canClose) {
                  e.preventDefault();
                  onClose(tab.id);
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setMenu({ x: e.clientX, y: e.clientY, tab });
              }}
              className="group relative flex items-center gap-1.5 pl-2.5 pr-1.5 border-r cursor-pointer transition-colors duration-100 shrink-0 max-w-[190px] min-w-[84px]"
              style={{
                borderColor:
                  draggedTabId === tab.id || dropTabId === tab.id
                    ? "var(--accent)"
                    : "var(--rule)",
                backgroundColor:
                  draggedTabId === tab.id
                    ? "var(--bg-elevated)"
                    : dropTabId === tab.id
                      ? "var(--accent-soft)"
                      : isActive
                        ? "var(--bg-surface)"
                        : "transparent",
                color: isActive ? "var(--ink-primary)" : "var(--ink-muted)",
                transform:
                  draggedTabId === tab.id
                    ? `translateX(${dragOffsetX}px)`
                    : undefined,
                zIndex: draggedTabId === tab.id ? 30 : undefined,
                pointerEvents: draggedTabId === tab.id ? "none" : undefined,
                boxShadow:
                  draggedTabId === tab.id
                    ? "0 6px 18px rgba(0,0,0,0.18)"
                    : undefined,
              }}
            >
              {/* Top accent bar for active tab */}
              {isActive && (
                <span
                  className="absolute top-0 left-0 right-0 h-[2px]"
                  style={{
                    backgroundColor: isActive ? "var(--accent)" : "var(--ink-secondary)",
                    opacity: isActive ? 1 : 0.6,
                  }}
                />
              )}

              <Icon
                className="w-3 h-3 shrink-0 stroke-[1.4]"
                style={{
                  color: isActive ? "var(--accent)" : "var(--ink-faint)",
                }}
              />

              <span className="text-[11.5px] font-light truncate flex-1 min-w-0">
                {label}
              </span>

              {isHome ? null : tab.pinned ? (
                <Pin
                  className="w-2.5 h-2.5 shrink-0 stroke-[1.4] opacity-60"
                  style={{ color: "var(--ink-faint)" }}
                />
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (canClose) onClose(tab.id);
                  }}
                  disabled={!canClose}
                  aria-label={`Close ${label}`}
                  className="w-4 h-4 rounded-[2px] flex items-center justify-center shrink-0 hover:bg-[var(--bg-hover)] transition-opacity duration-100 cursor-pointer disabled:opacity-0 disabled:pointer-events-none"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {tab.dirty ? (
                    <>
                      <span
                        className="w-1.5 h-1.5 rounded-full group-hover:hidden"
                        style={{ backgroundColor: "var(--accent)" }}
                      />
                      <X className="w-3 h-3 stroke-[1.5] hidden group-hover:block" />
                    </>
                  ) : (
                    <X
                      className={`w-3 h-3 stroke-[1.4] ${
                        isActive
                          ? "opacity-70 group-hover:opacity-100"
                          : "opacity-0 group-hover:opacity-80"
                      }`}
                    />
                  )}
                </button>
              )}
            </div>
          );
        })}

        {/* New Explorer Tab button */}
        <button
          type="button"
          onClick={onNewExplorerTab}
          title="New Explorer Tab"
          aria-label="New Explorer Tab"
          className="w-8 shrink-0 flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
          style={{ color: "var(--ink-muted)" }}
        >
          <Plus className="w-3.5 h-3.5 stroke-[1.4]" />
        </button>
      </div>

      {/* Tab Context Menu */}
      {menu && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="fixed z-50 min-w-[168px] py-1 border rounded-[3px] shadow-lg backdrop-blur-xl"
          style={{
            left: Math.min(menu.x, window.innerWidth - 180),
            top: Math.min(menu.y, window.innerHeight - 196),
            backgroundColor: "var(--bg-glass)",
            borderColor: "var(--rule-strong)",
          }}
        >
          {onToggleSplitTab && (
            <>
              <button
                type="button"
                disabled={menu.tab.id === activeTabId && splitTabId !== menu.tab.id}
                onClick={() => {
                  onToggleSplitTab(menu.tab.id);
                  setMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left text-[11.5px] font-light flex items-center gap-2 hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
                style={{
                  color:
                    splitTabId === menu.tab.id ? "var(--accent)" : "var(--ink-primary)",
                }}
              >
                <Columns2 className="w-3 h-3 stroke-[1.4]" />
                <span>
                  {splitTabId === menu.tab.id
                    ? "Close Split Pane"
                    : "Open in Split Pane"}
                </span>
              </button>
              <div
                className="my-1 border-t"
                style={{ borderColor: "var(--rule)" }}
              />
            </>
          )}

          {menu.tab.kind !== "home" && (
            <>
              <button
                type="button"
                onClick={() => {
                  onTogglePin(menu.tab.id);
                  setMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left text-[11.5px] font-light flex items-center gap-2 hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ color: "var(--ink-primary)" }}
              >
                {menu.tab.pinned ? (
                  <>
                    <PinOff className="w-3 h-3 stroke-[1.4]" />
                    <span>Unpin Tab</span>
                  </>
                ) : (
                  <>
                    <Pin className="w-3 h-3 stroke-[1.4]" />
                    <span>Pin Tab</span>
                  </>
                )}
              </button>
              <div
                className="my-1 border-t"
                style={{ borderColor: "var(--rule)" }}
              />
            </>
          )}

          <button
            type="button"
            disabled={menu.tab.kind === "home" || menu.tab.pinned}
            onClick={() => {
              onClose(menu.tab.id);
              setMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left text-[11.5px] font-light flex items-center justify-between hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
            style={{ color: "var(--ink-primary)" }}
          >
            <span>Close</span>
            <span className="font-mono-tech text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
              Ctrl+W
            </span>
          </button>

          <button
            type="button"
            disabled={
              !tabs.some(
                (tab) =>
                  tab.kind !== "home" &&
                  tab.id !== menu.tab.id &&
                  !tab.pinned &&
                  !tab.dirty
              )
            }
            onClick={() => {
              onCloseOthers(menu.tab.id);
              setMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
            style={{ color: "var(--ink-primary)" }}
          >
            Close Others
          </button>

          <button
            type="button"
            disabled={tabs.findIndex((x) => x.id === menu.tab.id) === tabs.length - 1}
            onClick={() => {
              onCloseToRight(menu.tab.id);
              setMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
            style={{ color: "var(--ink-primary)" }}
          >
            Close Tabs to the Right
          </button>

          <button
            type="button"
            disabled={
              !tabs.some(
                (tab) => tab.kind !== "home" && !tab.pinned && !tab.dirty
              )
            }
            onClick={() => {
              onCloseAll();
              setMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
            style={{ color: "var(--ink-primary)" }}
          >
            Close All Tabs
          </button>
        </div>
      )}
    </div>
  );
}
