import { useCallback, useEffect, useState } from "react";
import { isTauriRuntime } from "../ipc";
import type { ExplorerViewMode, FileCategory, LibraryBucket } from "../types";
import type {
  ExplorerFilterValue,
  ExplorerSortDir,
  ExplorerSortValue,
} from "../components/ExplorerCommandStrip";
import { savePreference } from "../../modules/preferences/api";

const PREF_KEY = "explorerDisplayPrefs";
const STORAGE_KEY = "aterves.explorerDisplayPrefs";

export type ExplorerDisplayScope =
  | "explorer"
  | `library-${LibraryBucket}`
  | "this-pc"
  | "youtube";

export interface ExplorerDisplayPrefs {
  filter: ExplorerFilterValue;
  sortBy: ExplorerSortValue;
  sortDir: ExplorerSortDir;
  viewMode: ExplorerViewMode;
}

export type AshtraySourceFilter = "all" | "workspace" | "moodboard";
export type AshtrayTypeFilter = "all" | FileCategory;
export type AshtraySortValue = "deleted" | "name";

export interface AshtrayDisplayPrefs {
  sourceFilter: AshtraySourceFilter;
  categoryFilter: AshtrayTypeFilter;
  sortBy: AshtraySortValue;
  sortDir: ExplorerSortDir;
  viewMode: ExplorerViewMode;
}

interface PersistedDisplayPrefsMap {
  scopes: Partial<Record<ExplorerDisplayScope, Partial<ExplorerDisplayPrefs>>>;
  ashtray?: Partial<AshtrayDisplayPrefs>;
}

const VALID_VIEW_MODES = new Set<string>([
  "extra-large",
  "large",
  "medium",
  "small",
  "list",
  "details",
]);
const VALID_FILTERS = new Set<string>([
  "all",
  "folder",
  "code",
  "video",
  "audio",
  "image",
  "text",
  "tagged",
]);
const VALID_CATEGORIES = new Set<string>([
  "all",
  "folder",
  "code",
  "video",
  "audio",
  "image",
  "text",
]);
const VALID_SORT_BY = new Set<string>(["name", "modified", "size", "type"]);
const VALID_SORT_DIR = new Set<string>(["asc", "desc"]);
const VALID_ASHTRAY_SOURCE = new Set<string>(["all", "workspace", "moodboard"]);
const VALID_ASHTRAY_SORT = new Set<string>(["deleted", "name"]);

const DEFAULT_SCOPE_PREFS: Record<ExplorerDisplayScope, ExplorerDisplayPrefs> = {
  explorer: {
    filter: "all",
    sortBy: "name",
    sortDir: "asc",
    viewMode: "details",
  },
  "library-documents": {
    filter: "all",
    sortBy: "name",
    sortDir: "asc",
    viewMode: "details",
  },
  "library-pictures": {
    filter: "all",
    sortBy: "name",
    sortDir: "asc",
    viewMode: "large",
  },
  "library-audio": {
    filter: "all",
    sortBy: "name",
    sortDir: "asc",
    viewMode: "details",
  },
  "library-videos": {
    filter: "all",
    sortBy: "name",
    sortDir: "asc",
    viewMode: "large",
  },
  "this-pc": {
    filter: "all",
    sortBy: "name",
    sortDir: "asc",
    viewMode: "details",
  },
  youtube: {
    filter: "all",
    sortBy: "name",
    sortDir: "asc",
    viewMode: "medium",
  },
};

const DEFAULT_ASHTRAY_PREFS: AshtrayDisplayPrefs = {
  sourceFilter: "all",
  categoryFilter: "all",
  sortBy: "deleted",
  sortDir: "desc",
  viewMode: "details",
};

let cachedStore: PersistedDisplayPrefsMap | null = null;
const listeners = new Set<() => void>();

function notifyListeners(): void {
  listeners.forEach((fn) => fn());
}

function sanitizeScopeEntry(
  raw: unknown,
  allowTagged: boolean
): Partial<ExplorerDisplayPrefs> {
  if (!raw || typeof raw !== "object") return {};
  const obj = raw as Record<string, unknown>;
  const out: Partial<ExplorerDisplayPrefs> = {};
  if (
    typeof obj.filter === "string" &&
    VALID_FILTERS.has(obj.filter) &&
    (allowTagged || obj.filter !== "tagged")
  ) {
    out.filter = obj.filter as ExplorerFilterValue;
  }
  if (typeof obj.sortBy === "string" && VALID_SORT_BY.has(obj.sortBy)) {
    out.sortBy = obj.sortBy as ExplorerSortValue;
  }
  if (typeof obj.sortDir === "string" && VALID_SORT_DIR.has(obj.sortDir)) {
    out.sortDir = obj.sortDir as ExplorerSortDir;
  }
  if (typeof obj.viewMode === "string" && VALID_VIEW_MODES.has(obj.viewMode)) {
    out.viewMode = obj.viewMode as ExplorerViewMode;
  }
  return out;
}

