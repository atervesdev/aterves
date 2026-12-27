export type ShortcutsSubTab =
  | "all"
  | "navigation"
  | "search"
  | "files"
  | "studio"
  | "about";

export interface ShortcutItem {
  keys: string;
  action: string;
}

export interface ShortcutCategory {
  id: Exclude<ShortcutsSubTab, "all" | "about">;
  title: string;
  shortLabel: string;
  items: ShortcutItem[];
}

export const SHORTCUT_CATEGORIES: ShortcutCategory[] = [
  {
    id: "navigation",
    title: "Navigation & Tabs",
    shortLabel: "Navigation",
    items: [
      { keys: "Ctrl + T", action: "New Explorer tab" },
      { keys: "Ctrl + W", action: "Close active tab" },
      { keys: "Ctrl + Tab", action: "Next tab (Shift for previous)" },
      { keys: "Ctrl + 1–9", action: "Jump directly to tab" },
      { keys: "Enter", action: "Open folder or inline editor" },
      { keys: "Backspace", action: "Navigate to parent folder" },
      { keys: "Esc", action: "Close modal, exit editor, or return" },
    ],
  },
  {
    id: "search",
    title: "Search, Clipboard & AI",
    shortLabel: "Search & AI",
    items: [
      { keys: "Ctrl + K", action: "Command Palette" },
      { keys: "Ctrl + Shift + F", action: "Unified Global Search" },
      { keys: "Ctrl + Shift + A", action: "Open AI Chat tab" },
      { keys: "Ctrl + V", action: "Smart Clipboard paste" },
      { keys: "Ctrl + Shift + V", action: "Clipboard History modal" },
    ],
  },
  {
    id: "files",
    title: "Files & Selection",
    shortLabel: "Files",
    items: [
      { keys: "Ctrl + N", action: "New file" },
      { keys: "Ctrl + Shift + N", action: "New folder" },
      { keys: "Ctrl + A", action: "Select all items" },
      { keys: "Ctrl + C / X", action: "Copy or cut items" },
      { keys: "Ctrl + Shift + C", action: "Copy item or folder path" },
      { keys: "Ctrl + Shift + R", action: "Batch Rename items" },
      { keys: "F2", action: "Rename (Batch for 2+)" },
      { keys: "Delete", action: "Move item to Ashtray" },
      { keys: "Ctrl + Drag", action: "Copy instead of move" },
      { keys: "Alt + R", action: "Reveal in Explorer" },
      { keys: "Alt + T", action: "Open in Terminal" },
    ],
  },
  {
    id: "studio",
    title: "Studio & Utilities",
    shortLabel: "Studio",
    items: [
      { keys: "Alt + N", action: "Quick Note modal" },
      { keys: "Alt + Shift + N", action: "Notifications & Error Log" },
      { keys: "Ctrl + Shift + L", action: "Lock E2EE Vault" },
    ],
  },
];

export function resolveShortcutsSubTab(tab?: string): ShortcutsSubTab | null {
  if (
    tab === "all" ||
    tab === "navigation" ||
    tab === "search" ||
    tab === "files" ||
    tab === "studio" ||
    tab === "about"
  ) {
    return tab;
  }
  return null;
}

export function mergePluginShortcuts(
  base: ShortcutCategory[],
  dynamicDocs: { doc: { keys: string; action: string; category?: string } }[]
): ShortcutCategory[] {
  return base.map((cat) => {
    const extra = dynamicDocs
      .filter(({ doc }) => (doc.category ?? "studio") === cat.id)
      .map(({ doc }) => ({ keys: doc.keys, action: doc.action }));
    return extra.length > 0 ? { ...cat, items: [...cat.items, ...extra] } : cat;
  });
}

export function filterShortcutCategories(
  categories: ShortcutCategory[],
  query: string
): ShortcutCategory[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return [];
  return categories
    .map((cat) => ({
      ...cat,
      items: cat.items.filter(
        (item) =>
          item.keys.toLowerCase().includes(trimmed) ||
          item.action.toLowerCase().includes(trimmed) ||
          cat.title.toLowerCase().includes(trimmed)
      ),
    }))
    .filter((cat) => cat.items.length > 0);
}

export function balanceShortcutColumns(
  categories: ShortcutCategory[],
  isUnfilteredAll: boolean
): { left: ShortcutCategory[]; right: ShortcutCategory[] } {
  const byId = new Map(categories.map((c) => [c.id, c]));
  if (
    isUnfilteredAll &&
    categories.length === 4 &&
    byId.has("files") &&
    byId.has("search") &&
    byId.has("studio") &&
    byId.has("navigation")
  ) {
    return {
      left: [byId.get("files")!, byId.get("search")!],
      right: [byId.get("studio")!, byId.get("navigation")!],
    };
  }

  const left: ShortcutCategory[] = [];
  const right: ShortcutCategory[] = [];
  let leftCount = 0;
  let rightCount = 0;
  for (const cat of [...categories].sort(
    (a, b) => b.items.length - a.items.length
  )) {
    if (leftCount <= rightCount) {
      left.push(cat);
      leftCount += cat.items.length;
    } else {
      right.push(cat);
      rightCount += cat.items.length;
    }
  }
  return { left, right };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatCheckedAt(unixSecs: number | null): string {
  if (!unixSecs) return "Never checked";
  try {
    return new Date(unixSecs * 1000).toLocaleString();
  } catch {
    return "Recently";
  }
}
