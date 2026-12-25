import type { ReactNode } from "react";
import {
  AlertCircle,
  ArrowUp,
  Bell,
  Blocks,
  Bookmark,
  Calculator,
  CheckSquare,
  ClipboardList,
  Command,
  FileCode2,
  FileText,
  Film,
  Flame,
  Folder,
  FolderOpen,
  FolderPlus,
  GitBranch,
  GitCompare,
  Globe,
  HardDrive,
  Home,
  Image as ImageIcon,
  Inbox,
  Keyboard,
  Languages,
  Lock,
  Monitor,
  MousePointer2,
  Music,
  Palette,
  PanelRight,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldOff,
  Sparkles,
  StickyNote,
  SunMoon,
  Timer,
  Trash2,
  Type,
  Wallet,
  Wrench,
  Youtube,
} from "lucide-react";
import { dictionaries, type Dictionary, type Locale } from "../i18n";
import {
  dispatchModuleAction,
  getContextActionsFor,
  getEnabledModules,
  getModuleById,
  isModuleEnabled,
} from "../registry";
import { resolvePluginIcon } from "../pluginIcons";
import type { AccentMode, CursorMode, FontSizeMode, ThemeMode } from "../theme";
import type {
  FileCategory,
  FolderNode,
  LibraryBucket,
  LibraryCounts,
  ModuleRuntimeContext,
  WorkspaceEntry,
  WorkspaceItem,
} from "../types";
import { QUICK_NOTE_MODAL_ID } from "../../modules/notes";
import { openFloatingCalculator } from "../../modules/calculator";
import { openFloatingFocus } from "../../modules/focus";
import { GLOBAL_SEARCH_MODAL_ID } from "../../modules/global-search";
import { CLIPBOARD_HISTORY_MODAL_ID } from "../../modules/smart-clipboard";
import { clearNotificationLog, openNotificationCenter } from "../notifications";
import {
  flattenContextActions,
  flattenFolderTree,
  type PaletteItem,
} from "./CommandPalette";
import type { SettingsPageId } from "./SettingsView";

const ICON_CLS = "w-3.5 h-3.5 stroke-[1.35]";

function categoryIcon(category: FileCategory) {
  switch (category) {
    case "folder":
      return <Folder className={ICON_CLS} />;
    case "code":
      return <FileCode2 className={ICON_CLS} />;
    case "video":
      return <Film className={ICON_CLS} />;
    case "audio":
      return <Music className={ICON_CLS} />;
    case "image":
      return <ImageIcon className={ICON_CLS} />;
    default:
      return <FileText className={ICON_CLS} />;
  }
}

export interface BuildPaletteParams {
  screen: "onboarding" | "workspace" | "settings";
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  theme: ThemeMode;
  accent: AccentMode;
  fontSize: FontSizeMode;
  cursorMode: CursorMode;
  inspectorOpen: boolean;
  workspaces: WorkspaceEntry[];
  activeWorkspace: WorkspaceEntry | undefined;
  activeRelDir: string;
  folderTree: FolderNode[];
  items: WorkspaceItem[];
  selectedItem: WorkspaceItem | null;
  selectedCount: number;
  homeOpen: boolean;
  ashtrayOpen: boolean;
  ashtrayCount: number;
  youtubeOpen: boolean;
  youtubeCount: number;
  notesOpen: boolean;
  notesCount: number;
  aiOpen: boolean;
  aiCount: number;
  vaultOpen: boolean;
  vaultUnlocked: boolean;
  onOpenVault: () => void;
  onLockVault: () => void;
  thisPcOpen?: boolean;
  onOpenThisPc?: () => void;
  onSweepOsIntake?: () => void;
  osIntakePendingCount?: number;
  libraryCounts?: LibraryCounts;
  calculatorOpen: boolean;
  focusOpen: boolean;
  expensesOpen: boolean;
  editingItemId: string | null;
  moduleCtx: ModuleRuntimeContext;
  // Actions
  onSelectWorkspace: (id: string) => void;
  onAddWorkspace: () => void;
  onNavigateDir: (relDir: string) => void;
  onNavigateUp: () => void;
  onOpenHome: () => void;
  onOpenExplorer: () => void;
  onOpenAshtray: () => void;
  onOpenYoutube: () => void;
  onOpenNotes: () => void;
  onOpenAi: () => void;
  onOpenLibraryBucket?: (bucket: LibraryBucket) => void;
  onOpenCalculator: () => void;
  onOpenFocus: () => void;
  onOpenExpenses: () => void;
  onOpenTasks: () => void;
  onOpenBookmarks: () => void;
  onOpenSwatches: () => void;
  onOpenCompare: () => void;
  onOpenStorage: () => void;
  gitEnabled?: boolean;
  gitIsRepo?: boolean;
  onOpenGit: () => void;
  onCloneGitWorkspace?: () => void;
  onCheckGitRemote?: () => void;
  onPushGit?: () => void;
  onOpenGitIgnore?: () => void;
  onOpenDevTools: () => void;
  vpnConnected?: boolean;
  onOpenVpn: () => void;
  onDisconnectVpn?: () => void;
  onOpenSettings: (page?: SettingsPageId) => void;
  onEmptyAshtray: () => void;
  onRefreshWorkspace: () => void;
  onOpenItem: (item: WorkspaceItem) => void;
  onToggleInspector: () => void;
  onThemeChange: (mode: ThemeMode) => void;
  onAccentChange: (accent: AccentMode) => void;
  onFontSizeChange: (size: FontSizeMode) => void;
  onCursorModeChange: (mode: CursorMode) => void;
  onLocaleChange: (locale: Locale) => void;
  onBilingualChange: (next: boolean) => void;
}

