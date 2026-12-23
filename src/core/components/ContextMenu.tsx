import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ChevronRight,
  ClipboardPaste,
  Copy,
  ExternalLink,
  FilePlus2,
  FileX,
  FolderInput,
  FolderOpen,
  FolderPlus,
  GitBranch,
  GitCompare,
  History,
  MoreHorizontal,
  Pencil,
  Receipt,
  RefreshCw,
  Scissors,
  Settings,
  Shield,
  Sparkles,
  Tag,
  Terminal,
  Trash2,
  Upload,
} from "lucide-react";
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

function formatShortcut(shortcut?: string): string | undefined {
  if (!shortcut) return undefined;
  return shortcut
    .split("+")
    .map((part) => {
      const lower = part.trim().toLowerCase();
      if (lower === "ctrl") return "Ctrl";
      if (lower === "shift") return "Shift";
      if (lower === "alt") return "Alt";
      if (lower === "del") return "Del";
      if (lower === "enter") return "Enter";
      if (lower.startsWith("f") && lower.length <= 3) return lower.toUpperCase();
      return lower.length === 1 ? lower.toUpperCase() : part;
    })
    .join("+");
}

function ActionIcon({ action }: { action: ContextAction }) {
  const cls = "w-3.5 h-3.5 stroke-[1.4] shrink-0";
  const id = action.id;
  if (id === "show-more-options") return <MoreHorizontal className={cls} />;
  if (id.includes("copy-path")) return <Copy className={cls} />;
  if (id.includes("copy")) return <Copy className={cls} />;
  if (id.includes("cut")) return <Scissors className={cls} />;
  if (id.includes("paste")) return <ClipboardPaste className={cls} />;
  if (id.includes("new-file")) return <FilePlus2 className={cls} />;
  if (id.includes("new-folder")) return <FolderPlus className={cls} />;
  if (id.includes("rename")) return <Pencil className={cls} />;
  if (id.includes("refresh")) return <RefreshCw className={cls} />;
  if (id.includes("terminal")) return <Terminal className={cls} />;
  if (id.includes("reveal-explorer")) return <FolderOpen className={cls} />;
  if (id.includes("browser") || id.includes("open-default")) return <ExternalLink className={cls} />;
  if (id.includes("open")) return <FolderOpen className={cls} />;
  if (id.includes("vault")) return <Shield className={cls} />;
  if (id.includes("compress") || id.includes("extract")) return <Archive className={cls} />;
  if (id === "git-menu") return <GitBranch className={cls} />;
  if (id === "git-check-remote") return <RefreshCw className={cls} />;
  if (id === "git-push") return <Upload className={cls} />;
  if (id === "git-history") return <History className={cls} />;
  if (id.includes("gitignore")) return <FileX className={cls} />;
  if (id === "git-global-config") return <Settings className={cls} />;
  if (id.includes("compare")) return <GitCompare className={cls} />;
  if (id.includes("expense")) return <Receipt className={cls} />;
  if (id.includes("ashtray") || id.includes("trash")) return <Trash2 className={cls} />;
  if (id.includes("library") || id.includes("transfer") || id.includes("move-ws") || id.includes("copy-ws")) {
    return <FolderInput className={cls} />;
  }
  if (action.group === "media") return <Sparkles className={cls} />;
  if (action.group === "metadata") return <Tag className={cls} />;
  return <span className="w-3.5 h-3.5 shrink-0" />;
}

interface MenuPanelProps {
  t: Dictionary;
  nodes: ContextAction[];
  onSelect: (action: ContextAction) => void;
  parentRightEdge: number;
  depth: number;
}

function SubmenuWrapper({
  openLeft,
  children,
}: {
  openLeft: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [offsetY, setOffsetY] = useState(-5);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const overflowBottom = rect.bottom - (window.innerHeight - pad);
    if (overflowBottom > 0) {
      setOffsetY((prev) => Math.max(prev - overflowBottom, -rect.top + prev + pad));
    } else if (rect.top < pad) {
      setOffsetY((prev) => prev + (pad - rect.top));
    }
  }, []);

  return (
    <div
      ref={ref}
      className="absolute z-50"
      style={{
        top: offsetY,
        ...(openLeft
          ? { right: "calc(100% + 2px)" }
          : { left: "calc(100% + 2px)" }),
      }}
    >
      {children}
    </div>
  );
}