function sanitizeAshtrayEntry(raw: unknown): Partial<AshtrayDisplayPrefs> {
  if (!raw || typeof raw !== "object") return {};
  const obj = raw as Record<string, unknown>;
  const out: Partial<AshtrayDisplayPrefs> = {};
  if (
    typeof obj.sourceFilter === "string" &&
    VALID_ASHTRAY_SOURCE.has(obj.sourceFilter)
  ) {
    out.sourceFilter = obj.sourceFilter as AshtraySourceFilter;
  }
  if (
    typeof obj.categoryFilter === "string" &&
    VALID_CATEGORIES.has(obj.categoryFilter)
  ) {
    out.categoryFilter = obj.categoryFilter as AshtrayTypeFilter;
  }
  if (typeof obj.sortBy === "string" && VALID_ASHTRAY_SORT.has(obj.sortBy)) {
    out.sortBy = obj.sortBy as AshtraySortValue;
  }
  if (typeof obj.sortDir === "string" && VALID_SORT_DIR.has(obj.sortDir)) {
    out.sortDir = obj.sortDir as ExplorerSortDir;
  }
  if (typeof obj.viewMode === "string" && VALID_VIEW_MODES.has(obj.viewMode)) {
    out.viewMode = obj.viewMode as ExplorerViewMode;
  }
  return out;
}

function parseStore(raw: string): PersistedDisplayPrefsMap | null {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return null;
    const rawScopes =
      parsed.scopes && typeof parsed.scopes === "object"
        ? (parsed.scopes as Record<string, unknown>)
        : {};
    const scopes: PersistedDisplayPrefsMap["scopes"] = {};
    for (const key of Object.keys(DEFAULT_SCOPE_PREFS) as ExplorerDisplayScope[]) {
      if (rawScopes[key]) {
        scopes[key] = sanitizeScopeEntry(rawScopes[key], key === "explorer");
      }
    }
    // Custom Library buckets use dynamic scopes such as "library-Software".
    // Keep their validated display settings when hydrating the preference map.
    for (const [key, value] of Object.entries(rawScopes)) {
      if (key.startsWith("library-") && key.length > "library-".length && !(key in DEFAULT_SCOPE_PREFS)) {
        scopes[key as ExplorerDisplayScope] = sanitizeScopeEntry(value, false);
      }
    }
    const ashtray = parsed.ashtray
      ? sanitizeAshtrayEntry(parsed.ashtray)
      : undefined;
    return { scopes, ...(ashtray ? { ashtray } : {}) };
  } catch {
    return null;
  }
}

function getStore(): PersistedDisplayPrefsMap {
  if (cachedStore) return cachedStore;
  if (!isTauriRuntime() && typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? parseStore(raw) : null;
      if (parsed) {
        cachedStore = parsed;
        return parsed;
      }
    } catch {
      // Ignore storage read errors
    }
  }
  cachedStore = { scopes: {} };
  return cachedStore;
}

function persistStore(next: PersistedDisplayPrefsMap): void {
  cachedStore = next;
  notifyListeners();
  const serialized = JSON.stringify(next);
  if (isTauriRuntime()) {
    void savePreference(PREF_KEY, serialized);
    return;
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, serialized);
    } catch {
      // Ignore storage write errors
    }
  }
}

export function hydrateExplorerDisplayPrefs(
  prefs: Record<string, string>
): void {
  const fromDb = prefs[PREF_KEY];
  if (fromDb) {
    const parsed = parseStore(fromDb);
    if (parsed) {
      cachedStore = parsed;
      notifyListeners();
    }
    return;
  }
  if (typeof window === "undefined") return;
  try {
    const legacy = window.localStorage.getItem(STORAGE_KEY);
    if (!legacy) return;
    const parsed = parseStore(legacy);
    if (parsed) {
      cachedStore = parsed;
      notifyListeners();
      if (isTauriRuntime()) {
        void savePreference(PREF_KEY, JSON.stringify(parsed));
        window.localStorage.removeItem(STORAGE_KEY);
      }
    }
  } catch {
    // Ignore storage errors
  }
}

function resolveScopePrefs(scope: ExplorerDisplayScope): ExplorerDisplayPrefs {
  const store = getStore();
  const defaults =
    DEFAULT_SCOPE_PREFS[scope] ??
    (scope.startsWith("library-")
      ? DEFAULT_SCOPE_PREFS["library-documents"]
      : DEFAULT_SCOPE_PREFS.explorer);
  return {
    ...defaults,
    ...(store.scopes[scope] ?? {}),
  };
}

