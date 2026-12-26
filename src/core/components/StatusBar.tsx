import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { X } from "lucide-react";
import {
  getModulesSnapshot,
  getStatusBarDrawers,
  subscribeModules,
} from "../registry";
import type { ModuleRuntimeContext } from "../types";
import { PluginErrorBoundary } from "./PluginErrorBoundary";
import { NotificationToasts } from "./NotificationToasts";

interface StatusBarProps {
  sidebarCollapsed?: boolean;
  moduleCtx: ModuleRuntimeContext;
  pluginLeftItems?: ReactNode;
  pluginRightItems?: ReactNode;
  bottomOffset?: boolean;
}

const PANEL_HEIGHT_STORAGE_KEY = "aterves:bottom-panel-height";
const DEFAULT_PANEL_HEIGHT = 300;
const MIN_PANEL_HEIGHT = 150;

function readInitialPanelHeight(): number {
  try {
    const raw = window.localStorage.getItem(PANEL_HEIGHT_STORAGE_KEY);
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isFinite(parsed) && parsed >= MIN_PANEL_HEIGHT) {
      return Math.min(parsed, Math.floor(window.innerHeight * 0.7));
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_PANEL_HEIGHT;
}

/** VS Code-style docked bottom status bar aligned to the right of the sidebar, with generic resizable plugin drawers. */
export function StatusBar({
  sidebarCollapsed = false,
  moduleCtx,
  pluginLeftItems,
  pluginRightItems,
  bottomOffset = false,
}: StatusBarProps) {
  useSyncExternalStore(subscribeModules, getModulesSnapshot);
  const [, setRefreshTick] = useState(0);
  const [openDrawerId, setOpenDrawerId] = useState<string | null>(null);
  const [panelHeight, setPanelHeight] = useState<number>(readInitialPanelHeight);
  const [resizing, setResizing] = useState(false);
  const dragStartRef = useRef<{ y: number; height: number } | null>(null);

  useEffect(() => {
    return moduleCtx.events.on("statusbar:refresh", () => {
      setRefreshTick((t) => t + 1);
    });
  }, [moduleCtx.events]);

  const visibleDrawers = getStatusBarDrawers().filter(({ drawer }) => {
    try {
      return drawer.isVisible ? drawer.isVisible(moduleCtx) : true;
    } catch {
      return false;
    }
  });

  const activeEntry = openDrawerId
    ? visibleDrawers.find(({ drawer }) => drawer.id === openDrawerId) ?? null
    : null;
  const panelVisible = Boolean(activeEntry);
  const occupiedHeightPx = panelVisible ? panelHeight + 24 : 24;

  useEffect(() => {
    document.documentElement.style.setProperty(
      "--status-bar-height",
      `${occupiedHeightPx}px`
    );
    return () => {
      document.documentElement.style.setProperty("--status-bar-height", "0px");
    };
  }, [occupiedHeightPx]);

  useEffect(() => {
    if (!panelVisible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpenDrawerId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [panelVisible]);

  const handleResizeStart = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      dragStartRef.current = { y: e.clientY, height: panelHeight };
      setResizing(true);

      const onMove = (ev: PointerEvent) => {
        if (!dragStartRef.current) return;
        const delta = dragStartRef.current.y - ev.clientY;
        const maxH = Math.max(MIN_PANEL_HEIGHT, Math.floor(window.innerHeight * 0.65));
        const next = Math.min(
          maxH,
          Math.max(MIN_PANEL_HEIGHT, dragStartRef.current.height + delta)
        );
        setPanelHeight(next);
      };

      const onUp = () => {
        setResizing(false);
        dragStartRef.current = null;
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        setPanelHeight((finalH) => {
          try {
            window.localStorage.setItem(PANEL_HEIGHT_STORAGE_KEY, String(finalH));
          } catch {
            // ignore storage errors
          }
          return finalH;
        });
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [panelHeight]
  );

  const handleResetHeight = useCallback(() => {
    setPanelHeight(DEFAULT_PANEL_HEIGHT);
    try {
      window.localStorage.setItem(PANEL_HEIGHT_STORAGE_KEY, String(DEFAULT_PANEL_HEIGHT));
    } catch {
      // ignore storage errors
    }
  }, []);

  const toastBottomPx = panelVisible ? panelHeight + 36 : bottomOffset ? 56 : 36;

  return (
    <>
      {/* Floating notification toasts above the bottom bar / drawer */}
      <div
        className={`fixed right-5 z-40 flex flex-col items-end gap-2 pointer-events-none [&>*]:pointer-events-auto ${
          resizing ? "" : "transition-[bottom] duration-200"
        }`}
        style={{ bottom: toastBottomPx }}
      >
        <NotificationToasts />
      </div>

      {/* Docked bottom bar + resizable drawer aligned to the right of the sidebar */}
      <footer
        className="fixed bottom-0 right-0 z-40 border-t flex flex-col select-none backdrop-blur-xl font-mono-tech text-[10px] transition-[left] duration-200 ease-out"
        style={{
          left: sidebarCollapsed ? 46 : 196,
          backgroundColor: "var(--bg-glass)",
          borderColor: resizing ? "var(--accent)" : "var(--rule)",
          color: "var(--ink-secondary)",
        }}
      >
        {/* Expandable resizable panel drawer */}
        {panelVisible && activeEntry && (
          <div
            className="relative border-b flex flex-col"
            style={{
              height: panelHeight,
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-surface)",
            }}
          >
            {/* Drag handle on top edge */}
            <div
              onPointerDown={handleResizeStart}
              onDoubleClick={handleResetHeight}
              title="Drag to resize panel · Double-click to reset"
              className="absolute -top-[3px] left-0 right-0 h-[6px] cursor-ns-resize z-50 group flex items-center justify-center"
            >
              <div
                className="w-full h-[2px] transition-colors"
                style={{
                  backgroundColor: resizing ? "var(--accent)" : "transparent",
                }}
              />
            </div>

            {/* Panel header with plugin drawer tabs */}
            <div
              className="h-[34px] px-4 border-b flex items-center justify-between shrink-0"
              style={{ borderColor: "var(--rule)" }}
            >
              <div className="flex items-center gap-5 h-full">
                {visibleDrawers.map(({ drawer }) => {
                  const isActive = openDrawerId === drawer.id;
                  let badgeVal: string | number | null = null;
                  try {
                    badgeVal = drawer.badge ? drawer.badge(moduleCtx) : null;
                  } catch {
                    badgeVal = null;
                  }
                  return (
                    <button
                      key={drawer.id}
                      type="button"
                      onClick={() => setOpenDrawerId(drawer.id)}
                      className="h-full flex items-center gap-1.5 text-[10px] uppercase tracking-[0.07em] border-b-[1.5px] cursor-pointer transition-colors"
                      style={{
                        borderColor: isActive ? "var(--accent)" : "transparent",
                        color: isActive ? "var(--ink-primary)" : "var(--ink-muted)",
                      }}
                    >
                      <span>{drawer.title}</span>
                      {badgeVal !== null && badgeVal !== "" && badgeVal !== 0 && (
                        <span
                          className="px-1.5 py-[1px] rounded-full text-[9px]"
                          style={{
                            backgroundColor: isActive
                              ? "var(--accent-soft)"
                              : "var(--bg-active)",
                            color: isActive ? "var(--accent)" : "var(--ink-muted)",
                          }}
                        >
                          {badgeVal}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setOpenDrawerId(null)}
                  className="p-1 rounded-[3px] hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ color: "var(--ink-muted)" }}
                  title="Close panel (Esc)"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Panel body */}
            <div className="flex-1 min-h-0 overflow-hidden w-full flex">
              <PluginErrorBoundary
                pluginId={activeEntry.module.id}
                pluginName={activeEntry.module.name}
                inline
              >
                {activeEntry.drawer.render(moduleCtx, () => setOpenDrawerId(null))}
              </PluginErrorBoundary>
            </div>
          </div>
        )}

        {/* Always-visible 24px status strip */}
        <div className="h-[24px] px-2 flex items-center justify-between gap-2 shrink-0">
          {/* Left group: Generic plugin drawers + left status items */}
          <div className="flex items-center gap-0.5 min-w-0 h-full">
            {visibleDrawers.map(({ module, drawer }) => (
              <PluginErrorBoundary
                key={drawer.id}
                pluginId={module.id}
                pluginName={module.name}
                inline
              >
                {drawer.renderPill(moduleCtx, {
                  open: openDrawerId === drawer.id,
                  toggle: () =>
                    setOpenDrawerId((cur) => (cur === drawer.id ? null : drawer.id)),
                })}
              </PluginErrorBoundary>
            ))}

            {pluginLeftItems}
          </div>

          {/* Right group: Plugin status items (VPN, Vault, Focus, external plugins) */}
          <div className="flex items-center gap-1.5 shrink-0 h-full">
            {pluginRightItems}
          </div>
        </div>
      </footer>
    </>
  );
}
