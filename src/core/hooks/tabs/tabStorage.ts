import type { WorkspaceTab, WorkspaceTabKind } from "../../types";

export type ModuleTabKind = Exclude<
  WorkspaceTabKind,
  "home" | "explorer" | "editor" | "plugin"
>;

export interface WorkspaceTabBucket {
  tabs: WorkspaceTab[];
  activeTabId: string;
  history: string[];
}

export const MAX_TAB_HISTORY = 30;

let tabCounter = 0;

export function makeTabId(kind: WorkspaceTabKind): string {
  tabCounter += 1;
  return `tab-${kind}-${Date.now().toString(36)}-${tabCounter}`;
}

export function createDefaultHomeTab(workspaceId: string): WorkspaceTab {
  return {
    id: makeTabId("home"),
    kind: "home",
    workspaceId,
    pinned: true,
  };
}

export function createDefaultExplorerTab(
  workspaceId: string,
  relDir = ""
): WorkspaceTab {
  return {
    id: makeTabId("explorer"),
    kind: "explorer",
    workspaceId,
    relDir,
  };
}

export function sortTabsHomeFirst(tabs: WorkspaceTab[]): WorkspaceTab[] {
  const home = tabs.filter((t) => t.kind === "home");
  const pinned = tabs.filter((t) => t.kind !== "home" && t.pinned);
  const regular = tabs.filter((t) => t.kind !== "home" && !t.pinned);
  return [...home, ...pinned, ...regular];
}

export function createInitialBucket(workspaceId: string): WorkspaceTabBucket {
  const home = createDefaultHomeTab(workspaceId);
  return {
    tabs: [home],
    activeTabId: home.id,
    history: [home.id],
  };
}

export function normalizeBucket(
  bucket: WorkspaceTabBucket | undefined,
  workspaceId: string
): WorkspaceTabBucket {
  if (!bucket || bucket.tabs.length === 0) {
    return createInitialBucket(workspaceId);
  }
  const hasHome = bucket.tabs.some((t) => t.kind === "home");
  const ensured = hasHome
    ? bucket.tabs
    : [createDefaultHomeTab(workspaceId), ...bucket.tabs];
  const sorted = sortTabsHomeFirst(ensured);
  const hasActive = sorted.some((t) => t.id === bucket.activeTabId);
  const activeTabId = hasActive ? bucket.activeTabId : sorted[0].id;
  const history = hasActive ? bucket.history : [activeTabId];
  return {
    tabs: sorted,
    activeTabId,
    history,
  };
}

export function pushHistory(history: string[], tabId: string): string[] {
  return [tabId, ...history.filter((id) => id !== tabId)].slice(
    0,
    MAX_TAB_HISTORY
  );
}

/**
 * Preserves all open tabs across workspace switches, resetting explorer tabs
 * so they reopen at the root of the newly selected workspace.
 */
export function resetExplorerTabsForWorkspaceSwitch(
  bucket: WorkspaceTabBucket,
  nextWorkspaceId: string
): WorkspaceTabBucket {
  let changed = false;
  const nextTabs = bucket.tabs.map((t) => {
    if (
      t.kind === "explorer" &&
      (t.relDir || t.workspaceId !== nextWorkspaceId)
    ) {
      changed = true;
      return { ...t, workspaceId: nextWorkspaceId, relDir: "" };
    }
    return t;
  });
  return changed ? { ...bucket, tabs: nextTabs } : bucket;
}

export function serializeTabBucket(bucket: WorkspaceTabBucket): string {
  return JSON.stringify(bucket);
}

export function deserializeTabBucket(
  raw: string | null | undefined,
  workspaceId: string
): WorkspaceTabBucket {
  if (!raw) return createInitialBucket(workspaceId);
  try {
    const parsed = JSON.parse(raw) as Partial<WorkspaceTabBucket> | null;
    if (!parsed || !Array.isArray(parsed.tabs)) {
      return createInitialBucket(workspaceId);
    }
    const validTabs = parsed.tabs.filter(
      (t): t is WorkspaceTab =>
        Boolean(t) &&
        typeof t === "object" &&
        typeof t.id === "string" &&
        typeof t.kind === "string"
    );
    const history = Array.isArray(parsed.history)
      ? parsed.history.filter((id): id is string => typeof id === "string")
      : [];
    return normalizeBucket(
      {
        tabs: validTabs,
        activeTabId:
          typeof parsed.activeTabId === "string" ? parsed.activeTabId : "",
        history,
      },
      workspaceId
    );
  } catch {
    return createInitialBucket(workspaceId);
  }
}
