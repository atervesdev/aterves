import { useEffect, useRef, useState } from "react";
import {
  Archive,
  Bookmark,
  Calculator,
  CheckSquare,
  Columns2,
  Download,
  FileCode,
  FileText,
  Film,
  Flame,
  Folder,
  GitBranch,
  GitCompare,
  HardDrive,
  Home,
  Image as ImageIcon,
  LayoutDashboard,
  Lock,
  Monitor,
  Music,
  Palette,
  Pin,
  PinOff,
  PlaySquare,
  Plus,
  Shield,
  Sparkles,
  StickyNote,
  Table2,
  Timer,
  Wallet,
  Wrench,
  X,
} from "lucide-react";
import type { Dictionary } from "../i18n";
import type { WorkspaceTab } from "../types";

interface TabBarProps {
  t: Dictionary;
  workspaceName: string;
  tabs: WorkspaceTab[];
  activeTabId: string;
  splitTabId?: string | null;
  onActivate: (tabId: string) => void;
  onOpenSplit?: (tabId?: string) => void;
  onCloseSplit?: () => void;
  onSwapSplit?: () => void;
  onClose: (tabId: string) => void;
  onCloseOthers: (tabId: string) => void;
  onCloseToRight: (tabId: string) => void;
  onCloseAll: () => void;
  onTogglePin: (tabId: string) => void;
  onNewExplorerTab: () => void;
}

