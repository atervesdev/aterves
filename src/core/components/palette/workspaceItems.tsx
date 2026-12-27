import {
  AlertCircle,
  ArrowUp,
  Bell,
  ClipboardList,
  Command,
  FolderOpen,
  FolderPlus,
  Home,
  Inbox,
  RefreshCw,
  Search,
  StickyNote,
  Trash2,
} from "lucide-react";
import {
  dispatchModuleAction,
  getContextActionsFor,
  getModuleById,
} from "../../registry";
import { spawnStickyNote } from "../../../modules/notes";
import { GLOBAL_SEARCH_MODAL_ID } from "../../../modules/global-search";
import { CLIPBOARD_HISTORY_MODAL_ID } from "../../../modules/smart-clipboard";
import { clearNotificationLog, openNotificationCenter } from "../../notifications";
import { flattenContextActions, type PaletteItem } from "../CommandPalette";
import { PALETTE_ICON_CLS, type PaletteBuilderContext } from "./types";

export function buildWorkspacePrimaryCommands(
  ctx: PaletteBuilderContext
): PaletteItem[] {
  const { p, otherDict, inWorkspace, inExplorer } = ctx;
  if (!inWorkspace) return [];

  const result: PaletteItem[] = [];
  const bgActions = flattenContextActions(
    getContextActionsFor("background"),
    p.locale
  );

  for (const entry of bgActions) {
    if (
      entry.action.id === "paste-item" &&
      (!p.moduleCtx.fileClipboard || p.moduleCtx.fileClipboard.items.length === 0)
    ) {
      continue;
    }
    const mod = getModuleById(entry.action.moduleId);
    result.push({
      id: `bg:${entry.action.moduleId}:${entry.action.id}`,
      section: "commands",
      filterKind: "command",
      label: entry.label,
      subLabel: entry.subLabel,
      keywords: [...entry.keywords, mod?.name ?? "", mod?.jpName ?? ""],
      badge: mod?.code,
      shortcut: entry.action.shortcut,
      icon: <Command className={PALETTE_ICON_CLS} />,
      run: () => {
        if (!inExplorer) p.onOpenExplorer();
        dispatchModuleAction(entry.action, null, p.moduleCtx);
      },
    });
  }

  if (p.activeRelDir !== "") {
    result.push({
      id: "cmd:nav-up",
      section: "commands",
      filterKind: "command",
      label: p.t.paletteParentFolder,
      keywords: [otherDict.paletteParentFolder, "parent", "up", ".."],
      shortcut: "backspace",
      icon: <ArrowUp className={PALETTE_ICON_CLS} />,
      run: () => {
        p.onOpenExplorer();
        p.onNavigateUp();
      },
    });
    result.push({
      id: "cmd:nav-root",
      section: "commands",
      filterKind: "command",
      label: p.t.paletteWorkspaceRoot,
      subLabel: p.activeWorkspace?.name,
      keywords: [otherDict.paletteWorkspaceRoot, "root", "home"],
      icon: <Home className={PALETTE_ICON_CLS} />,
      run: () => {
        p.onOpenExplorer();
        p.onNavigateDir("");
      },
    });
  }

  result.push(
    {
      id: "cmd:quick-note",
      section: "commands",
      filterKind: "command",
      label: p.t.notesQuickAdd,
      subLabel: p.t.notesQuickAddDesc,
      keywords: [
        otherDict.notesQuickAdd,
        "note",
        "quick",
        "memo",
        "markdown",
        "jot",
      ],
      shortcut: "alt+n",
      accent: true,
      icon: <StickyNote className={PALETTE_ICON_CLS} />,
      run: () => spawnStickyNote(),
    },
    {
      id: "cmd:notifications-open",
      section: "commands",
      filterKind: "command",
      label: `${p.t.notificationsTitle} & Activity Log`,
      subLabel: "View all operations, AI responses, media jobs & errors",
      keywords: [
        otherDict.notificationsTitle,
        "notification",
        "log",
        "activity",
        "history",
        "bell",
        "通知",
      ],
      shortcut: "alt+shift+n",
      icon: <Bell className={PALETTE_ICON_CLS} />,
      run: () => openNotificationCenter("all"),
    },
    {
      id: "cmd:notifications-errors",
      section: "commands",
      filterKind: "command",
      label: "View Error Log",
      subLabel: "Open Notifications filtered to failed operations & errors",
      keywords: [
        "error",
        "failed",
        "log",
        "crash",
        "debug",
        "diagnostics",
        "エラー",
      ],
      icon: <AlertCircle className={PALETTE_ICON_CLS} />,
      run: () => openNotificationCenter("error"),
    },
    {
      id: "cmd:notifications-clear",
      section: "commands",
      filterKind: "command",
      label: p.t.notificationsClearAll,
      subLabel: "Remove all entries from the Notification Center log",
      keywords: ["clear", "notifications", "log", "reset"],
      icon: <Trash2 className={PALETTE_ICON_CLS} />,
      run: () => clearNotificationLog(),
    },
    {
      id: "cmd:global-search",
      section: "commands",
      filterKind: "command",
      label: p.t.globalSearchTitle,
      subLabel: p.t.globalSearchDesc,
      keywords: [
        otherDict.globalSearchTitle,
        "search",
        "find",
        "grep",
        "横断検索",
        "検索",
      ],
      shortcut: "ctrl+shift+f",
      accent: true,
      icon: <Search className={PALETTE_ICON_CLS} />,
      run: () => p.moduleCtx.openModal(GLOBAL_SEARCH_MODAL_ID),
    }
  );

  return result;
}

