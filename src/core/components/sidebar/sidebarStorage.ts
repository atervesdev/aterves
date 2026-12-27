import { isTauriRuntime } from "../../ipc";
import { savePreference } from "../../../modules/preferences/api";
import type { CategoryId } from "./types";

export const SIDEBAR_CATS_STORAGE_KEY = "aterves:sidebar:categories:v1";
export const SIDEBAR_CATS_PREF_KEY = "sidebarCategories";
export const BUILTIN_LIBRARY_FOLDERS = [
  "Documents",
  "Pictures",
  "Audio",
  "Videos",
] as const;

let cachedSidebarCats: Record<CategoryId, boolean> | null = null;
const sidebarCatListeners = new Set<(state: Record<CategoryId, boolean>) => void>();

export function parseSidebarCats(raw: string): Record<CategoryId, boolean> | null {
  try {
    const parsed = JSON.parse(raw) as Partial<Record<CategoryId, boolean>>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    return {
      organize: Boolean(parsed.organize),
      tools: Boolean(parsed.tools),
    };
  } catch {
    return null;
  }
}

export function hydrateSidebarFromPreferences(
  prefs: Record<string, string>
): void {
  const fromDb = prefs[SIDEBAR_CATS_PREF_KEY];
  if (fromDb) {
    const parsed = parseSidebarCats(fromDb);
    if (parsed) {
      cachedSidebarCats = parsed;
      sidebarCatListeners.forEach((fn) => fn(parsed));
    }
  }
}

export function subscribeSidebarCategories(
  listener: (state: Record<CategoryId, boolean>) => void
): () => void {
  sidebarCatListeners.add(listener);
  return () => {
    sidebarCatListeners.delete(listener);
  };
}

export function loadCategoryState(): Record<CategoryId, boolean> {
  if (cachedSidebarCats) return cachedSidebarCats;
  if (!isTauriRuntime()) {
    try {
      const raw = window.localStorage.getItem(SIDEBAR_CATS_STORAGE_KEY);
      const parsed = raw ? parseSidebarCats(raw) : null;
      if (parsed) {
        cachedSidebarCats = parsed;
        return parsed;
      }
    } catch {
      // Ignore storage read errors
    }
  }
  return { organize: false, tools: false };
}

export function saveCategoryState(state: Record<CategoryId, boolean>): void {
  cachedSidebarCats = state;
  if (isTauriRuntime()) {
    void savePreference(SIDEBAR_CATS_PREF_KEY, JSON.stringify(state));
    return;
  }
  try {
    window.localStorage.setItem(SIDEBAR_CATS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage write errors
  }
}

export function findDuplicateLibraryFolder(
  candidateName: string,
  customFolders: string[]
): string | null {
  const trimmed = candidateName.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  return (
    [...BUILTIN_LIBRARY_FOLDERS, ...customFolders].find(
      (folder) => folder.toLowerCase() === lower
    ) ?? null
  );
}

export function filterCustomLibraryFolders(libraryFolders: string[]): string[] {
  const builtinLower = new Set(BUILTIN_LIBRARY_FOLDERS.map((f) => f.toLowerCase()));
  return libraryFolders.filter((name) => !builtinLower.has(name.toLowerCase()));
}