function resolveAshtrayPrefs(): AshtrayDisplayPrefs {
  const store = getStore();
  return {
    ...DEFAULT_ASHTRAY_PREFS,
    ...(store.ashtray ?? {}),
  };
}

function updateScopePrefs(
  scope: ExplorerDisplayScope,
  updater: (prev: ExplorerDisplayPrefs) => ExplorerDisplayPrefs
): void {
  const store = getStore();
  const prev = resolveScopePrefs(scope);
  const nextEntry = updater(prev);
  persistStore({
    ...store,
    scopes: {
      ...store.scopes,
      [scope]: nextEntry,
    },
  });
}

function updateAshtrayPrefs(
  updater: (prev: AshtrayDisplayPrefs) => AshtrayDisplayPrefs
): void {
  const store = getStore();
  const prev = resolveAshtrayPrefs();
  persistStore({
    ...store,
    ashtray: updater(prev),
  });
}

export function useExplorerDisplayPrefs(scope: ExplorerDisplayScope) {
  const [state, setState] = useState<ExplorerDisplayPrefs>(() =>
    resolveScopePrefs(scope)
  );

  useEffect(() => {
    setState(resolveScopePrefs(scope));
    const onChange = () => setState(resolveScopePrefs(scope));
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
    };
  }, [scope]);

  const setCategoryFilter = useCallback(
    (filter: ExplorerFilterValue) => {
      updateScopePrefs(scope, (prev) => ({ ...prev, filter }));
    },
    [scope]
  );

  const setSortBy = useCallback(
    (sortBy: ExplorerSortValue) => {
      updateScopePrefs(scope, (prev) => ({ ...prev, sortBy }));
    },
    [scope]
  );

  const setSortDir = useCallback(
    (sortDir: ExplorerSortDir) => {
      updateScopePrefs(scope, (prev) => ({ ...prev, sortDir }));
    },
    [scope]
  );

  const toggleSortDir = useCallback(() => {
    updateScopePrefs(scope, (prev) => ({
      ...prev,
      sortDir: prev.sortDir === "asc" ? "desc" : "asc",
    }));
  }, [scope]);

  const toggleColumnSort = useCallback(
    (col: ExplorerSortValue) => {
      updateScopePrefs(scope, (prev) =>
        prev.sortBy === col
          ? { ...prev, sortDir: prev.sortDir === "asc" ? "desc" : "asc" }
          : { ...prev, sortBy: col, sortDir: "asc" }
      );
    },
    [scope]
  );

  const setViewMode = useCallback(
    (viewMode: ExplorerViewMode) => {
      updateScopePrefs(scope, (prev) => ({ ...prev, viewMode }));
    },
    [scope]
  );

  return {
    categoryFilter: state.filter,
    setCategoryFilter,
    sortBy: state.sortBy,
    setSortBy,
    sortDir: state.sortDir,
    setSortDir,
    toggleSortDir,
    toggleColumnSort,
    viewMode: state.viewMode,
    setViewMode,
  };
}

export function useAshtrayDisplayPrefs() {
  const [state, setState] = useState<AshtrayDisplayPrefs>(() =>
    resolveAshtrayPrefs()
  );

  useEffect(() => {
    setState(resolveAshtrayPrefs());
    const onChange = () => setState(resolveAshtrayPrefs());
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  const setSourceFilter = useCallback((sourceFilter: AshtraySourceFilter) => {
    updateAshtrayPrefs((prev) => ({ ...prev, sourceFilter }));
  }, []);

  const setCategoryFilter = useCallback((categoryFilter: AshtrayTypeFilter) => {
    updateAshtrayPrefs((prev) => ({ ...prev, categoryFilter }));
  }, []);

  const setSortBy = useCallback((sortBy: AshtraySortValue) => {
    updateAshtrayPrefs((prev) => ({ ...prev, sortBy }));
  }, []);

  const toggleSortDir = useCallback(() => {
    updateAshtrayPrefs((prev) => ({
      ...prev,
      sortDir: prev.sortDir === "asc" ? "desc" : "asc",
    }));
  }, []);

  const setViewMode = useCallback((viewMode: ExplorerViewMode) => {
    updateAshtrayPrefs((prev) => ({ ...prev, viewMode }));
  }, []);

  return {
    sourceFilter: state.sourceFilter,
    setSourceFilter,
    categoryFilter: state.categoryFilter,
    setCategoryFilter,
    sortBy: state.sortBy,
    setSortBy,
    sortDir: state.sortDir,
    toggleSortDir,
    viewMode: state.viewMode,
    setViewMode,
  };
}
