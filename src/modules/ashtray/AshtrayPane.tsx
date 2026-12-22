import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  ArrowDownWideNarrow,
  ArrowUpDown,
  ArrowUpNarrowWide,
  Check,
  ExternalLink,
  Filter,
  Folder,
  FolderOutput,
  FileCode2,
  Film,
  Grid2x2,
  Grid3x3,
  LayoutDashboard,
  LayoutGrid,
  List,
  Music,
  Image as ImageIcon,
  FileText,
  Flame,
  RotateCcw,
  Search,
  Square,
  TableProperties,
  X,
} from "lucide-react";
import type { Dictionary, Locale } from "../../core/i18n";
import { getSubLabel } from "../../core/i18n";
import type {
  AshtrayItem,
  ExplorerViewMode,
  FileCategory,
  WorkspaceEntry,
  WorkspaceItem,
} from "../../core/types";
import { Dropdown, type DropdownOption } from "../../core/ui";
import { useMultiSelect } from "../../core/hooks/useMultiSelect";
import {
  useAshtrayDisplayPrefs,
  type AshtraySortValue,
  type AshtraySourceFilter,
  type AshtrayTypeFilter,
} from "../../core/hooks/useExplorerDisplayPrefs";
import {
  FloatingSelectionDock,
  ImageThumbnailTile,
  VideoThumbnailTile,
} from "../../core/components/ExplorerCommandStrip";
import { ZineEmptyArt, ZineKanjiStamp } from "../../core/components/ZineArt";

interface AshtrayPaneProps {
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  items: AshtrayItem[];
  workspaces?: WorkspaceEntry[];
  onRetrieve: (id: string) => void;
  onRetrieveToMoodboard: (id: string) => void;
  onRetrieveToWorkspace: (id: string) => void;
  onBurn: (id: string) => void;
  onClearAll: () => Promise<void> | void;
  onOpenItem?: (item: WorkspaceItem) => void;
  isActive?: boolean;
}

type SourceFilter = AshtraySourceFilter;
type TypeFilter = AshtrayTypeFilter;
type AshtraySort = AshtraySortValue;

const SOURCE_OPTIONS: DropdownOption<SourceFilter>[] = [
  { value: "all", label: "All Sources" },
  { value: "workspace", label: "Workspace" },
  { value: "moodboard", label: "Moodboard" },
];

const TYPE_OPTIONS: DropdownOption<TypeFilter>[] = [
  { value: "all", label: "All Types" },
  { value: "folder", label: "Folders" },
  { value: "image", label: "Images" },
  { value: "video", label: "Videos" },
  { value: "audio", label: "Audio" },
  { value: "code", label: "Code" },
  { value: "text", label: "Text" },
];

const SORT_OPTIONS: DropdownOption<AshtraySort>[] = [
  { value: "deleted", label: "Deleted Date" },
  { value: "name", label: "Name" },
];

const VIEW_OPTIONS: DropdownOption<ExplorerViewMode>[] = [
  {
    value: "extra-large",
    label: "Extra Large",
    icon: <Square className="w-3 h-3 stroke-[1.35]" />,
  },
  {
    value: "large",
    label: "Large",
    icon: <Grid2x2 className="w-3 h-3 stroke-[1.35]" />,
  },
  {
    value: "medium",
    label: "Medium Icons",
    icon: <LayoutGrid className="w-3 h-3 stroke-[1.35]" />,
  },
  {
    value: "small",
    label: "Small Icons",
    icon: <Grid3x3 className="w-3 h-3 stroke-[1.35]" />,
  },
  {
    value: "list",
    label: "List",
    icon: <List className="w-3 h-3 stroke-[1.35]" />,
  },
  {
    value: "details",
    label: "Details",
    icon: <TableProperties className="w-3 h-3 stroke-[1.35]" />,
  },
];

function toWorkspaceItem(item: AshtrayItem): WorkspaceItem | null {
  if (!item.trashPath || item.category === "folder") return null;
  return {
    id: item.fileId || item.id,
    name: item.name,
    ext: item.ext,
    category: item.category,
    relPath: item.originalRelPath,
    path: item.trashPath,
    isDir: false,
    sizeBytes: item.sizeBytes,
    sizeLabel: item.sizeLabel,
    modified: item.deletedAt,
    modifiedUnix: 0,
    tags: item.tags,
    note: item.note,
  };
}

function toThumbItem(item: AshtrayItem) {
  return {
    path: item.trashPath ?? "",
    name: item.name,
    ext: item.ext,
    sizeBytes: item.sizeBytes,
    modified: item.deletedAt,
    category: item.category,
  };
}

