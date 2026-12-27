import { formatUserDateTime } from "../../formatting";
import type { AutoTagQueueState } from "../../hooks/useAutoTagQueue";
import type {
  DrawerLevelFilter,
  NotificationCategory,
  NotificationEntry,
} from "../../notifications";

export interface AutoTagQueueControls {
  state: AutoTagQueueState;
  onApproveBackfill: () => void;
  onPause: () => void;
  onResume: () => void;
  onRetryFailed: () => void;
}

export const LEVEL_FILTERS: { id: DrawerLevelFilter; label: string }[] = [
  { id: "all", label: "ALL" },
  { id: "error", label: "ERRORS" },
  { id: "warning", label: "WARN" },
  { id: "success", label: "DONE" },
  { id: "info", label: "INFO" },
];

export const CATEGORY_OPTIONS: {
  id: "all" | NotificationCategory;
  label: string;
}[] = [
  { id: "all", label: "All Categories" },
  { id: "ai", label: "AI Chat" },
  { id: "auto-tag", label: "Auto-Tag" },
  { id: "media", label: "Media & Image" },
  { id: "files", label: "Files & Workspace" },
  { id: "downloads", label: "Downloads & YouTube" },
  { id: "archive", label: "Archive" },
  { id: "vault", label: "Vault" },
  { id: "vpn", label: "VPN" },
  { id: "focus", label: "Focus Timer" },
  { id: "backup", label: "Backup" },
  { id: "module", label: "Modules" },
  { id: "system", label: "System" },
];

export function formatRelativeTime(ts: number, now = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((now - ts) / 1000));
  if (diffSec < 10) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return formatUserDateTime(ts, false);
}

export function formatFullTime(ts: number): string {
  try {
    return formatUserDateTime(ts);
  } catch {
    return String(ts);
  }
}

export function filterNotificationEntries(
  items: readonly NotificationEntry[],
  levelFilter: DrawerLevelFilter,
  categoryFilter: "all" | NotificationCategory,
  query: string
): NotificationEntry[] {
  const q = query.trim().toLowerCase();
  return items.filter((it) => {
    if (levelFilter !== "all" && it.level !== levelFilter) {
      return false;
    }
    if (categoryFilter !== "all" && it.category !== categoryFilter) {
      return false;
    }
    if (q) {
      const hay =
        `${it.title} ${it.message} ${it.detail} ${it.source} ${it.category} ${it.level}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
