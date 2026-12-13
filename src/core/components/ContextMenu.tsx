import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import type { Dictionary } from "../i18n";
import type { ContextAction, WorkspaceItem } from "../types";

interface ContextMenuProps {
  t: Dictionary;
  x: number;
  y: number;
  item: WorkspaceItem | null;
  actions: ContextAction[];
  onClose: () => void;
  onAction: (action: ContextAction, item: WorkspaceItem | null) => void;
}

function resolveLabel(action: ContextAction, t: Dictionary): string {
  if (action.labelKey) return t[action.labelKey];
  return action.label ?? action.id;
}

interface MenuPanelProps {
  t: Dictionary;
  nodes: ContextAction[];
  onSelect: (action: ContextAction) => void;
  parentRightEdge: number;
  depth: number;
}

function MenuPanel({
  t,
  nodes,
  onSelect,
  parentRightEdge,
  depth,
}: MenuPanelProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const openLeft = parentRightEdge + 205 > window.innerWidth;

  return (
    <div
      className="w-[214px] border rounded-[3px] py-1.5 backdrop-blur-xl"
      style={{
        backgroundColor: "var(--bg-glass)",
        borderColor: "var(--rule-strong)",
      }}
    >
      {nodes.map((action, idx) => {
        const prev = nodes[idx - 1];
        const showDivider = depth === 0 && prev && prev.group !== action.group;
        const hasChildren = Boolean(action.children && action.children.length > 0);
        const isHovered = hoveredId === action.id;

        return (
          <div
            key={action.id}
            className="relative"
            onMouseEnter={() => setHoveredId(action.id)}
          >
            {showDivider && (
              <div
                className="my-1 mx-2 border-t"
                style={{ borderColor: "var(--rule)" }}
              />
            )}

            <button
              onClick={() => {
                if (!hasChildren) {
                  onSelect(action);
                }
              }}
              className="w-full px-3 py-1.5 flex items-center justify-between text-left text-[12px] font-light hover:bg-[var(--bg-hover)] transition-colors duration-75 cursor-pointer"
              style={{
                backgroundColor:
                  isHovered && hasChildren ? "var(--bg-hover)" : undefined,
                color: action.accent ? "var(--accent)" : "var(--ink-primary)",
              }}
            >
              <span className="truncate">{resolveLabel(action, t)}</span>
              {hasChildren ? (
                <ChevronRight
                  className="w-3.5 h-3.5 stroke-[1.3] ml-2 shrink-0"
                  style={{ color: "var(--ink-muted)" }}
                />
              ) : (
                action.shortcut && (
                  <span
                    className="font-mono-tech text-[9.5px] ml-2 shrink-0"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {action.shortcut}
                  </span>
                )
              )}
            </button>

            {hasChildren && isHovered && action.children && (
              <div
                className="absolute top-[-7px] z-50"
                style={openLeft ? { right: "calc(100% + 2px)" } : { left: "calc(100% + 2px)" }}
              >
                <MenuPanel
                  t={t}
                  nodes={action.children}
                  onSelect={onSelect}
                  parentRightEdge={
                    openLeft ? parentRightEdge - 216 : parentRightEdge + 216
                  }
                  depth={depth + 1}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function ContextMenu({
  t,
  x,
  y,
  item,
  actions,
  onClose,
  onAction,
}: ContextMenuProps) {
  useEffect(() => {
    const close = () => onClose();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("click", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const left = Math.min(x, window.innerWidth - 224);
  const top = Math.min(y, window.innerHeight - 280);

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-50"
      style={{ left, top }}
    >
      <MenuPanel
        t={t}
        nodes={actions}
        onSelect={(action) => {
          onAction(action, item);
          onClose();
        }}
        parentRightEdge={left + 214}
        depth={0}
      />
    </div>
  );
}