function CategoryIcon({
  category,
  className = "w-3.5 h-3.5 stroke-[1.25] shrink-0",
}: {
  category: FileCategory;
  className?: string;
}) {
  switch (category) {
    case "folder":
      return <Folder className={className} />;
    case "code":
      return <FileCode2 className={className} />;
    case "video":
      return <Film className={className} />;
    case "audio":
      return <Music className={className} />;
    case "image":
      return <ImageIcon className={className} />;
    default:
      return <FileText className={className} />;
  }
}

function formatDeletedAt(raw: string, locale: Locale): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "—") return trimmed || "—";

  const match = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/
  );
  if (!match) return trimmed;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const timePart = match[4] && match[5] ? `${match[4]}:${match[5]}` : "";

  const target = new Date(year, month - 1, day);
  if (
    Number.isNaN(target.getTime()) ||
    target.getFullYear() !== year ||
    target.getMonth() !== month - 1 ||
    target.getDate() !== day
  ) {
    return trimmed;
  }

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round(
    (todayStart.getTime() - target.getTime()) / 86_400_000
  );

  if (diffDays === 0) {
    if (locale === "ja") return timePart ? `今日 ${timePart}` : "今日";
    return timePart ? `Today, ${timePart}` : "Today";
  }
  if (diffDays === 1) {
    if (locale === "ja") return timePart ? `昨日 ${timePart}` : "昨日";
    return timePart ? `Yesterday, ${timePart}` : "Yesterday";
  }

  return new Intl.DateTimeFormat(locale === "ja" ? "ja-JP" : "en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(target);
}

const CENTER_SPARKS = [
  { x: "-38px", y: "-52px", delay: "0.18s", size: 4 },
  { x: "34px", y: "-58px", delay: "0.26s", size: 3 },
  { x: "-52px", y: "-18px", delay: "0.34s", size: 3 },
  { x: "50px", y: "-24px", delay: "0.22s", size: 4 },
  { x: "-16px", y: "-74px", delay: "0.4s", size: 3 },
  { x: "18px", y: "-70px", delay: "0.3s", size: 3 },
];