const BACKGROUND_ONLY_IDS = new Set([
  "new-file",
  "new-folder",
  "paste-item",
]);

export function buildPaletteItems(p: BuildPaletteParams): PaletteItem[] {
  const result: PaletteItem[] = [];
  const otherDict = dictionaries[p.locale === "en" ? "ja" : "en"];
  const inWorkspace = p.screen === "workspace" && Boolean(p.activeWorkspace);
  const inExplorer =
    inWorkspace &&
    !p.homeOpen &&
    !p.ashtrayOpen &&
    !p.youtubeOpen &&
    !p.notesOpen &&
    !p.calculatorOpen &&
    !p.editingItemId;

  // 1. Selected Item Contextual Actions (auto-pulled from Module Registry)
  if (inExplorer && p.selectedItem) {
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
        keywords: [...entry.keywords, sel.name, sel.ext, mod?.name ?? "", mod?.jpName ?? ""],
        badge: mod?.code,
        shortcut: entry.action.shortcut,
        accent: entry.action.accent,
        icon: <Sparkles className={ICON_CLS} />,
        run: () => dispatchModuleAction(entry.action, sel, p.moduleCtx),
      });
    }
  }

  // 2. Workspace & Creation Commands (auto-pulled from background context actions + shell)
  if (inWorkspace) {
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
        icon: <Command className={ICON_CLS} />,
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
        icon: <ArrowUp className={ICON_CLS} />,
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
        icon: <Home className={ICON_CLS} />,
        run: () => {
          p.onOpenExplorer();
          p.onNavigateDir("");
        },
      });
    }

    result.push({
      id: "cmd:quick-note",
      section: "commands",
      filterKind: "command",
      label: p.t.notesQuickAdd,
      subLabel: p.t.notesQuickAddDesc,
      keywords: [otherDict.notesQuickAdd, "note", "quick", "memo", "markdown", "jot"],
      shortcut: "alt+n",
      accent: true,
      icon: <StickyNote className={ICON_CLS} />,
      run: () => p.moduleCtx.openModal(QUICK_NOTE_MODAL_ID),
    });

    result.push({
      id: "cmd:notifications-open",
      section: "commands",
      filterKind: "command",
      label: `${p.t.notificationsTitle} & Activity Log`,
      subLabel: "View all operations, AI responses, media jobs & errors",
      keywords: [otherDict.notificationsTitle, "notification", "log", "activity", "history", "bell", "通知"],
      shortcut: "alt+shift+n",
      icon: <Bell className={ICON_CLS} />,
      run: () => openNotificationCenter("all"),
    });

    result.push({
      id: "cmd:notifications-errors",
      section: "commands",
      filterKind: "command",
      label: "View Error Log",
      subLabel: "Open Notifications filtered to failed operations & errors",
      keywords: ["error", "failed", "log", "crash", "debug", "diagnostics", "エラー"],
      icon: <AlertCircle className={ICON_CLS} />,
      run: () => openNotificationCenter("error"),
    });

    result.push({
      id: "cmd:notifications-clear",
      section: "commands",
      filterKind: "command",
      label: p.t.notificationsClearAll,
      subLabel: "Remove all entries from the Notification Center log",
      keywords: ["clear", "notifications", "log", "reset"],
      icon: <Trash2 className={ICON_CLS} />,
      run: () => clearNotificationLog(),
    });

    if (isModuleEnabled("calculator")) {
      result.push({
        id: "cmd:quick-calculator",
        section: "commands",
        filterKind: "command",
        label: p.t.calcQuickTitle,
        subLabel: p.t.calcQuickDesc,
        keywords: [
          otherDict.calcQuickTitle,
          "calc",
          "calculator",
          "math",
          "float",
          "電卓",
          "計算",
        ],
        shortcut: "alt+c",
        icon: <Calculator className={ICON_CLS} />,
        run: () => openFloatingCalculator(),
      });
    }

    result.push({
      id: "cmd:global-search",
      section: "commands",
      filterKind: "command",
      label: p.t.globalSearchTitle,
      subLabel: p.t.globalSearchDesc,
      keywords: [otherDict.globalSearchTitle, "search", "find", "grep", "横断検索", "検索"],
      shortcut: "ctrl+shift+f",
      accent: true,
      icon: <Search className={ICON_CLS} />,
      run: () => p.moduleCtx.openModal(GLOBAL_SEARCH_MODAL_ID),
    });

    if (isModuleEnabled("focus")) {
      result.push({
        id: "cmd:quick-focus",
        section: "commands",
        filterKind: "command",
        label: p.t.focusQuickTitle,
        subLabel: p.t.focusQuickDesc,
        keywords: [otherDict.focusQuickTitle, "focus", "pomodoro", "timer", "stopwatch", "集中", "タイマー"],
        shortcut: "alt+p",
        icon: <Timer className={ICON_CLS} />,
        run: () => openFloatingFocus(),
      });

      result.push({
        id: "nav:focus",
        section: "navigation",
        filterKind: "place",
        label: p.t.focusTitle,
        subLabel: p.bilingual ? otherDict.focusTitle : undefined,
        keywords: [otherDict.focusTitle, "focus", "pomodoro", "session", "timer", "集中"],
        shortcut: "alt+shift+p",
        icon: <Timer className={ICON_CLS} />,
        run: () => p.onOpenFocus(),
      });
    }

    if (isModuleEnabled("expenses")) {
      result.push({
        id: "nav:expenses",
        section: "navigation",
        filterKind: "place",
        label: p.t.expensesTitle,
        subLabel: p.bilingual ? otherDict.expensesTitle : undefined,
        keywords: [otherDict.expensesTitle, "expense", "budget", "ledger", "money", "finance", "receipt", "出納帳", "家計簿"],
        shortcut: "alt+e",
        icon: <Wallet className={ICON_CLS} />,
        run: () => p.onOpenExpenses(),
      });
    }

    if (isModuleEnabled("tasks")) {
      result.push({
        id: "nav:tasks",
        section: "navigation",
        filterKind: "place",
        label: "Tasks / Kanban",
        subLabel: p.bilingual ? "課題" : undefined,
        keywords: ["tasks", "kanban", "todo", "board", "checklist", "課題"],
        icon: <CheckSquare className={ICON_CLS} />,
        run: () => p.onOpenTasks(),
      });
    }

    if (isModuleEnabled("bookmarks")) {
      result.push({
        id: "nav:bookmarks",
        section: "navigation",
        filterKind: "place",
        label: "Reference Bookmarks",
        subLabel: p.bilingual ? "栞" : undefined,
        keywords: ["bookmarks", "clippings", "links", "web", "references", "栞"],
        icon: <Bookmark className={ICON_CLS} />,
        run: () => p.onOpenBookmarks(),
      });
    }

    if (isModuleEnabled("swatches")) {
      result.push({
        id: "nav:swatches",
        section: "navigation",
        filterKind: "place",
        label: "Color Swatch Vault",
        subLabel: p.bilingual ? "色彩" : undefined,
        keywords: ["swatches", "color", "palette", "oklch", "wcag", "tailwind", "css", "色彩"],
        icon: <Palette className={ICON_CLS} />,
        run: () => p.onOpenSwatches(),
      });
    }

    if (isModuleEnabled("compare")) {
      result.push({
        id: "nav:compare",
        section: "navigation",
        filterKind: "place",
        label: "Compare / Diff",
        subLabel: p.bilingual ? "差分比較" : undefined,
        keywords: ["compare", "diff", "before", "after", "slider", "patch", "差分"],
        icon: <GitCompare className={ICON_CLS} />,
        run: () => p.onOpenCompare(),
      });
    }

    if (isModuleEnabled("storage")) {
      result.push({
        id: "nav:storage",
        section: "navigation",
        filterKind: "place",
        label: "Storage & Duplicates",
        subLabel: p.bilingual ? "容量解析" : undefined,
        keywords: ["storage", "disk", "size", "duplicates", "sha256", "cleanup", "容量"],
        icon: <HardDrive className={ICON_CLS} />,
        run: () => p.onOpenStorage(),
      });
    }

    if (p.gitEnabled) {
      result.push({
        id: "git:clone",
        section: "commands",
        filterKind: "command",
        label: "Git: Clone Repository from URL…",
        keywords: ["git", "clone", "repo", "url", "workspace"],
        icon: <GitBranch className={ICON_CLS} />,
        run: () => p.onCloneGitWorkspace?.(),
      });

      result.push({
        id: "git:config",
        section: "commands",
        filterKind: "command",
        label: "Git: Global Config",
        keywords: ["git", "config", "user.name", "user.email", "branch", "settings"],
        icon: <GitBranch className={ICON_CLS} />,
        run: () => p.onOpenSettings("tools"),
      });

      if (p.gitIsRepo) {
        result.push({
          id: "nav:git",
          section: "navigation",
          filterKind: "place",
          label: "Git: Commit History",
          subLabel: p.bilingual ? "版管理" : undefined,
          keywords: ["git", "branch", "diff", "stash", "commit", "history", "log", "版管理"],
          icon: <GitBranch className={ICON_CLS} />,
          run: () => p.onOpenGit(),
        });

        result.push({
          id: "git:check-remote",
          section: "commands",
          filterKind: "command",
          label: "Git: Check Remote (fetch)",
          keywords: ["git", "fetch", "remote", "ahead", "behind", "sync", "check"],
          icon: <RefreshCw className={ICON_CLS} />,
          run: () => p.onCheckGitRemote?.(),
        });

        result.push({
          id: "git:push",
          section: "commands",
          filterKind: "command",
          label: "Git: Push",
          keywords: ["git", "push", "remote", "upload"],
          icon: <GitBranch className={ICON_CLS} />,
          run: () => p.onPushGit?.(),
        });

        result.push({
          id: "git:gitignore",
          section: "commands",
          filterKind: "command",
          label: "Git: .gitignore Templates…",
          keywords: ["git", "gitignore", "ignore", "template", "omit"],
          icon: <GitBranch className={ICON_CLS} />,
          run: () => p.onOpenGitIgnore?.(),
        });
      }
    }

    if (isModuleEnabled("devtools")) {
      result.push({
        id: "nav:devtools",
        section: "navigation",
        filterKind: "place",
        label: "Dev Utility Belt",
        subLabel: p.bilingual ? "工具" : undefined,
        keywords: ["devtools", "json", "yaml", "regex", "base64", "jwt", "uuid", "hash", "timestamp", "工具"],
        shortcut: "alt+u",
        icon: <Wrench className={ICON_CLS} />,
        run: () => p.onOpenDevTools(),
      });
    }

    if (isModuleEnabled("vpn")) {
      result.push({
        id: "nav:vpn",
        section: "navigation",
        filterKind: "place",
        label: p.vpnConnected ? "VPN (Connected)" : "VPN",
        subLabel: p.bilingual ? "通信" : "WireGuard tunnels & exit IP",
        keywords: ["vpn", "wireguard", "tunnel", "oracle", "oci", "proxy", "ip", "通信"],
        shortcut: "alt+v",
        icon: <Shield className={ICON_CLS} />,
        run: () => p.onOpenVpn(),
      });

      if (p.vpnConnected && p.onDisconnectVpn) {
        const disconnectVpn = p.onDisconnectVpn;
        result.push({
          id: "cmd:vpn-disconnect",
          section: "commands",
          filterKind: "command",
          label: "Disconnect VPN",
          subLabel: "Stop active WireGuard tunnel",
          keywords: ["vpn", "disconnect", "stop", "wireguard", "通信"],
          icon: <ShieldOff className={ICON_CLS} />,
          run: () => disconnectVpn(),
        });
      }
    }

    result.push({
      id: "cmd:clipboard-history",
      section: "commands",
      filterKind: "command",
      label: "Clipboard History",
      subLabel: p.bilingual ? "履歴" : "Search recent copied snippets & images",
      keywords: ["clipboard", "history", "paste", "copy", "履歴"],
      shortcut: "ctrl+shift+v",
      icon: <ClipboardList className={ICON_CLS} />,
      run: () => p.moduleCtx.openModal(CLIPBOARD_HISTORY_MODAL_ID),
    });

    result.push({
      id: "cmd:refresh",
      section: "commands",
      filterKind: "command",
      label: p.t.paletteRefreshWorkspace,
      keywords: [otherDict.paletteRefreshWorkspace, "refresh", "reload", "sync"],
      icon: <RefreshCw className={ICON_CLS} />,
      run: () => p.onRefreshWorkspace(),
    });

    if (p.onSweepOsIntake) {
      result.push({
        id: "cmd:sweep-os-intake",
        section: "commands",
        filterKind: "command",
        label: "Sweep OS Intake → Shared Library",
        subLabel: "Pull loose files from enabled system-drive folders into Aterves Library",
        keywords: ["intake", "sweep", "library", "downloads", "screenshots", "clean", "sort", "書庫"],
        badge:
          p.osIntakePendingCount && p.osIntakePendingCount > 0
            ? String(p.osIntakePendingCount)
            : undefined,
        icon: <Inbox className={ICON_CLS} />,
        run: () => p.onSweepOsIntake?.(),
      });
    }

    if (p.ashtrayCount > 0) {
      result.push({
        id: "cmd:empty-ashtray",
        section: "commands",
        filterKind: "command",
        label: p.t.ashtrayClear,
        keywords: [otherDict.ashtrayClear, "ashtray", "empty", "burn", "trash", "clear"],
        badge: String(p.ashtrayCount),
        accent: true,
        icon: <Trash2 className={ICON_CLS} />,
        run: () => p.onEmptyAshtray(),
      });
    }
  }

  result.push({
    id: "cmd:add-workspace",
    section: "commands",
    filterKind: "command",
    label: p.t.paletteAddWorkspace,
    keywords: [otherDict.paletteAddWorkspace, "add", "watch", "folder", "workspace"],
    icon: <FolderPlus className={ICON_CLS} />,
    run: () => p.onAddWorkspace(),
  });

  // 3. Navigation: Views, Settings Pages, Workspaces, Folders
  if (p.onOpenThisPc && (!p.thisPcOpen || p.screen === "settings")) {
    result.push({
      id: "nav:this-pc",
      section: "navigation",
      filterKind: "place",
      label: p.t.thisPcTitle || "This PC",
      subLabel: p.bilingual ? otherDict.thisPcTitle : "Browse local drives, Documents & pinned folders",
      keywords: [
        otherDict.thisPcTitle,
        "this pc",
        "computer",
        "drives",
        "c:",
        "d:",
        "explorer",
        "usb",
        "documents",
        "disk",
        "PC",
        "ドライブ",
      ],
      icon: <Monitor className={ICON_CLS} />,
      run: () => p.onOpenThisPc?.(),
    });
  }

  if (p.activeWorkspace && (!p.homeOpen || p.screen === "settings")) {
    result.push({
      id: "nav:home",
      section: "navigation",
      filterKind: "place",
      label: p.t.paletteOpenHome,
      subLabel: p.bilingual ? otherDict.homeTitle : undefined,
      keywords: [
        otherDict.paletteOpenHome,
        otherDict.homeTitle,
        "home",
        "overview",
        "dashboard",
        "weather",
        "currency",
        "clock",
        "ホーム",
        "概観",
      ],
      icon: <Home className={ICON_CLS} />,
      run: () => p.onOpenHome(),
    });
  }

  if (
    p.screen === "settings" ||
    p.homeOpen ||
    p.ashtrayOpen ||
    p.youtubeOpen ||
    p.notesOpen ||
    p.aiOpen ||
    p.calculatorOpen ||
    p.focusOpen ||
    p.expensesOpen ||
    p.editingItemId
  ) {
    result.push({
      id: "nav:explorer",
      section: "navigation",
      filterKind: "command",
      label:
        p.screen === "settings" ? p.t.paletteBackToWorkspace : p.t.paletteOpenExplorer,
      keywords: [
        otherDict.paletteBackToWorkspace,
        otherDict.paletteOpenExplorer,
        "explorer",
        "workspace",
        "files",
        "back",
      ],
      icon: <FolderOpen className={ICON_CLS} />,
      run: () => p.onOpenExplorer(),
    });
  }

  if (p.activeWorkspace) {
    result.push({
      id: "nav:ai",
      section: "navigation",
      filterKind: "place",
      label: p.t.aiTitle,
      subLabel: p.bilingual ? otherDict.aiTitle : undefined,
      keywords: [otherDict.aiTitle, "ai", "chat", "ollama", "llm", "openai", "gpt", "qwen"],
      badge: p.aiCount > 0 ? String(p.aiCount) : undefined,
      shortcut: "Ctrl+Shift+A",
      icon: <Sparkles className={ICON_CLS} />,
      run: () => p.onOpenAi(),
    });

    result.push({
      id: "nav:notes",
      section: "navigation",
      filterKind: "place",
      label: p.t.notesTitle,
      subLabel: p.bilingual ? otherDict.notesTitle : undefined,
      keywords: [otherDict.notesTitle, "notes", "memo", "markdown", "quick note"],
      badge: p.notesCount > 0 ? String(p.notesCount) : undefined,
      icon: <StickyNote className={ICON_CLS} />,
      run: () => p.onOpenNotes(),
    });

    if (isModuleEnabled("vault")) {
      result.push({
        id: "nav:vault",
        section: "navigation",
        filterKind: "place",
        label: p.t.vaultTitle,
        subLabel: p.bilingual ? otherDict.vaultTitle : undefined,
        keywords: [otherDict.vaultTitle, "vault", "password", "secret", "e2ee", "totp", "env", "keys", "files", "bitwarden"],
        badge: p.vaultUnlocked ? "UNLOCKED" : "LOCKED",
        icon: <Lock className={ICON_CLS} />,
        run: () => p.onOpenVault(),
      });

      if (p.vaultUnlocked) {
        result.push({
          id: "vault:lock",
          section: "commands",
          filterKind: "command",
          label: "Lock Vault",
          subLabel: p.bilingual ? "金庫を施錠" : undefined,
          keywords: ["vault", "lock", "security", "password", "施錠"],
          shortcut: "Ctrl+Shift+L",
          icon: <Lock className={ICON_CLS} />,
          run: () => p.onLockVault(),
        });
      }
    }

    if (p.onOpenLibraryBucket) {
      const openLib = p.onOpenLibraryBucket;
      const libEntries: {
        bucket: LibraryBucket;
        label: string;
        sub: string;
        count: number;
        keywords: string[];
        icon: ReactNode;
      }[] = [
        {
          bucket: "documents",
          label: p.t.libraryDocuments,
          sub: otherDict.libraryDocuments,
          count: p.libraryCounts?.documents ?? 0,
          keywords: ["library", "documents", "pdf", "docs", "markdown", "文書", "書庫"],
          icon: <FileText className={ICON_CLS} />,
        },
        {
          bucket: "pictures",
          label: p.t.libraryPictures,
          sub: otherDict.libraryPictures,
          count: p.libraryCounts?.pictures ?? 0,
          keywords: ["library", "pictures", "images", "photos", "画像", "書庫"],
          icon: <ImageIcon className={ICON_CLS} />,
        },
        {
          bucket: "audio",
          label: p.t.libraryAudio,
          sub: otherDict.libraryAudio,
          count: p.libraryCounts?.audio ?? 0,
          keywords: ["library", "audio", "music", "sound", "音声", "書庫"],
          icon: <Music className={ICON_CLS} />,
        },
        {
          bucket: "videos",
          label: p.t.libraryVideos,
          sub: otherDict.libraryVideos,
          count: p.libraryCounts?.videos ?? 0,
          keywords: ["library", "videos", "movies", "clips", "映像", "書庫"],
          icon: <Film className={ICON_CLS} />,
        },
      ];
      for (const entry of libEntries) {
        result.push({
          id: `nav:library-${entry.bucket}`,
          section: "navigation",
          filterKind: "place",
          label: `${p.t.sidebarLibrary}: ${entry.label}`,
          subLabel: p.bilingual ? entry.sub : undefined,
          keywords: [entry.sub, ...entry.keywords],
          badge: entry.count > 0 ? String(entry.count) : undefined,
          icon: entry.icon,
          run: () => openLib(entry.bucket),
        });
      }
    }

    result.push({
      id: "nav:ashtray",
      section: "navigation",
      filterKind: "place",
      label: p.t.ashtrayTitle,
      subLabel: p.bilingual ? otherDict.ashtrayTitle : undefined,
      keywords: [otherDict.ashtrayTitle, "ashtray", "trash", "deleted", "ash"],
      badge: p.ashtrayCount > 0 ? String(p.ashtrayCount) : undefined,
      icon: <Flame className={ICON_CLS} />,
      run: () => p.onOpenAshtray(),
    });

    result.push({
      id: "nav:youtube",
      section: "navigation",
      filterKind: "place",
      label: p.t.youtubeTitle,
      subLabel: p.bilingual ? otherDict.youtubeTitle : undefined,
      keywords: [otherDict.youtubeTitle, "youtube", "video", "embed", "yt"],
      badge: p.youtubeCount > 0 ? String(p.youtubeCount) : undefined,
      icon: <Youtube className={ICON_CLS} />,
      run: () => p.onOpenYoutube(),
    });

    result.push({
      id: "nav:calculator",
      section: "navigation",
      filterKind: "place",
      label: p.t.calcTitle,
      subLabel: p.bilingual ? otherDict.calcTitle : undefined,
      keywords: [
        otherDict.calcTitle,
        "calculator",
        "calc",
        "math",
        "scratchpad",
        "scientific",
        "graph",
        "converter",
        "hex",
        "電卓",
        "計算",
      ],
      shortcut: "Alt+Shift+C",
      icon: <Calculator className={ICON_CLS} />,
      run: () => p.onOpenCalculator(),
    });
  }

  const settingsPages: {
    id: SettingsPageId;
    en: string;
    ja: string;
    icon: typeof Settings;
  }[] = [
    { id: "appearance", en: "Appearance", ja: "外観・言語", icon: Palette },
    { id: "workspaces", en: "Workspaces", ja: "ワークスペース", icon: FolderOpen },
    { id: "tools", en: "Tools & Binaries", ja: "外部ツール", icon: Wrench },
    { id: "ai", en: "AI & Models", ja: "AI・モデル", icon: Sparkles },
    { id: "modules", en: "Plugins", ja: "プラグイン", icon: Blocks },
    { id: "shortcuts", en: "Shortcuts & About", ja: "操作・情報", icon: Keyboard },
  ];

  for (const page of settingsPages) {
    const PageIcon = page.icon;
    const label =
      p.locale === "en"
        ? `${p.t.settingsTitle}: ${page.en}`
        : `${p.t.settingsTitle}: ${page.ja}`;
    result.push({
      id: `nav:settings:${page.id}`,
      section: "navigation",
      filterKind: "command",
      label,
      subLabel: p.bilingual ? (p.locale === "en" ? page.ja : page.en) : undefined,
      keywords: [
        "settings",
        "preferences",
        "環境設定",
        page.en,
        page.ja,
        page.id,
      ],
      icon: <PageIcon className={ICON_CLS} />,
      run: () => p.onOpenSettings(page.id),
    });
  }

  // Workspaces
  for (const ws of p.workspaces) {
    const isCurrent = ws.id === p.activeWorkspace?.id;
    result.push({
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
      icon: <FolderOpen className={ICON_CLS} />,
      run: () => {
        p.onSelectWorkspace(ws.id);
        p.onOpenExplorer();
      },
    });
  }

  // Folders in active workspace
  if (p.activeWorkspace && p.folderTree.length > 0) {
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
        icon: <Folder className={ICON_CLS} />,
        run: () => {
          p.onOpenExplorer();
          p.onNavigateDir(folder.relPath);
        },
      });
    }
  }

  // 4. Files in Current Folder
  if (p.activeWorkspace && p.items.length > 0) {
    for (const item of p.items) {
      result.push({
        id: `file:${item.id}`,
        section: "files",
        filterKind: "file",
        label: item.name,
        subLabel: item.tags.length > 0 ? item.tags.map((t) => `#${t}`).join(" ") : item.sizeLabel,
        keywords: [item.ext, item.category, ...item.tags, item.note],
        badge: item.ext,
        icon: categoryIcon(item.category),
        run: () => {
          p.onOpenExplorer();
          p.onOpenItem(item);
        },
      });
    }
  }

  // 5. Appearance & UI Toggles
  result.push({
    id: "ui:toggle-inspector",
    section: "appearance",
    filterKind: "command",
    label: p.t.paletteToggleInspector,
    keywords: [
      otherDict.paletteToggleInspector,
      "inspector",
      "dossier",
      "sidebar",
      "panel",
    ],
    badge: p.inspectorOpen ? "ON" : "OFF",
    icon: <PanelRight className={ICON_CLS} />,
    run: () => p.onToggleInspector(),
  });

  const themes: { id: ThemeMode; label: string; other: string }[] = [
    { id: "vesper-basalt", label: p.t.themeVesperBasalt, other: otherDict.themeVesperBasalt },
    { id: "vesper-pearl", label: p.t.themeVesperPearl, other: otherDict.themeVesperPearl },
    { id: "obsidian-smoke", label: p.t.themeObsidianSmoke, other: otherDict.themeObsidianSmoke },
    { id: "alabaster-paper", label: p.t.themeAlabasterPaper, other: otherDict.themeAlabasterPaper },
    { id: "system", label: p.t.themeSystem, other: otherDict.themeSystem },
  ];
  for (const th of themes) {
    result.push({
      id: `ui:theme:${th.id}`,
      section: "appearance",
      filterKind: "command",
      label: `${p.t.settingsTheme}: ${th.label}`,
      keywords: ["theme", "テーマ", th.id, th.label, th.other],
      badge: p.theme === th.id ? "ACTIVE" : undefined,
      icon: <SunMoon className={ICON_CLS} />,
      run: () => p.onThemeChange(th.id),
    });
  }

  const accents: { id: AccentMode; label: string; other: string }[] = [
    { id: "celadon", label: p.t.accentCeladon, other: otherDict.accentCeladon },
    { id: "ember", label: p.t.accentEmber, other: otherDict.accentEmber },
    { id: "amber", label: p.t.accentAmber, other: otherDict.accentAmber },
    { id: "mono", label: p.t.accentMono, other: otherDict.accentMono },
  ];
  for (const ac of accents) {
    result.push({
      id: `ui:accent:${ac.id}`,
      section: "appearance",
      filterKind: "command",
      label: `${p.t.settingsAccent}: ${ac.label}`,
      keywords: ["accent", "color", "アクセント", ac.id, ac.label, ac.other],
      badge: p.accent === ac.id ? "ACTIVE" : undefined,
      icon: <Palette className={ICON_CLS} />,
      run: () => p.onAccentChange(ac.id),
    });
  }

  const fontSizes: { id: FontSizeMode; label: string; other: string }[] = [
    { id: "small", label: p.t.fontSizeSmall, other: otherDict.fontSizeSmall },
    { id: "normal", label: p.t.fontSizeNormal, other: otherDict.fontSizeNormal },
    { id: "large", label: p.t.fontSizeLarge, other: otherDict.fontSizeLarge },
  ];
  for (const fs of fontSizes) {
    result.push({
      id: `ui:fontsize:${fs.id}`,
      section: "appearance",
      filterKind: "command",
      label: `${p.t.settingsFontSize}: ${fs.label}`,
      keywords: ["font", "size", "text", "文字サイズ", fs.id, fs.label, fs.other],
      badge: p.fontSize === fs.id ? "ACTIVE" : undefined,
      icon: <Type className={ICON_CLS} />,
      run: () => p.onFontSizeChange(fs.id),
    });
  }

  const cursorModes: { id: CursorMode; label: string; other: string }[] = [
    { id: "aterves", label: p.t.cursorAterves, other: otherDict.cursorAterves },
    {
      id: "aterves-large",
      label: p.t.cursorAtervesLarge,
      other: otherDict.cursorAtervesLarge,
    },
    { id: "system", label: p.t.cursorSystem, other: otherDict.cursorSystem },
  ];
  for (const cm of cursorModes) {
    result.push({
      id: `ui:cursor:${cm.id}`,
      section: "appearance",
      filterKind: "command",
      label: `${p.t.settingsCursor}: ${cm.label}`,
      keywords: [
        "cursor",
        "pointer",
        "mouse",
        "windows",
        "カーソル",
        "マウス",
        cm.id,
        cm.label,
        cm.other,
      ],
      badge: p.cursorMode === cm.id ? "ACTIVE" : undefined,
      icon: <MousePointer2 className={ICON_CLS} />,
      run: () => p.onCursorModeChange(cm.id),
    });
  }

  result.push(
    {
      id: "ui:locale:en",
      section: "appearance",
      filterKind: "command",
      label: `${p.t.settingsLanguage}: English`,
      keywords: ["language", "english", "en", "言語", "英語"],
      badge: p.locale === "en" ? "ACTIVE" : undefined,
      icon: <Globe className={ICON_CLS} />,
      run: () => p.onLocaleChange("en"),
    },
    {
      id: "ui:locale:ja",
      section: "appearance",
      filterKind: "command",
      label: `${p.t.settingsLanguage}: 日本語`,
      keywords: ["language", "japanese", "ja", "jp", "言語", "日本語"],
      badge: p.locale === "ja" ? "ACTIVE" : undefined,
      icon: <Globe className={ICON_CLS} />,
      run: () => p.onLocaleChange("ja"),
    },
    {
      id: "ui:toggle-bilingual",
      section: "appearance",
      filterKind: "command",
      label: p.t.settingsBilingual,
      keywords: [otherDict.settingsBilingual, "bilingual", "en/jp", "併記"],
      badge: p.bilingual ? "ON" : "OFF",
      icon: <Languages className={ICON_CLS} />,
      run: () => p.onBilingualChange(!p.bilingual),
    }
  );

  for (const mod of getEnabledModules()) {
    if (!mod.tab || !mod.renderPane) continue;
    const itemId = `nav:plugin:${mod.id}`;
    if (result.some((r) => r.id === itemId || r.id === `nav:${mod.id}`)) continue;
    const PluginIcon = resolvePluginIcon(mod.tab.icon);
    const titleKey = mod.tab.titleKey;
    const localized = titleKey ? p.t[titleKey] : undefined;
    const label = (typeof localized === "string" ? localized : undefined) || mod.tab.title || mod.name;
    result.push({
      id: itemId,
      section: "navigation",
      filterKind: "command",
      label: `Open ${label}`,
      subLabel: mod.docs?.summary,
      keywords: [mod.name, mod.jpName, mod.code, mod.id, "plugin"],
      badge: mod.code,
      icon: <PluginIcon className={ICON_CLS} />,
      run: () => p.moduleCtx.openPluginTab(mod.id),
    });
  }

  return result;
}
