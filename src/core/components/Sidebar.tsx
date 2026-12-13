import { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Flame,
  LayoutDashboard,
  PlaySquare,
  Plus,
  StickyNote,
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
  moodboardOpen: boolean;
  moodboardCount: number;
  onOpenMoodboard: () => void;
  notesOpen: boolean;
  notesCount: number;
  onOpenNotes: () => void;
  youtubeOpen: boolean;
  youtubeCount: number;
  onOpenYoutube: () => void;
  ashtrayOpen: boolean;
  ashtrayCount: number;
  onOpenAshtray: () => void;
  dragState: DragState | null;
}

function FolderTreeItem({
  node,
  activeRelDir,
  ashtrayOpen,
  onNavigateDir,
  dragState,
  depth,
}: {
  node: FolderNode;
  activeRelDir: string;
  ashtrayOpen: boolean;
  onNavigateDir: (relDir: string) => void;
  dragState: DragState | null;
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
          data-drop-kind="folder"
          data-drop-rel={node.relPath}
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
  moodboardOpen,
  moodboardCount,
  onOpenMoodboard,
  notesOpen,
  notesCount,
  onOpenNotes,
  youtubeOpen,
  youtubeCount,
  onOpenYoutube,
  ashtrayOpen,
  ashtrayCount,
  onOpenAshtray,
  dragState,
}: SidebarProps) {
  const [wsOpen, setWsOpen] = useState(false);
  const [treeExpanded, setTreeExpanded] = useState(true);
  const explorerActive = !ashtrayOpen && !youtubeOpen && !moodboardOpen && !notesOpen;

  const activeWorkspace =
    workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0];

  const isRootDrop =
    dragState?.dropKind === "folder" && dragState.dropRelDir === "";
  const isAshtrayDrop = dragState?.dropKind === "ashtray";

  return (
    <aside
      className="w-[196px] shrink-0 border-r flex flex-col overflow-hidden px-2.5 py-3 select-none"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--rule)",
      }}
    >
      {/* Compact Workspace Switcher */}
      <div className="relative mb-4">
        <button
          onClick={() => setWsOpen((v) => !v)}
          className="w-full px-2.5 py-2 rounded-[3px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
          style={{
            backgroundColor: wsOpen ? "var(--bg-active)" : "transparent",
          }}
        >
          <div className="min-w-0">
            <div
              className="text-[12.5px] font-normal tracking-[0.01em] truncate"
              style={{ color: "var(--ink-primary)" }}
            >
              {activeWorkspace ? activeWorkspace.name.toLowerCase() : "—"}
            </div>
            {bilingual && activeWorkspace?.jpLabel && (
              <div
                className="text-[10px] font-extralight truncate"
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

      {/* Minimalist Collapsible Folder Tree */}
      <nav className="flex-1 overflow-y-auto space-y-0.5">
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
            data-drop-kind="folder"
            data-drop-rel=""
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
              depth={1}
            />
          ))}
      </nav>

      {/* Notes + Moodboard + Embedded YouTube + Ashtray Section */}
      <div className="pt-2.5 mt-2 border-t space-y-0.5" style={{ borderColor: "var(--rule)" }}>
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
              style={{
                color:
                  notesOpen || notesCount > 0
                    ? "var(--accent)"
                    : "var(--ink-faint)",
              }}
            />
            <span
              className="text-[12px] truncate"
              style={{ fontWeight: notesOpen ? 400 : 300 }}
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
              style={{
                color:
                  moodboardOpen || moodboardCount > 0
                    ? "var(--accent)"
                    : "var(--ink-faint)",
              }}
            />
            <span
              className="text-[12px] truncate"
              style={{ fontWeight: moodboardOpen ? 400 : 300 }}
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
              style={{
                color:
                  youtubeOpen || youtubeCount > 0
                    ? "var(--accent)"
                    : "var(--ink-faint)",
              }}
            />
            <span
              className="text-[12px] truncate"
              style={{ fontWeight: youtubeOpen ? 400 : 300 }}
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
          data-drop-kind="ashtray"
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
              style={{
                color:
                  isAshtrayDrop || ashtrayOpen || ashtrayCount > 0
                    ? "var(--accent)"
                    : "var(--ink-faint)",
              }}
            />
            <span
              className="text-[12px] truncate"
              style={{ fontWeight: ashtrayOpen || isAshtrayDrop ? 400 : 300 }}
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
    </aside>
  );
}