export function AshtrayPane({
  t,
  locale,
  bilingual,
  items,
  workspaces = [],
  onRetrieve,
  onRetrieveToMoodboard,
  onRetrieveToWorkspace,
  onBurn,
  onClearAll,
  onOpenItem,
  isActive = true,
}: AshtrayPaneProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmBurnId, setConfirmBurnId] = useState<string | null>(null);
  const [confirmBatchBurn, setConfirmBatchBurn] = useState(false);
  const [burningAll, setBurningAll] = useState(false);
  const [optimisticallyCleared, setOptimisticallyCleared] = useState(false);
  const burnTimersRef = useRef<number[]>([]);
  const [query, setQuery] = useState("");
  const {
    sourceFilter,
    setSourceFilter,
    categoryFilter,
    setCategoryFilter,
    sortBy,
    setSortBy,
    sortDir,
    toggleSortDir,
    viewMode,
    setViewMode,
  } = useAshtrayDisplayPrefs();
  const subLabel = getSubLabel("ashtrayTitle", locale, bilingual);
  const selection = useMultiSelect<string>();

  const workspaceNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const ws of workspaces) {
      map.set(ws.id, ws.name);
    }
    return map;
  }, [workspaces]);

  const getWorkspaceLabel = (item: AshtrayItem): string => {
    if (item.sourceKind === "moodboard") {
      return item.moodboardName || t.ashtrayMoodboardBadge;
    }
    if (item.sourceKind === "downloads") {
      return "Downloads";
    }
    if (item.sourceKind === "youtube") return "YouTube library";
    if (item.sourceKind === "note") return "Notes";
    if (item.sourceKind === "library" || item.sourceKind === "library_root") {
      const b = item.libraryBucket;
      return b ? `Library / ${b[0].toUpperCase()}${b.slice(1)}` : "Library";
    }
    return workspaceNameMap.get(item.workspaceId) || "—";
  };

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = (optimisticallyCleared ? [] : items).filter((item) => {
      const src = item.sourceKind === "moodboard" ? "moodboard" : "workspace";
      if (sourceFilter !== "all" && src !== sourceFilter) return false;
      if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
      if (!q) return true;
      const wsLabel =
        item.sourceKind === "moodboard"
          ? item.moodboardName || t.ashtrayMoodboardBadge
          : item.sourceKind === "downloads"
          ? "Downloads"
          : workspaceNameMap.get(item.workspaceId) || "";
      return (
        item.name.toLowerCase().includes(q) ||
        item.originalRelPath.toLowerCase().includes(q) ||
        (item.payloadJson?.toLowerCase().includes(q) ?? false) ||
        item.ext.toLowerCase().includes(q) ||
        wsLabel.toLowerCase().includes(q) ||
        (item.moodboardName?.toLowerCase().includes(q) ?? false)
      );
    });

    const dir = sortDir === "asc" ? 1 : -1;
    return [...matched].sort((a, b) => {
      if (sortBy === "name") {
        return (
          a.name.localeCompare(b.name, undefined, {
            numeric: true,
            sensitivity: "base",
          }) * dir
        );
      }
      const dateCmp = a.deletedAt.localeCompare(b.deletedAt);
      if (dateCmp !== 0) return dateCmp * dir;
      return a.id.localeCompare(b.id, undefined, { numeric: true }) * dir;
    });
  }, [items, optimisticallyCleared, query, sourceFilter, categoryFilter, sortBy, sortDir, workspaceNameMap, t.ashtrayMoodboardBadge]);

  const orderedIds = useMemo(() => filteredItems.map((it) => it.id), [filteredItems]);
  const selectedItems = useMemo(
    () => items.filter((it) => selection.selectedSet.has(it.id)),
    [items, selection.selectedSet]
  );

  useEffect(() => {
    const valid = new Set(items.map((it) => it.id));
    if (selection.selectedKeys.some((k) => !valid.has(k))) {
      selection.setSelection(selection.selectedKeys.filter((k) => valid.has(k)));
    }
  }, [items, selection]);

  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (inInput) return;

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "a") {
        if (orderedIds.length > 0) {
          e.preventDefault();
          selection.selectAll(orderedIds);
        }
      } else if (e.key === "Escape" && selection.count > 0) {
        selection.clearSelection();
        setConfirmBatchBurn(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isActive, orderedIds, selection]);

  const handleBatchRetrieve = () => {
    for (const item of selectedItems) {
      if (item.sourceKind === "moodboard") {
        onRetrieveToMoodboard(item.id);
      } else {
        onRetrieve(item.id);
      }
    }
    selection.clearSelection();
    setConfirmBatchBurn(false);
  };

  const handleBatchBurn = () => {
    for (const item of selectedItems) {
      onBurn(item.id);
    }
    selection.clearSelection();
    setConfirmBatchBurn(false);
  };

  useEffect(() => {
    return () => {
      for (const timer of burnTimersRef.current) {
        window.clearTimeout(timer);
      }
      burnTimersRef.current = [];
    };
  }, []);

  const triggerBurnAll = () => {
    if (burningAll || items.length === 0) return;
    setConfirmClear(false);
    setConfirmBatchBurn(false);
    selection.clearSelection();
    setBurningAll(true);
    setOptimisticallyCleared(true);
    void Promise.resolve(onClearAll()).catch(() => setOptimisticallyCleared(false));
    const finishTimer = window.setTimeout(() => {
      setBurningAll(false);
    }, 550);
    burnTimersRef.current.push(finishTimer);
  };

  const hasActiveFilter =
    query.trim() !== "" || sourceFilter !== "all" || categoryFilter !== "all";

  const isIconGrid =
    viewMode === "extra-large" || viewMode === "large" || viewMode === "medium";

  const gridConfig =
    viewMode === "extra-large"
      ? { minCol: 204, previewH: 136, iconCls: "w-11 h-11 stroke-[1.1]" }
      : viewMode === "large"
      ? { minCol: 154, previewH: 96, iconCls: "w-8 h-8 stroke-[1.15]" }
      : { minCol: 124, previewH: 68, iconCls: "w-6 h-6 stroke-[1.2]" };

  const hasMoodboardInView = useMemo(
    () => filteredItems.some((item) => item.sourceKind === "moodboard"),
    [filteredItems]
  );

  const detailsGridCols = hasMoodboardInView
    ? "grid-cols-[minmax(180px,1fr)_64px_300px] sm:grid-cols-[minmax(180px,1fr)_140px_64px_300px] md:grid-cols-[minmax(180px,1fr)_140px_64px_124px_300px]"
    : "grid-cols-[minmax(180px,1fr)_64px_168px] sm:grid-cols-[minmax(180px,1fr)_140px_64px_168px] md:grid-cols-[minmax(180px,1fr)_140px_64px_124px_168px]";

  const renderItemActions = (item: AshtrayItem, compact = false) => {
    const burning = confirmBurnId === item.id;
    const isMoodboard = item.sourceKind === "moodboard";
    const openable = toWorkspaceItem(item);
    return (
      <div
        className="flex items-center gap-1 shrink-0 whitespace-nowrap"
        onClick={(e) => e.stopPropagation()}
      >
        {onOpenItem && openable && (
          <button
            onClick={() => onOpenItem(openable)}
            className={
              compact
                ? "w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer"
                : "h-7 px-2 rounded-[2px] flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-active)] transition-colors cursor-pointer"
            }
            style={{ color: "var(--ink-secondary)" }}
            title="Open"
          >
            <ExternalLink className="w-3 h-3 stroke-[1.35]" />
            {!compact && <span>Open</span>}
          </button>
        )}
        {isMoodboard ? (
          <>
            <button
              onClick={() => onRetrieveToMoodboard(item.id)}
              className={
                compact
                  ? "w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer"
                  : "h-7 px-2 rounded-[2px] flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-active)] transition-colors cursor-pointer"
              }
              style={{ color: "var(--ink-secondary)" }}
              title={t.ashtrayRetrieveMoodboard}
            >
              <LayoutDashboard className="w-3 h-3 stroke-[1.35]" />
              {!compact && <span>{t.ashtrayRetrieveMoodboard}</span>}
            </button>
            <button
              onClick={() => onRetrieveToWorkspace(item.id)}
              className={
                compact
                  ? "w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer"
                  : "h-7 px-2 rounded-[2px] flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-active)] transition-colors cursor-pointer"
              }
              style={{ color: "var(--ink-secondary)" }}
              title={t.ashtrayRetrieveWorkspace}
            >
              <FolderOutput className="w-3 h-3 stroke-[1.35]" />
              {!compact && <span>{t.ashtrayRetrieveWorkspace}</span>}
            </button>
          </>
        ) : (
          <button
            onClick={() => onRetrieve(item.id)}
            className={
              compact
                ? "w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer"
                : "h-7 px-2 rounded-[2px] flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-active)] transition-colors cursor-pointer"
            }
            style={{ color: "var(--ink-secondary)" }}
            title={t.ashtrayRetrieve}
          >
            <RotateCcw className="w-3 h-3 stroke-[1.35]" />
            {!compact && <span>{t.ashtrayRetrieve}</span>}
          </button>
        )}

        {burning ? (
          <button
            onClick={() => {
              onBurn(item.id);
              setConfirmBurnId(null);
            }}
            onBlur={() => setConfirmBurnId(null)}
            className="h-6 px-2 rounded-[2px] flex items-center gap-1 text-[10px] font-normal cursor-pointer"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-ink)",
            }}
          >
            <Flame className="w-2.5 h-2.5 stroke-[1.5]" />
            <span>{t.ashtrayBurn}?</span>
          </button>
        ) : (
          <button
            onClick={() => setConfirmBurnId(item.id)}
            className={
              compact
                ? "w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--accent-soft)] cursor-pointer"
                : "h-7 px-2 rounded-[2px] flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--accent-soft)] transition-colors cursor-pointer"
            }
            style={{ color: "var(--accent)" }}
            title={t.ashtrayBurn}
          >
            <Flame className="w-3 h-3 stroke-[1.35]" />
            {!compact && <span>{t.ashtrayBurn}</span>}
          </button>
        )}
      </div>
    );
  };

  return (
    <section
      className="relative flex-1 flex flex-col min-w-0 overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Top Bar (46px matching ExplorerPane) */}
      <div
        className="h-[46px] shrink-0 border-b px-4 grid grid-cols-[1fr_minmax(180px,380px)_1fr] items-center gap-3"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="atelier-title text-[12px] shrink-0"
            style={{ color: "var(--ink-primary)" }}
          >
            {t.ashtrayTitle}
          </span>
          {bilingual && (
            <ZineKanjiStamp
              kanji="灰"
              label={subLabel}
              className="hidden md:inline-flex"
            />
          )}
          {items.length > 0 && (
            <span
              className="font-mono-tech text-[10px] shrink-0"
              style={{ color: "var(--ink-muted)" }}
            >
              · {items.length}
            </span>
          )}
        </div>

        {/* Center Search */}
        {items.length > 0 ? (
          <div
            className="flex items-center gap-2 px-3 h-[30px] w-full rounded-[2px]"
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
            {query && (
              <button
                onClick={() => setQuery("")}
                className="w-4 h-4 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                style={{ color: "var(--ink-faint)" }}
              >
                <X className="w-3 h-3 stroke-[1.4]" />
              </button>
            )}
          </div>
        ) : (
          <div />
        )}

        {/* Right: Clear Ashtray */}
        <div className="flex items-center justify-end gap-2">
          {items.length > 0 &&
            (confirmClear ? (
              <>
                <button
                  onClick={() => setConfirmClear(false)}
                  className="h-7 px-2.5 rounded-[2px] text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {t.newFileCancel}
                </button>
                <button
                  disabled={burningAll}
                  onClick={triggerBurnAll}
                  className="h-7 px-3 rounded-[2px] flex items-center gap-1.5 text-[11px] font-normal transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-ink)",
                  }}
                >
                  <Flame className="w-3 h-3 stroke-[1.5]" />
                  <span>{t.ashtrayConfirmBurn}</span>
                </button>
              </>
            ) : (
              <button
                disabled={burningAll}
                onClick={() => setConfirmClear(true)}
                className="h-7 px-3 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer disabled:opacity-50"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-secondary)",
                }}
              >
                <Flame
                  className="w-3 h-3 stroke-[1.35]"
                  style={{ color: "var(--accent)" }}
                />
                <span>{t.ashtrayClear}</span>
              </button>
            ))}
        </div>
      </div>

      {/* File Explorer Command Strip: Source + Type Dropdowns | Sort Dropdown + Dir | View Dropdown */}
      {items.length > 0 && (
        <div
          className="h-[38px] shrink-0 border-b px-4 flex items-center justify-between gap-3"
          style={{ borderColor: "var(--rule)" }}
        >
          <div className="flex items-center gap-1.5">
            <Dropdown
              value={sourceFilter}
              options={SOURCE_OPTIONS}
              onChange={setSourceFilter}
              icon={<Filter className="w-3 h-3 stroke-[1.35]" />}
              prefix="SOURCE"
              activeHighlight={sourceFilter !== "all"}
              ariaLabel="Filter by source"
            />
            <Dropdown
              value={categoryFilter}
              options={TYPE_OPTIONS}
              onChange={setCategoryFilter}
              prefix="TYPE"
              activeHighlight={categoryFilter !== "all"}
              ariaLabel="Filter by type"
            />
            {hasActiveFilter && (
              <span
                className="font-mono-tech text-[10px] ml-1"
                style={{ color: "var(--ink-faint)" }}
              >
                {filteredItems.length} / {items.length}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <Dropdown
              value={sortBy}
              options={SORT_OPTIONS}
              onChange={setSortBy}
              icon={<ArrowUpDown className="w-3 h-3 stroke-[1.35]" />}
              prefix="SORT"
              align="right"
              ariaLabel="Sort ashtray items"
            />
            <button
              onClick={toggleSortDir}
              className="w-[26px] h-[26px] rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--rule)",
                color: "var(--ink-secondary)",
              }}
              title={sortDir === "asc" ? "Ascending" : "Descending"}
            >
              {sortDir === "asc" ? (
                <ArrowUpNarrowWide className="w-3 h-3 stroke-[1.35]" />
              ) : (
                <ArrowDownWideNarrow className="w-3 h-3 stroke-[1.35]" />
              )}
            </button>

            <div
              className="h-4 w-[1px] mx-1"
              style={{ backgroundColor: "var(--rule)" }}
            />

            <Dropdown
              value={viewMode}
              options={VIEW_OPTIONS}
              onChange={setViewMode}
              prefix="VIEW"
              align="right"
              ariaLabel="View mode"
            />
          </div>
        </div>
      )}

      {/* Content */}
      {items.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-10 select-none">
          <ZineEmptyArt
            variant="ashtray"
            title={t.ashtrayEmpty}
            bilingual={bilingual}
          />
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-10 gap-3 select-none">
          <p
            className="text-[12.5px] font-light tracking-[0.04em]"
            style={{ color: "var(--ink-muted)" }}
          >
            {t.paletteEmpty}
          </p>
          <button
            onClick={() => {
              setQuery("");
              setSourceFilter("all");
              setCategoryFilter("all");
            }}
            className="h-7 px-3 rounded-[2px] border text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink-secondary)",
            }}
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div
          className={`flex-1 overflow-y-auto select-none flex flex-col pb-20 ${
            burningAll ? "ashtray-incinerate" : ""
          }`}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              selection.clearSelection();
              setConfirmBatchBurn(false);
            }
          }}
        >
          {viewMode === "details" ? (
            /* DETAILS VIEW */
            <div className="min-w-0">
              <div
                className={`sticky top-0 z-10 grid ${detailsGridCols} items-center gap-3 px-4 h-[28px] border-b font-mono-tech text-[9.5px] tracking-[0.08em]`}
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--rule)",
                  color: "var(--ink-faint)",
                }}
              >
                <span>{t.colName}</span>
                <span className="hidden sm:inline truncate">WORKSPACE</span>
                <span className="text-right">{t.colSize}</span>
                <span className="text-right hidden md:inline">DELETED</span>
                <span className="text-right pr-2">ACTIONS</span>
              </div>

              <div className="px-2 py-1.5 space-y-[1px]">
                {filteredItems.map((item) => {
                  const isMoodboard = item.sourceKind === "moodboard";
                  const isSelected = selection.isSelected(item.id);
                  return (
                    <div
                      key={item.id}
                      onClick={(e) => selection.handleItemClick(item.id, orderedIds, e)}
                      className={`group grid ${detailsGridCols} items-center gap-3 px-2 h-[42px] rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer`}
                      style={{
                        backgroundColor: isSelected ? "var(--bg-active)" : undefined,
                      }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            selection.toggleKey(item.id);
                          }}
                          className={`w-3.5 h-3.5 rounded-[2px] border flex items-center justify-center shrink-0 transition-opacity cursor-pointer ${
                            isSelected ? "opacity-100" : "opacity-30 group-hover:opacity-85"
                          }`}
                          style={{
                            borderColor: isSelected ? "var(--accent)" : "var(--rule-strong)",
                            backgroundColor: isSelected ? "var(--accent)" : "transparent",
                            color: "var(--accent-ink)",
                          }}
                          aria-label={`Select ${item.name}`}
                        >
                          {isSelected && <Check className="w-2.5 h-2.5 stroke-[2]" />}
                        </button>
                        <span
                          style={{
                            color: isMoodboard ? "var(--accent)" : "var(--ink-faint)",
                          }}
                        >
                          <CategoryIcon category={item.category} />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="text-[12.5px] font-light truncate"
                              style={{ color: "var(--ink-primary)" }}
                            >
                              {item.name}
                            </span>
                            {(isMoodboard || item.sourceKind === "youtube" || item.sourceKind === "note") && (
                              <span
                                className="font-mono-tech text-[8.5px] tracking-[0.08em] px-1.5 py-[1px] rounded-[2px] border shrink-0"
                                style={{
                                  borderColor: "var(--rule-strong)",
                                  color: "var(--accent)",
                                  backgroundColor: "var(--bg-elevated)",
                                }}
                              >
                                {isMoodboard ? t.ashtrayMoodboardBadge : item.sourceKind === "youtube" ? "YOUTUBE" : "NOTE"}
                              </span>
                            )}
                          </div>
                          <div
                            className="font-mono-tech text-[9.5px] font-light truncate"
                            style={{ color: "var(--ink-faint)" }}
                          >
                            {item.sourceKind === "youtube" ? "YouTube bookmark" : item.sourceKind === "note" ? "Markdown note" : isMoodboard
                              ? item.originalRelPath
                              : `/${item.originalRelPath}`}
                          </div>
                        </div>
                      </div>

                      <span
                        className="font-mono-tech text-[10.5px] font-light hidden sm:inline truncate"
                        style={{
                          color: isMoodboard ? "var(--accent)" : "var(--ink-secondary)",
                        }}
                        title={getWorkspaceLabel(item)}
                      >
                        {getWorkspaceLabel(item)}
                      </span>

                      <span
                        className="font-mono-tech text-[10.5px] font-light text-right truncate"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {item.sizeLabel}
                      </span>

                      <span
                        className="font-mono-tech text-[10px] font-light text-right hidden md:inline truncate"
                        style={{ color: "var(--ink-faint)" }}
                        title={item.deletedAt}
                      >
                        {formatDeletedAt(item.deletedAt, locale)}
                      </span>

                      <div className="flex justify-end">
                        {renderItemActions(item, false)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : viewMode === "list" ? (
            /* LIST VIEW */
            <div className="px-3 py-2 space-y-[1px]">
              {filteredItems.map((item) => {
                const isMoodboard = item.sourceKind === "moodboard";
                const isSelected = selection.isSelected(item.id);
                return (
                  <div
                    key={item.id}
                    onClick={(e) => selection.handleItemClick(item.id, orderedIds, e)}
                    className="group flex items-center justify-between gap-3 px-2.5 h-[30px] rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                    style={{
                      backgroundColor: isSelected ? "var(--bg-active)" : undefined,
                    }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        style={{
                          color: isMoodboard ? "var(--accent)" : "var(--ink-faint)",
                        }}
                      >
                        <CategoryIcon category={item.category} />
                      </span>
                      <span
                        className="text-[12.5px] font-light truncate"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {item.name}
                      </span>
                      <span
                        className="font-mono-tech text-[9.5px] font-light truncate shrink-0 max-w-[140px]"
                        style={{
                          color: isMoodboard ? "var(--accent)" : "var(--ink-faint)",
                        }}
                        title={getWorkspaceLabel(item)}
                      >
                        {getWorkspaceLabel(item)}
                      </span>
                      {isMoodboard && (
                        <span
                          className="font-mono-tech text-[8.5px] px-1 py-[0.5px] rounded-[2px] border shrink-0"
                          style={{
                            borderColor: "var(--rule)",
                            color: "var(--accent)",
                          }}
                        >
                          MB
                        </span>
                      )}
                    </div>
                    <div className="opacity-0 group-hover:opacity-100 transition-opacity">
                      {renderItemActions(item, true)}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : viewMode === "small" ? (
            /* SMALL ICONS VIEW */
            <div className="p-3.5 grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-1.5">
              {filteredItems.map((item) => {
                const isMoodboard = item.sourceKind === "moodboard";
                const isSelected = selection.isSelected(item.id);
                return (
                  <div
                    key={item.id}
                    onClick={(e) => selection.handleItemClick(item.id, orderedIds, e)}
                    className="group flex items-center justify-between gap-2 px-2.5 h-[34px] rounded-[2px] border hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                    style={{
                      borderColor: isSelected ? "var(--accent)" : "var(--rule)",
                      backgroundColor: isSelected ? "var(--bg-active)" : undefined,
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        style={{
                          color: isMoodboard ? "var(--accent)" : "var(--ink-faint)",
                        }}
                      >
                        <CategoryIcon category={item.category} />
                      </span>
                      <span
                        className="text-[12px] font-light truncate"
                        style={{ color: "var(--ink-primary)" }}
                        title={item.name}
                      >
                        {item.name}
                      </span>
                    </div>
                    <div className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                      {renderItemActions(item, true)}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : isIconGrid ? (
            /* MEDIUM / LARGE / EXTRA LARGE ICONS VIEW */
            <div
              className="p-4 grid gap-3"
              style={{
                gridTemplateColumns: `repeat(auto-fill, minmax(${gridConfig.minCol}px, 1fr))`,
              }}
            >
              {filteredItems.map((item) => {
                const isMoodboard = item.sourceKind === "moodboard";
                const isSelected = selection.isSelected(item.id);
                return (
                  <div
                    key={item.id}
                    onClick={(e) => selection.handleItemClick(item.id, orderedIds, e)}
                    onDoubleClick={(e) => {
                      const target = toWorkspaceItem(item);
                      if (target && onOpenItem) {
                        e.stopPropagation();
                        onOpenItem(target);
                      }
                    }}
                    className="group rounded-[3px] border flex flex-col overflow-hidden hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                    style={{
                      borderColor: isSelected ? "var(--accent)" : "var(--rule)",
                      backgroundColor: isSelected ? "var(--bg-active)" : "var(--bg-elevated)",
                    }}
                  >
                    <div
                      className="relative flex items-center justify-center overflow-hidden"
                      style={{
                        height: gridConfig.previewH,
                        backgroundColor: "var(--bg-surface)",
                      }}
                    >
                      {item.category === "image" && item.trashPath ? (
                        <ImageThumbnailTile
                          item={toThumbItem(item)}
                          iconCls={gridConfig.iconCls}
                        />
                      ) : item.category === "video" && item.trashPath ? (
                        <VideoThumbnailTile
                          item={toThumbItem(item)}
                          iconCls={gridConfig.iconCls}
                        />
                      ) : (
                        <>
                          <span
                            className="absolute top-1.5 left-2 font-mono-tech text-[9px] uppercase"
                            style={{ color: "var(--ink-faint)" }}
                          >
                            {item.ext}
                          </span>
                          <div
                            style={{
                              color: isMoodboard ? "var(--accent)" : "var(--ink-muted)",
                            }}
                          >
                            <CategoryIcon
                              category={item.category}
                              className={gridConfig.iconCls}
                            />
                          </div>
                        </>
                      )}
                      {isMoodboard && (
                        <span
                          className="absolute top-1.5 right-2 font-mono-tech text-[8.5px] px-1 py-[1px] rounded-[2px] border"
                          style={{
                            borderColor: "var(--rule-strong)",
                            color: "var(--accent)",
                            backgroundColor: "var(--bg-elevated)",
                          }}
                        >
                          MB
                        </span>
                      )}

                      <div
                        className="absolute bottom-1.5 right-1.5 opacity-0 group-hover:opacity-100 transition-opacity rounded-[2px] p-0.5 backdrop-blur-sm"
                        style={{
                          backgroundColor:
                            "color-mix(in srgb, var(--bg-canvas) 85%, transparent)",
                        }}
                      >
                        {renderItemActions(item, true)}
                      </div>
                    </div>

                    <div className="px-2.5 py-2">
                      <div
                        className="text-[12px] font-light truncate"
                        style={{ color: "var(--ink-primary)" }}
                        title={item.name}
                      >
                        {item.name}
                      </div>
                      <div className="flex items-center justify-between text-[9.5px] mt-0.5 font-mono-tech">
                        <span style={{ color: "var(--ink-muted)" }}>
                          {item.sizeLabel}
                        </span>
                        <span
                          className="truncate max-w-[116px]"
                          style={{ color: "var(--ink-faint)" }}
                          title={item.deletedAt}
                        >
                          {formatDeletedAt(item.deletedAt, locale)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      )}

      {/* Floating Multi-select Batch Action Dock (zero layout shift) */}
      <FloatingSelectionDock
        count={selectedItems.length}
        totalCount={filteredItems.length}
        onSelectAll={() => selection.selectAll(orderedIds)}
        onClear={() => {
          selection.clearSelection();
          setConfirmBatchBurn(false);
        }}
      >
        <button
          type="button"
          onClick={handleBatchRetrieve}
          className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{
            borderColor: "var(--rule-strong)",
            backgroundColor: "var(--bg-surface)",
            color: "var(--ink-primary)",
          }}
        >
          <RotateCcw className="w-3 h-3 stroke-[1.35]" />
          <span>{t.ashtrayRetrieve}</span>
        </button>

        {confirmBatchBurn ? (
          <button
            type="button"
            onClick={handleBatchBurn}
            onBlur={() => setConfirmBatchBurn(false)}
            className="h-7 px-2.5 rounded-[2px] flex items-center gap-1.5 text-[11px] font-normal cursor-pointer"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-ink)",
            }}
          >
            <Flame className="w-3 h-3 stroke-[1.4]" />
            <span>
              Confirm {t.ashtrayBurn} ({selectedItems.length})
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmBatchBurn(true)}
            className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-surface)",
              color: "var(--ink-secondary)",
            }}
          >
            <Flame className="w-3 h-3 stroke-[1.35]" />
            <span>{t.ashtrayBurn}</span>
          </button>
        )}
      </FloatingSelectionDock>
      {burningAll && (
        <div
          className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
          style={{ backgroundColor: "color-mix(in srgb, var(--bg-canvas) 65%, transparent)" }}
          aria-hidden="true"
        >
          <div className="ashtray-flame-center relative flex flex-col items-center justify-center">
            {/* Expanding crisp geometric rings */}
            <span
              className="ashtray-ring-expand absolute w-24 h-24 rounded-full border"
              style={{ borderColor: "var(--accent)" }}
            />
            <span
              className="ashtray-ring-expand absolute w-24 h-24 rounded-full border"
              style={{ borderColor: "var(--accent)", animationDelay: "0.28s" }}
            />

            {/* Minimal geometric spark dots radiating from the flame */}
            {CENTER_SPARKS.map((s, idx) => (
              <span
                key={idx}
                className="ashtray-spark-dot absolute rounded-full"
                style={
                  {
                    width: `${s.size}px`,
                    height: `${s.size}px`,
                    backgroundColor: "var(--accent)",
                    "--spark-x": s.x,
                    "--spark-y": s.y,
                    "--spark-delay": s.delay,
                  } as CSSProperties
                }
              />
            ))}

            {/* Stylized Graphic Flame SVG */}
            <svg
              width="76"
              height="92"
              viewBox="0 0 76 92"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="relative z-10"
            >
              {/* Outer stylized flame silhouette */}
              <path
                d="M38 4C38 4 58 22 63 40C67 54 61 68 52 76C48 80 43 83 38 84C33 83 28 80 24 76C15 68 9 54 13 40C16 29 24 19 29 14C29 22 33 26 33 26C33 17 38 4 38 4Z"
                fill="var(--accent)"
              />
              {/* Inner stylized ember core */}
              <path
                className="ashtray-flame-core"
                d="M38 38C38 38 49 48 50 59C51 68 45 76 38 78C31 76 25 68 26 59C27 48 38 38 38 38Z"
                fill="var(--bg-canvas)"
              />
              {/* Center geometric dot */}
              <circle cx="38" cy="64" r="4.5" fill="var(--accent)" />
            </svg>

            {/* Editorial label */}
            <div className="mt-4 flex items-center gap-2">
              <span
                className="font-mono-tech text-[10.5px] tracking-[0.2em] uppercase"
                style={{ color: "var(--ink-primary)" }}
              >
                BURNING
              </span>
              {bilingual && (
                <span
                  className="font-jp text-[11px] font-light"
                  style={{ color: "var(--accent)" }}
                >
                  焼却
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
