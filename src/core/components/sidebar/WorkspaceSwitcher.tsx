import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  GitBranch,
  Monitor,
  PanelLeftClose,
  Plus,
} from "lucide-react";
import type { Dictionary } from "../../i18n";
import type { WorkspaceEntry } from "../../types";

interface WorkspaceSwitcherProps {
  t: Dictionary;
  bilingual: boolean;
  workspaces: WorkspaceEntry[];
  activeWorkspaceId: string;
  activeWorkspace: WorkspaceEntry | undefined;
  showGitIndicators: boolean;
  thisPcOpen: boolean;
  collapsed: boolean;
  onSelectWorkspace: (id: string) => void;
  onOpenThisPc: () => void;
  onAddWorkspace: () => void;
  onCloneWorkspace?: () => void;
  onToggleCollapse: () => void;
}

export function WorkspaceSwitcher({
  t,
  bilingual,
  workspaces,
  activeWorkspaceId,
  activeWorkspace,
  showGitIndicators,
  thisPcOpen,
  collapsed,
  onSelectWorkspace,
  onOpenThisPc,
  onAddWorkspace,
  onCloneWorkspace,
  onToggleCollapse,
}: WorkspaceSwitcherProps) {
  const [wsOpen, setWsOpen] = useState(false);
  const wsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (collapsed) {
      setWsOpen(false);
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

  return (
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
            className="aterves-title text-[13px] truncate"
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
                    backgroundColor: active ? "var(--accent)" : "transparent",
                  }}
                />
                <span
                  className="text-[12px] truncate flex-1"
                  style={{
                    color: active
                      ? "var(--ink-primary)"
                      : "var(--ink-secondary)",
                    fontWeight: active ? 400 : 300,
                  }}
                >
                  {ws.name.toLowerCase()}
                </span>
                {showGitIndicators && ws.isGitRepo && (
                  <GitBranch
                    className="w-2.5 h-2.5 stroke-[1.5] shrink-0"
                    style={{
                      color: active ? "var(--accent)" : "var(--ink-faint)",
                    }}
                    aria-label="Git repository"
                  />
                )}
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
            style={{
              color: thisPcOpen ? "var(--accent)" : "var(--ink-secondary)",
            }}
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

          {onCloneWorkspace && (
            <button
              type="button"
              onClick={() => {
                setWsOpen(false);
                onCloneWorkspace();
              }}
              className="w-full px-2.5 py-1.5 text-left flex items-center gap-2 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
            >
              <GitBranch className="w-3 h-3 stroke-[1.4] shrink-0" />
              <span className="text-[11.5px] font-light truncate">
                Clone from URL…
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