export function buildWorkspaceSecondaryCommands(
  ctx: PaletteBuilderContext
): PaletteItem[] {
  const { p, otherDict, inWorkspace } = ctx;
  const result: PaletteItem[] = [];

  if (inWorkspace) {
    result.push(
      {
        id: "cmd:clipboard-history",
        section: "commands",
        filterKind: "command",
        label: "Clipboard History",
        subLabel: p.bilingual
          ? "履歴"
          : "Search recent copied snippets & images",
        keywords: ["clipboard", "history", "paste", "copy", "履歴"],
        shortcut: "ctrl+shift+v",
        icon: <ClipboardList className={PALETTE_ICON_CLS} />,
        run: () => p.moduleCtx.openModal(CLIPBOARD_HISTORY_MODAL_ID),
      },
      {
        id: "cmd:refresh",
        section: "commands",
        filterKind: "command",
        label: p.t.paletteRefreshWorkspace,
        keywords: [
          otherDict.paletteRefreshWorkspace,
          "refresh",
          "reload",
          "sync",
        ],
        icon: <RefreshCw className={PALETTE_ICON_CLS} />,
        run: () => p.onRefreshWorkspace(),
      }
    );

    if (p.onSweepOsIntake) {
      result.push({
        id: "cmd:sweep-os-intake",
        section: "commands",
        filterKind: "command",
        label: "Sweep OS Intake → Shared Library",
        subLabel:
          "Pull loose files from enabled system-drive folders into Aterves Library",
        keywords: [
          "intake",
          "sweep",
          "library",
          "downloads",
          "screenshots",
          "clean",
          "sort",
          "書庫",
        ],
        badge:
          p.osIntakePendingCount && p.osIntakePendingCount > 0
            ? String(p.osIntakePendingCount)
            : undefined,
        icon: <Inbox className={PALETTE_ICON_CLS} />,
        run: () => p.onSweepOsIntake?.(),
      });
    }

    if (p.ashtrayCount > 0) {
      result.push({
        id: "cmd:empty-ashtray",
        section: "commands",
        filterKind: "command",
        label: p.t.ashtrayClear,
        keywords: [
          otherDict.ashtrayClear,
          "ashtray",
          "empty",
          "burn",
          "trash",
          "clear",
        ],
        badge: String(p.ashtrayCount),
        accent: true,
        icon: <Trash2 className={PALETTE_ICON_CLS} />,
        run: () => p.onEmptyAshtray(),
      });
    }
  }

  result.push({
    id: "cmd:add-workspace",
    section: "commands",
    filterKind: "command",
    label: p.t.paletteAddWorkspace,
    keywords: [
      otherDict.paletteAddWorkspace,
      "add",
      "watch",
      "folder",
      "workspace",
    ],
    icon: <FolderPlus className={PALETTE_ICON_CLS} />,
    run: () => p.onAddWorkspace(),
  });

  return result;
}

export function buildWorkspaceSwitcherItems(
  ctx: PaletteBuilderContext
): PaletteItem[] {
  const { p, otherDict } = ctx;
  return p.workspaces.map((ws) => {
    const isCurrent = ws.id === p.activeWorkspace?.id;
    return {
      id: `nav:ws:${ws.id}`,
      section: "navigation",
      filterKind: "place",
      label: ws.name,
      subLabel: ws.path,
      keywords: [
        p.t.paletteSwitchWorkspace,
        otherDict.paletteSwitchWorkspace,
        "workspace",
        ws.jpLabel,
        ws.path,
      ],
      badge: isCurrent ? "ACTIVE" : "WS",
      icon: <FolderOpen className={PALETTE_ICON_CLS} />,
      run: () => {
        p.onSelectWorkspace(ws.id);
        p.onOpenExplorer();
      },
    };
  });
}
