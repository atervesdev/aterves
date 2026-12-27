import type { Dictionary, Locale } from "../../i18n";
import type {
  AccentMode,
  CursorMode,
  FontSizeMode,
  ThemeMode,
} from "../../theme";
import type {
  FolderNode,
  LibraryBucket,
  LibraryCounts,
  ModuleRuntimeContext,
  WorkspaceEntry,
  WorkspaceItem,
} from "../../types";
import type { SettingsPageId } from "../SettingsView";

export const PALETTE_ICON_CLS = "w-3.5 h-3.5 stroke-[1.35]";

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
  onOpenNotes: () => void;
  onOpenAi: () => void;
  onOpenLibraryBucket?: (bucket: LibraryBucket) => void;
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

export interface PaletteBuilderContext {
  p: BuildPaletteParams;
  otherDict: Dictionary;
  inWorkspace: boolean;
  inExplorer: boolean;
}