function MenuPanel({
  t,
  nodes,
  onSelect,
  parentRightEdge,
  depth,
}: MenuPanelProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const openLeft = parentRightEdge + 220 > window.innerWidth;

  return (
    <div
      role="menu"
      className="min-w-[200px] max-w-[264px] w-max border rounded-[6px] py-1 shadow-[0_8px_24px_rgba(0,0,0,0.22)]"
      style={{
        backgroundColor: "var(--bg-elevated)",
        borderColor: "var(--rule-strong)",
      }}
    >
      {nodes.map((action, idx) => {
        const prev = nodes[idx - 1];
        const showDivider =
          depth === 0 &&
          prev &&
          (prev.group !== action.group || action.id === "show-more-options");
        const hasChildren = Boolean(action.children && action.children.length > 0);
        const isHovered = hoveredId === action.id;
        const shortcutLabel = formatShortcut(action.shortcut);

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
              type="button"
              role="menuitem"
              onClick={() => {
                if (!hasChildren) {
                  onSelect(action);
                }
              }}
              className="w-full px-2.5 py-1 flex items-center justify-between gap-3 text-left text-[12px] leading-[1.35] font-light hover:bg-[var(--bg-hover)] transition-colors duration-75 cursor-pointer"
              style={{
                backgroundColor:
                  isHovered && hasChildren ? "var(--bg-hover)" : undefined,
                color: action.accent ? "var(--accent)" : "var(--ink-primary)",
              }}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span
                  style={{
                    color: action.accent ? "var(--accent)" : "var(--ink-muted)",
                  }}
                >
                  <ActionIcon action={action} />
                </span>
                <span className="truncate">{resolveLabel(action, t)}</span>
              </span>
              {hasChildren ? (
                <ChevronRight
                  className="w-3.5 h-3.5 stroke-[1.3] shrink-0"
                  style={{ color: "var(--ink-muted)" }}
                />
              ) : (
                shortcutLabel && (
                  <span
                    className="font-mono-tech text-[9.5px] shrink-0"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {shortcutLabel}
                  </span>
                )
              )}
            </button>

            {hasChildren && isHovered && action.children && (
              <SubmenuWrapper openLeft={openLeft}>
                <MenuPanel
                  t={t}
                  nodes={action.children}
                  onSelect={onSelect}
                  parentRightEdge={
                    openLeft ? parentRightEdge - 220 : parentRightEdge + 220
                  }
                  depth={depth + 1}
                />
              </SubmenuWrapper>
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
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  const groupedActions = useMemo(() => {
    const primary = actions.filter((a) => !a.secondary);
    const secondary = actions.filter((a) => a.secondary);
    if (secondary.length === 0) return primary;

    const nonDanger = primary.filter((a) => a.group !== "danger");
    const danger = primary.filter((a) => a.group === "danger");
    const moreNode: ContextAction = {
      id: "show-more-options",
      moduleId: "core",
      label: "Show more options",
      group: "metadata",
      children: secondary,
    };
    return [...nonDanger, moreNode, ...danger];
  }, [actions]);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const nextLeft =
      x + rect.width > window.innerWidth - pad
        ? Math.max(pad, window.innerWidth - rect.width - pad)
        : Math.max(pad, x);
    const nextTop =
      y + rect.height > window.innerHeight - pad
        ? Math.max(pad, Math.min(window.innerHeight - rect.height - pad, y - rect.height))
        : Math.max(pad, y);
    setPos({ left: nextLeft, top: nextTop });
  }, [x, y, groupedActions.length]);

  useEffect(() => {
    const close = () => onClose();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const el = containerRef.current;
        if (!el) return;
        const buttons = Array.from(
          el.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]')
        );
        if (buttons.length === 0) return;
        e.preventDefault();
        const activeIdx = buttons.indexOf(
          document.activeElement as HTMLButtonElement
        );
        const delta = e.key === "ArrowDown" ? 1 : -1;
        const nextIdx =
          activeIdx === -1
            ? delta > 0
              ? 0
              : buttons.length - 1
            : (activeIdx + delta + buttons.length) % buttons.length;
        buttons[nextIdx]?.focus();
      }
    };
    window.addEventListener("click", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return (
    <div
      ref={containerRef}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-50"
      style={{ left: pos.left, top: pos.top }}
    >
      <MenuPanel
        t={t}
        nodes={groupedActions}
        onSelect={(action) => {
          onAction(action, item);
          onClose();
        }}
        parentRightEdge={pos.left + 230}
        depth={0}
      />
    </div>
  );
}
