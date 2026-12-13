import { useState } from "react";
import {
  Folder,
  FileCode2,
  Film,
  Music,
  Image as ImageIcon,
  FileText,
  Search,
  List,
  LayoutGrid,
  PanelRight,
  Copy,
  Check,
  ArrowUp,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type { DragState, FileCategory, WorkspaceItem } from "../../core/types";

interface ExplorerPaneProps {
  t: Dictionary;
  currentFullPath: string;
  activeRelDir: string;
  items: WorkspaceItem[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onOpenItem: (item: WorkspaceItem) => void;
  onNavigateUp: () => void;
  onContextMenu: (e: React.MouseEvent, item: WorkspaceItem | null) => void;
  onStartDrag: (item: WorkspaceItem, e: React.PointerEvent) => void;
  dragState: DragState | null;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
}

function CategoryIcon({ category }: { category: FileCategory }) {
  const cls = "w-3.5 h-3.5 stroke-[1.25] shrink-0";
  switch (category) {
    case "folder":
      return <Folder className={cls} />;
    case "code":
      return <FileCode2 className={cls} />;
    case "video":
      return <Film className={cls} />;
    case "audio":
      return <Music className={cls} />;
    case "image":
      return <ImageIcon className={cls} />;
    default:
      return <FileText className={cls} />;
  }
}

export function ExplorerPane({
  t,
  currentFullPath,
  activeRelDir,
  items,
  selectedId,
  onSelect,
  onOpenItem,
  onNavigateUp,
  onContextMenu,
  onStartDrag,
  dragState,
  inspectorOpen,
  onToggleInspector,
}: ExplorerPaneProps) {
  const [query, setQuery] = useState("");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [copiedPath, setCopiedPath] = useState(false);

  const filtered = items.filter((item) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      item.name.toLowerCase().includes(q) ||
      item.ext.toLowerCase().includes(q) ||
      item.tags.some((tag) => tag.toLowerCase().includes(q))
    );
  });

  const handleCopyCurrentPath = () => {
    void navigator.clipboard?.writeText(currentFullPath);
    setCopiedPath(true);
    window.setTimeout(() => setCopiedPath(false), 1400);
  };

  return (
    <section
      className="flex-1 flex flex-col min-w-0"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Top Bar: Up + Copy Path (left) | Long Centered Search (center) | View & Dossier (right) */}
      <div
        className="h-[46px] shrink-0 border-b px-4 grid grid-cols-[1fr_minmax(240px,460px)_1fr] items-center gap-3"
        style={{ borderColor: "var(--rule)" }}
      >
        {/* Left: Up button (only in subfolders) + Copy Path */}
        <div className="flex items-center gap-1">
          {activeRelDir !== "" && (
            <button
              onClick={onNavigateUp}
              className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
              title="Parent folder"
            >
              <ArrowUp className="w-3.5 h-3.5 stroke-[1.35]" />
            </button>
          )}
          <button
            onClick={handleCopyCurrentPath}
            className="h-[28px] px-2.5 flex items-center gap-1.5 text-[11.5px] font-light rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
            style={{
              color: copiedPath ? "var(--accent)" : "var(--ink-muted)",
            }}
            title={currentFullPath}
          >
            {copiedPath ? (
              <Check className="w-3.5 h-3.5 stroke-[1.4]" />
            ) : (
              <Copy className="w-3.5 h-3.5 stroke-[1.3]" />
            )}
            <span>{copiedPath ? t.copied : t.copyPath}</span>
          </button>
        </div>

        {/* Center: Long Search Bar */}
        <div
          className="flex items-center gap-2.5 px-3 h-[30px] w-full rounded-[2px]"
          style={{ backgroundColor: "var(--bg-surface)" }}
        >
          <Search
            className="w-3.5 h-3.5 stroke-[1.3] shrink-0"
            style={{ color: "var(--ink-muted)" }}
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full bg-transparent outline-none text-[12px] font-light placeholder:text-[var(--ink-faint)]"
            style={{ color: "var(--ink-primary)" }}
          />
        </div>

        {/* Right: List / Grid + Dossier Toggle */}
        <div className="flex items-center justify-end gap-0.5">
          <button
            onClick={() => setViewMode("list")}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{
              backgroundColor:
                viewMode === "list" ? "var(--bg-active)" : "transparent",
              color:
                viewMode === "list"
                  ? "var(--ink-primary)"
                  : "var(--ink-muted)",
            }}
            title={t.viewList}
          >
            <List className="w-3.5 h-3.5 stroke-[1.35]" />
          </button>
          <button
            onClick={() => setViewMode("grid")}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{
              backgroundColor:
                viewMode === "grid" ? "var(--bg-active)" : "transparent",
              color:
                viewMode === "grid"
                  ? "var(--ink-primary)"
                  : "var(--ink-muted)",
            }}
            title={t.viewGrid}
          >
            <LayoutGrid className="w-3.5 h-3.5 stroke-[1.35]" />
          </button>
          <button
            onClick={onToggleInspector}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer ml-1"
            style={{
              backgroundColor: inspectorOpen
                ? "var(--bg-active)"
                : "transparent",
              color: inspectorOpen
                ? "var(--ink-primary)"
                : "var(--ink-muted)",
            }}
            title={t.inspectorTitle}
          >
            <PanelRight className="w-3.5 h-3.5 stroke-[1.35]" />
          </button>
        </div>
      </div>

      {/* Main View */}
      {viewMode === "list" ? (
        <div
          className="flex-1 overflow-y-auto px-3 py-2.5"
          onClick={() => onSelect(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            onSelect(null);
            onContextMenu(e, null);
          }}
        >
          {filtered.length === 0 ? (
            <div
              className="h-full flex items-center justify-center text-[12px] font-light"
              style={{ color: "var(--ink-faint)" }}
            >
              —
            </div>
          ) : (
            <div className="space-y-[1px]">
              {filtered.map((item) => {
                const selected = item.id === selectedId;
                const isDraggingThis = dragState?.item.id === item.id;
                const isFolderDrop =
                  item.category === "folder" &&
                  dragState?.dropKind === "folder" &&
                  dragState.dropRelDir === item.relPath;
                return (
                  <div
                    key={item.id}
                    data-drop-kind={item.category === "folder" ? "folder" : undefined}
                    data-drop-rel={item.category === "folder" ? item.relPath : undefined}
                    onPointerDown={(e) => {
                      if (e.button === 0) onStartDrag(item, e);
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect(item.id);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      onOpenItem(item);
                    }}
                    onContextMenu={(e) => {
                      e.stopPropagation();
                      onSelect(item.id);
                      onContextMenu(e, item);
                    }}
                    className="flex items-center justify-between gap-4 px-3 h-[38px] rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                    style={{
                      backgroundColor: isFolderDrop
                        ? "var(--accent-soft)"
                        : selected
                        ? "var(--bg-active)"
                        : "transparent",
                      outline: isFolderDrop ? "1px solid var(--accent)" : "none",
                      opacity: isDraggingThis ? 0.42 : 1,
                    }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        style={{
                          color:
                            item.category === "folder"
                              ? "var(--accent)"
                              : selected
                              ? "var(--ink-primary)"
                              : "var(--ink-muted)",
                        }}
                      >
                        <CategoryIcon category={item.category} />
                      </span>
                      <span
                        className="text-[13px] truncate"
                        style={{
                          color: "var(--ink-primary)",
                          fontWeight: selected ? 400 : 300,
                        }}
                      >
                        {item.name}
                      </span>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <div className="hidden sm:flex items-center gap-1.5">
                        {item.tags.map((tag) => (
                          <span
                            key={tag}
                            className="text-[10px] px-1.5 py-[1px] rounded-[2px] tracking-[0.04em] font-light"
                            style={{
                              backgroundColor:
                                tag === "NEEDS-CMP"
                                  ? "var(--accent-soft)"
                                  : "var(--bg-surface)",
                              color:
                                tag === "NEEDS-CMP"
                                  ? "var(--accent)"
                                  : "var(--ink-secondary)",
                            }}
                          >
                            {tag.toLowerCase()}
                          </span>
                        ))}
                      </div>

                      <span
                        className="font-mono-tech text-[11px] font-light w-[62px] text-right"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {item.sizeLabel}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div
          className="flex-1 overflow-y-auto p-5"
          onClick={() => onSelect(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            onSelect(null);
            onContextMenu(e, null);
          }}
        >
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {filtered.map((item) => {
              const selected = item.id === selectedId;
              const isDraggingThis = dragState?.item.id === item.id;
              const isFolderDrop =
                item.category === "folder" &&
                dragState?.dropKind === "folder" &&
                dragState.dropRelDir === item.relPath;
              return (
                <div
                  key={item.id}
                  data-drop-kind={item.category === "folder" ? "folder" : undefined}
                  data-drop-rel={item.category === "folder" ? item.relPath : undefined}
                  onPointerDown={(e) => {
                    if (e.button === 0) onStartDrag(item, e);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect(item.id);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onOpenItem(item);
                  }}
                  onContextMenu={(e) => {
                    e.stopPropagation();
                    onSelect(item.id);
                    onContextMenu(e, item);
                  }}
                  className="rounded-[3px] border flex flex-col cursor-pointer transition-colors duration-100 hover:bg-[var(--bg-hover)] overflow-hidden"
                  style={{
                    borderColor:
                      isFolderDrop || selected ? "var(--accent)" : "var(--rule)",
                    backgroundColor: isFolderDrop
                      ? "var(--accent-soft)"
                      : selected
                      ? "var(--bg-active)"
                      : "var(--bg-elevated)",
                    opacity: isDraggingThis ? 0.42 : 1,
                  }}
                >
                  <div
                    className="h-[96px] relative flex items-center justify-center"
                    style={{ backgroundColor: "var(--bg-surface)" }}
                  >
                    <span
                      className="absolute top-2 left-2.5 font-mono-tech text-[9.5px] uppercase"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      {item.ext}
                    </span>
                    {item.media?.resolution && (
                      <span
                        className="absolute bottom-2 right-2.5 font-mono-tech text-[9.5px]"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {item.media.resolution}
                      </span>
                    )}
                    <div
                      style={{
                        color:
                          item.category === "folder"
                            ? "var(--accent)"
                            : "var(--ink-muted)",
                      }}
                    >
                      <CategoryIcon category={item.category} />
                    </div>
                  </div>

                  <div className="px-3 py-2.5">
                    <div
                      className="text-[12.5px] font-light truncate mb-1"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {item.name}
                    </div>
                    <div className="flex items-center justify-between text-[10.5px]">
                      <span
                        className="font-mono-tech"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {item.sizeLabel}
                      </span>
                      <span style={{ color: "var(--ink-faint)" }}>
                        {item.tags[0]?.toLowerCase() ?? ""}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