function getTabIcon(tab: WorkspaceTab) {
  switch (tab.kind) {
    case "home":
      return Home;
    case "explorer":
      return Folder;
    case "ai":
      return Sparkles;
    case "notes":
      return StickyNote;
    case "moodboard":
      return LayoutDashboard;
    case "youtube":
      return PlaySquare;
    case "downloads":
      return Download;
    case "this-pc":
      return Monitor;
    case "vault":
      return Lock;
    case "library-documents":
      return FileText;
    case "library-pictures":
      return ImageIcon;
    case "library-audio":
      return Music;
    case "library-videos":
      return Film;
    case "calculator":
      return Calculator;
    case "focus":
      return Timer;
    case "expenses":
      return Wallet;
    case "compare":
      return GitCompare;
    case "tasks":
      return CheckSquare;
    case "storage":
      return HardDrive;
    case "git":
      return GitBranch;
    case "swatches":
      return Palette;
    case "bookmarks":
      return Bookmark;
    case "devtools":
      return Wrench;
    case "vpn":
      return Shield;
    case "ashtray":
      return Flame;
    case "editor": {
      const ext = tab.item?.ext.toLowerCase() ?? "";
      if (ext === "csv" || ext === "tsv") return Table2;
      if (ext === "zip" || ext === "tar" || ext === "tgz" || tab.item?.name.toLowerCase().endsWith(".tar.gz")) return Archive;
      if (tab.item?.category === "image") return ImageIcon;
      if (tab.item?.category === "video") return Film;
      if (tab.item?.category === "audio") return Music;
      if (tab.item?.category === "code") return FileCode;
      return FileText;
    }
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
    case "ai":
      return t.aiTitle || "AI Chat";
    case "notes":
      return t.notesTitle || "Notes";
    case "moodboard":
      return t.moodboardTitle || "Moodboard";
    case "youtube":
      return t.youtubeTitle || "YouTube";
    case "downloads":
      return "Downloads";
    case "this-pc":
      return t.thisPcTitle || "This PC";
    case "vault":
      return t.vaultTitle || "Vault";
    case "library-documents":
      return t.libraryDocuments || "Documents";
    case "library-pictures":
      return t.libraryPictures || "Pictures";
    case "library-audio":
      return t.libraryAudio || "Audio";
    case "library-videos":
      return t.libraryVideos || "Videos";
    case "calculator":
      return t.calcTitle || "Calculator";
    case "focus":
      return t.focusTitle || "Focus Timer";
    case "expenses":
      return t.expensesTitle || "Expense Ledger";
    case "compare":
      return "Compare / Diff";
    case "tasks":
      return "Tasks";
    case "storage":
      return "Storage";
    case "git":
      return "Git";
    case "swatches":
      return "Swatches";
    case "bookmarks":
      return "Bookmarks";
    case "devtools":
      return "Dev Tools";
    case "vpn":
      return t.vpnTitle || "VPN";
    case "ashtray":
      return t.ashtrayTitle || "Ashtray";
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
  splitTabId,
  onActivate,
  onOpenSplit,
  onCloseSplit,
  onSwapSplit,
  onClose,
  onCloseOthers,
  onCloseToRight,
  onCloseAll,
  onTogglePin,
  onNewExplorerTab,
}: TabBarProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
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
          const isSplit = Boolean(splitTabId && tab.id === splitTabId);
          const Icon = getTabIcon(tab);
          const label = getTabLabel(tab, workspaceName, t);
          const tooltip = getTabTitleTooltip(tab, workspaceName, t);
          const canClose = !tab.pinned && (tabs.length > 1 || tab.kind !== "home");

          return (
            <div
              key={tab.id}
              data-tab-id={tab.id}
              role="tab"
              aria-selected={isActive}
              title={tooltip}
              onClick={() => onActivate(tab.id)}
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
                borderColor: "var(--rule)",
                backgroundColor: isActive ? "var(--bg-surface)" : "transparent",
                color: isActive ? "var(--ink-primary)" : "var(--ink-muted)",
              }}
            >
              {/* Top accent bar for active / split tab */}
              {(isActive || isSplit) && (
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

              {tab.pinned ? (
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

      {/* Split-Pane Toggle Button */}
      {onOpenSplit && tabs.length > 1 && (
        <div
          className="shrink-0 flex items-center border-l px-1 gap-0.5"
          style={{ borderColor: "var(--rule)" }}
        >
          <button
            type="button"
            onClick={() => (splitTabId ? onCloseSplit?.() : onOpenSplit())}
            title={splitTabId ? "Close Split Pane (Ctrl+\\)" : "Split Tab Side-by-Side (Ctrl+\\)"}
            className="h-6 px-1.5 rounded-[2px] flex items-center gap-1 hover:bg-[var(--bg-hover)] cursor-pointer font-mono-tech text-[9.5px]"
            style={{
              color: splitTabId ? "var(--accent)" : "var(--ink-muted)",
              backgroundColor: splitTabId ? "var(--accent-soft)" : "transparent",
            }}
          >
            <Columns2 className="w-3.5 h-3.5 stroke-[1.4]" />
            {splitTabId && <span>SPLIT</span>}
          </button>
          {splitTabId && onSwapSplit && (
            <button
              type="button"
              onClick={onSwapSplit}
              title="Swap Left & Right Panes"
              className="h-6 px-1 rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer font-mono-tech text-[9.5px]"
              style={{ color: "var(--ink-muted)" }}
            >
              ⇄
            </button>
          )}
        </div>
      )}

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

          {onOpenSplit && (
            <button
              type="button"
              disabled={menu.tab.id === activeTabId && !splitTabId}
              onClick={() => {
                if (splitTabId === menu.tab.id) {
                  onCloseSplit?.();
                } else {
                  onOpenSplit(menu.tab.id);
                }
                setMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left text-[11.5px] font-light flex items-center justify-between gap-2 hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
              style={{ color: "var(--ink-primary)" }}
            >
              <span className="flex items-center gap-2">
                <Columns2 className="w-3 h-3 stroke-[1.4]" />
                <span>{splitTabId === menu.tab.id ? "Close Split Pane" : "Open in Split Pane"}</span>
              </span>
              <span className="font-mono-tech text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
                Ctrl+\
              </span>
            </button>
          )}

          <div
            className="my-1 border-t"
            style={{ borderColor: "var(--rule)" }}
          />

          <button
            type="button"
            disabled={menu.tab.pinned || (tabs.length === 1 && menu.tab.kind === "home")}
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
            disabled={tabs.length <= 1}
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
                (tab) =>
                  !tab.pinned &&
                  !tab.dirty &&
                  (tabs.length > 1 || tab.kind !== "home")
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
