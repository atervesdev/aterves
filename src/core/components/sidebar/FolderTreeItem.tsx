import { useState } from "react";
import { ChevronRight, Home } from "lucide-react";
import type { Dictionary } from "../../i18n";
import type { DragState, FolderNode } from "../../types";

interface FolderTreeItemProps {
  node: FolderNode;
  activeRelDir: string;
  ashtrayOpen: boolean;
  onNavigateDir: (relDir: string) => void;
  dragState: DragState | null;
  dropEnabled: boolean;
  depth: number;
}

export function FolderTreeItem({
  node,
  activeRelDir,
  ashtrayOpen,
  onNavigateDir,
  dragState,
  dropEnabled,
  depth,
}: FolderTreeItemProps) {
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

interface WorkspaceFolderTreeProps {
  t: Dictionary;
  bilingual: boolean;
  homeOpen: boolean;
  onOpenHome: () => void;
  explorerActive: boolean;
  activeRelDir: string;
  onNavigateDir: (relDir: string) => void;
  folderTree: FolderNode[];
  dragState: DragState | null;
  collapsed: boolean;
  isRootDrop: boolean;
}

export function WorkspaceFolderTree({
  t,
  bilingual,
  homeOpen,
  onOpenHome,
  explorerActive,
  activeRelDir,
  onNavigateDir,
  folderTree,
  dragState,
  collapsed,
  isRootDrop,
}: WorkspaceFolderTreeProps) {
  const [treeExpanded, setTreeExpanded] = useState(true);

  return (
    <div className="space-y-0.5">
      <button
        type="button"
        onClick={onOpenHome}
        className="w-full px-2.5 h-8 mb-1 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
        style={{
          backgroundColor: homeOpen ? "var(--bg-active)" : "transparent",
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
            className="aterves-control text-[11.5px] truncate"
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
    </div>
  );
}
