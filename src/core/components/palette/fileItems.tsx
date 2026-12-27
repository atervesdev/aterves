import {
  FileCode2,
  FileText,
  Film,
  Folder,
  Image as ImageIcon,
  Music,
  Sparkles,
} from "lucide-react";
import {
  dispatchModuleAction,
  getContextActionsFor,
  getModuleById,
} from "../../registry";
import type { FileCategory } from "../../types";
import {
  flattenContextActions,
  flattenFolderTree,
  type PaletteItem,
} from "../CommandPalette";
import { PALETTE_ICON_CLS, type PaletteBuilderContext } from "./types";

const BACKGROUND_ONLY_IDS = new Set([
  "new-file",
  "new-folder",
  "paste-item",
]);

export function categoryIcon(category: FileCategory) {
  switch (category) {
    case "folder":
      return <Folder className={PALETTE_ICON_CLS} />;
    case "code":
      return <FileCode2 className={PALETTE_ICON_CLS} />;
    case "video":
      return <Film className={PALETTE_ICON_CLS} />;
    case "audio":
      return <Music className={PALETTE_ICON_CLS} />;
    case "image":
      return <ImageIcon className={PALETTE_ICON_CLS} />;
    default:
      return <FileText className={PALETTE_ICON_CLS} />;
  }
}

export function buildSelectionItems(ctx: PaletteBuilderContext): PaletteItem[] {
  const { p, inExplorer } = ctx;
  if (!inExplorer || !p.selectedItem) return [];

  const result: PaletteItem[] = [];
  const sel = p.selectedItem;
  const rawActions = getContextActionsFor("item", sel.category, sel.ext);
  const flattened = flattenContextActions(rawActions, p.locale);

  for (const entry of flattened) {
    if (BACKGROUND_ONLY_IDS.has(entry.action.id)) continue;
    const mod = getModuleById(entry.action.moduleId);
    result.push({
      id: `sel:${entry.action.moduleId}:${entry.action.id}`,
      section: "selection",
      filterKind: "command",
      label: entry.label,
      subLabel: entry.subLabel ?? sel.name,
      keywords: [
        ...entry.keywords,
        sel.name,
        sel.ext,
        mod?.name ?? "",
        mod?.jpName ?? "",
      ],
      badge: mod?.code,
      shortcut: entry.action.shortcut,
      accent: entry.action.accent,
      icon: <Sparkles className={PALETTE_ICON_CLS} />,
      run: () => dispatchModuleAction(entry.action, sel, p.moduleCtx),
    });
  }

  return result;
}

export function buildFolderItems(ctx: PaletteBuilderContext): PaletteItem[] {
  const { p, otherDict } = ctx;
  if (!p.activeWorkspace || p.folderTree.length === 0) return [];

  const result: PaletteItem[] = [];
  const flatFolders = flattenFolderTree(p.folderTree);
  for (const folder of flatFolders) {
    const isCurrent = folder.relPath === p.activeRelDir;
    result.push({
      id: `nav:folder:${folder.relPath}`,
      section: "navigation",
      filterKind: "place",
      label: folder.name,
      subLabel: folder.relPath,
      keywords: [
        p.t.paletteJumpFolder,
        otherDict.paletteJumpFolder,
        "folder",
        "dir",
        folder.relPath,
      ],
      badge: isCurrent ? "HERE" : "DIR",
      icon: <Folder className={PALETTE_ICON_CLS} />,
      run: () => {
        p.onOpenExplorer();
        p.onNavigateDir(folder.relPath);
      },
    });
  }

  return result;
}

export function buildFileItems(ctx: PaletteBuilderContext): PaletteItem[] {
  const { p } = ctx;
  if (!p.activeWorkspace || p.items.length === 0) return [];

  return p.items.map((item) => ({
    id: `file:${item.id}`,
    section: "files",
    filterKind: "file",
    label: item.name,
    subLabel:
      item.tags.length > 0
        ? item.tags.map((tag) => `#${tag}`).join(" ")
        : item.sizeLabel,
    keywords: [item.ext, item.category, ...item.tags, item.note],
    badge: item.ext,
    icon: categoryIcon(item.category),
    run: () => {
      p.onOpenExplorer();
      p.onOpenItem(item);
    },
  }));
}
