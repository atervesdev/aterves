import type { Locale } from "../../core/i18n";
import type { AshtrayItem, ExplorerViewMode } from "../../core/types";
import type { DropdownOption } from "../../core/ui";
import type {
  AshtraySortValue,
  AshtraySourceFilter,
  AshtrayTypeFilter,
} from "../../core/hooks/useExplorerDisplayPrefs";
import { ashtrayItemToWorkspaceItem } from "../../core/file-browser";

export type SourceFilter = AshtraySourceFilter;
export type TypeFilter = AshtrayTypeFilter;
export type AshtraySort = AshtraySortValue;

export { ashtrayItemToWorkspaceItem };

export const SOURCE_OPTIONS: DropdownOption<SourceFilter>[] = [
  { value: "all", label: "All Sources" },
  { value: "workspace", label: "Workspace" },
  { value: "moodboard", label: "Moodboard" },
];

export const TYPE_OPTIONS: DropdownOption<TypeFilter>[] = [
  { value: "all", label: "All Types" },
  { value: "folder", label: "Folders" },
  { value: "image", label: "Images" },
  { value: "video", label: "Videos" },
  { value: "audio", label: "Audio" },
  { value: "code", label: "Code" },
  { value: "text", label: "Text" },
];

export const SORT_OPTIONS: DropdownOption<AshtraySort>[] = [
  { value: "deleted", label: "Deleted Date" },
  { value: "name", label: "Name" },
];

export const CENTER_SPARKS = [
  { x: "-38px", y: "-52px", delay: "0.18s", size: 4 },
  { x: "34px", y: "-58px", delay: "0.26s", size: 3 },
  { x: "-52px", y: "-18px", delay: "0.34s", size: 3 },
  { x: "50px", y: "-24px", delay: "0.22s", size: 4 },
  { x: "-16px", y: "-74px", delay: "0.4s", size: 3 },
  { x: "18px", y: "-70px", delay: "0.3s", size: 3 },
];

export function toThumbItem(item: AshtrayItem) {
  return {
    path: item.trashPath ?? "",
    name: item.name,
    ext: item.ext,
    sizeBytes: item.sizeBytes,
    modified: item.deletedAt,
    category: item.category,
  };
}

export function getAshtrayWorkspaceLabel(
  item: AshtrayItem,
  workspaceNameMap: Map<string, string>,
  moodboardBadgeLabel: string
): string {
  if (item.sourceKind === "moodboard") {
    return item.moodboardName || moodboardBadgeLabel;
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
}

export function getAshtrayGridConfig(viewMode: ExplorerViewMode) {
  if (viewMode === "extra-large") {
    return { minCol: 204, previewH: 136, iconCls: "w-11 h-11 stroke-[1.1]" };
  }
  if (viewMode === "large") {
    return { minCol: 154, previewH: 96, iconCls: "w-8 h-8 stroke-[1.15]" };
  }
  return { minCol: 124, previewH: 68, iconCls: "w-6 h-6 stroke-[1.2]" };
}

export function formatDeletedAt(raw: string, locale: Locale): string {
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
