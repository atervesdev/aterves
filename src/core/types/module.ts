import type { Dispatch, ReactNode, SetStateAction } from "react";
import type { Dictionary, Locale } from "../i18n";
import type { NotifyInput } from "../notifications";
import type {
  BackgroundJob,
  DragSourceKind,
  FileCategory,
  FileClipboardState,
  LibraryBucket,
  NoteItem,
  WorkspaceEntry,
  WorkspaceItem,
  WorkspaceTab,
} from "./workspace";

export interface QuickAction {
  id: string;
  moduleId: string;
  labelKey?: keyof Dictionary;
  label?: string;
  descriptionKey?: keyof Dictionary;
  description?: string;
  shortcut?: string;
  icon?:
    | "note"
    | "file"
    | "folder"
    | "paste"
    | "youtube"
    | "moodboard"
    | "sparkles"
    | "calculator"
    | "search"
    | "timer"
    | "wallet"
    | "tasks"
    | "compare"
    | "storage"
    | "git"
    | "swatches"
    | "bookmarks"
    | "devtools"
    | "vpn"
    | "clipboard";
  accent?: boolean;
  order?: number;
}

export interface ContextAction {
  id: string;
  moduleId: string;
  labelKey?: keyof Dictionary;
  label?: string;
  shortcut?: string;
  accent?: boolean;
  target?: "item" | "background" | "both";
  categories?: FileCategory[];
  extensions?: string[];
  excludeExtensions?: string[];
  minSelection?: number;
  maxSelection?: number;
  matchFileName?: (fileName: string) => boolean;
  secondary?: boolean;
  group: "core" | "create" | "transfer" | "media" | "metadata" | "danger";
  when?: (ctx: ModuleRuntimeContext) => boolean;
  children?: ContextAction[];
}

export interface ActiveModal {
  id: string;
  payload?: unknown;
}

export interface ModuleEditorProps {
  item: WorkspaceItem;
  t: Dictionary;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  onClose: () => void;
  ctx: ModuleRuntimeContext;
  siblings?: WorkspaceItem[];
  isActive?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}

export interface ModuleRuntimeContext {
  screen: "onboarding" | "workspace" | "settings";
  workspaces: WorkspaceEntry[];
  activeWorkspace: WorkspaceEntry | undefined;
  activeWorkspaceId: string;
  activeRelDir: string;
  currentFullPath: string;
  items: WorkspaceItem[];
  notes: NoteItem[];
  selectedId: string | null;
  selectedIds: string[];
  selectionAnchorId: string | null;
  fileClipboard: FileClipboardState | null;
  editingItemId: string | null;
  activePluginId?: string | null;
  isPluginOpen?: (pluginId: string) => boolean;
  explorerOpen: boolean;
  homeOpen: boolean;
  ashtrayOpen: boolean;
  moodboardOpen: boolean;
  notesOpen: boolean;
  aiOpen: boolean;
  downloadsOpen: boolean;
  thisPcOpen?: boolean;
  vaultOpen: boolean;
  libraryBucketOpen?: LibraryBucket | null;
  vpnOpen: boolean;
  activeModal: ActiveModal | null;
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;

  selectWorkspace: (id: string) => void;
  refreshWorkspace: () => Promise<void>;
  setSelectedId: (id: string | null) => void;
  setSelectedIds: (ids: string[], anchorId?: string | null) => void;
  setItems: Dispatch<SetStateAction<WorkspaceItem[]>>;
  openInEditor: (item: WorkspaceItem, siblings?: WorkspaceItem[], replaceActive?: boolean) => void;
  closeEditor: () => void;
  openItem: (item: WorkspaceItem) => void;
  openWorkspaceRelPath: (relPath: string) => void;
  navigateToDir: (relDir: string) => void;
  navigateUp: () => void;
  openHome: () => void;
  openMoodboard: () => void;
  openNotes: (noteId?: string | null) => void;
  addQuickNote: (title: string, content: string, color?: string) => Promise<NoteItem | null>;
  saveNoteItem: (
    id: string,
    title: string,
    content: string,
    pinned: boolean,
    color?: string
  ) => Promise<void>;
  openAi: (chatId?: string | null) => void;
  openVault: () => void;
  lockVault?: () => void;
  openThisPc?: () => void;
  moveItemsToVault: (items: WorkspaceItem[], copyMode?: boolean) => Promise<void>;
  notifyVaultChanged: () => void;
  openLibraryBucket?: (bucket: LibraryBucket) => void;
  openVpn: () => void;
  disconnectVpn?: () => void;
  openPluginTab: (pluginId: string, state?: unknown) => void;
  openFilePath?: (filePath: string, workspaceId?: string) => void;
  openSettings?: (tab?: string, subTab?: string) => void;
  bumpLibrary?: () => void;
  rootDir?: string | null;
  refreshWorkspaces?: () => Promise<void>;
  events: {
    emit: (event: string, payload?: unknown) => void;
    on: (event: string, handler: (payload?: unknown) => void) => () => void;
  };
  city?: string;
  currency?: string;
  dateFormat?: "system" | "mdy" | "dmy" | "ymd";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  shell?: Record<string, any>;
  openInspector: () => void;
  openModal: (id: string, payload?: unknown) => void;
  closeModal: () => void;
  reportJob: (job: BackgroundJob | null) => void;
  notify: (input: NotifyInput) => void;
  addTag: (itemId: string, tag: string) => void;
  aiAutoTagItems: (items: WorkspaceItem[]) => Promise<void>;
  flickToAsh: (item: WorkspaceItem) => Promise<void>;
  flickManyToAsh: (items: WorkspaceItem[]) => Promise<void>;
  copyItemsToClipboard: (
    items: WorkspaceItem[],
    mode: "copy" | "cut",
    sourceMeta?: { sourceKind: DragSourceKind; sourceBucket?: LibraryBucket }
  ) => void;
  clearFileClipboard: () => void;
  pasteFileClipboard: () => Promise<boolean>;
}

export type ModuleCategory = "workspace" | "editors" | "studio";

export interface ModuleDocs {
  summary: string;
  capabilities: string[];
  shortcuts?: string[];
  aiContext: string;
}

export type PluginIconName =
  | "bookmark"
  | "boxes"
  | "calculator"
  | "check-square"
  | "download"
  | "file-text"
  | "film"
  | "flame"
  | "folder"
  | "git-branch"
  | "git-compare"
  | "hard-drive"
  | "home"
  | "image"
  | "layers"
  | "layout-dashboard"
  | "lock"
  | "monitor"
  | "music"
  | "package"
  | "palette"
  | "play-square"
  | "rss"
  | "shield"
  | "sparkles"
  | "sticky-note"
  | "timer"
  | "wallet"
  | "wrench";

export interface ModuleTabConfig {
  title: string;
  jpTitle?: string;
  titleKey?: keyof Dictionary;
  icon: PluginIconName;
  singleton?: boolean;
}

export interface ModuleSidebarConfig {
  section: "pillars" | "workspace" | "tools" | "system";
  label: string;
  jpLabel?: string;
  labelKey?: keyof Dictionary;
  icon: PluginIconName;
  order?: number;
}

export interface ModuleTitleBarAction {
  id: string;
  order?: number;
  render: (ctx: ModuleRuntimeContext) => ReactNode;
}

export interface ModuleStatusBarItem {
  id: string;
  align: "left" | "right";
  order?: number;
  render: (ctx: ModuleRuntimeContext) => ReactNode;
}

export interface ModuleStatusBarDrawer {
  id: string;
  title: string;
  order?: number;
  isVisible?: (ctx: ModuleRuntimeContext) => boolean;
  renderPill: (
    ctx: ModuleRuntimeContext,
    state: { open: boolean; toggle: () => void }
  ) => ReactNode;
  badge?: (ctx: ModuleRuntimeContext) => string | number | null;
  render: (ctx: ModuleRuntimeContext, onClose: () => void) => ReactNode;
}

export interface ModuleInspectorAction {
  id: string;
  label: string;
  labelKey?: keyof Dictionary;
  badge?: string;
  icon?: PluginIconName;
  categories?: FileCategory[];
  extensions?: string[];
  accent?: boolean;
  order?: number;
  isVisible?: (item: WorkspaceItem, ctx: ModuleRuntimeContext) => boolean;
  onClick: (item: WorkspaceItem, ctx: ModuleRuntimeContext) => void | Promise<void>;
}

export interface PluginSettingsSection {
  id: string;
  page: "tools";
  tabLabel: string;
  tabJpLabel?: string;
  keywords?: string[];
  order?: number;
  render: (ctx: { bilingual: boolean }) => ReactNode;
}

export interface PluginPaletteCommand {
  id: string;
  label: string;
  subLabel?: string;
  keywords?: string[];
  badge?: string;
  shortcut?: string;
  icon?: PluginIconName;
  section?: "commands" | "navigation";
  run: () => void | Promise<void>;
}

export interface PluginShortcutDoc {
  keys: string;
  action: string;
  category?: "navigation" | "search" | "files" | "studio";
}

export interface PluginAiToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  execute: (
    args: Record<string, unknown>,
    ctx: { activeWorkspaceId: string }
  ) => Promise<{ ok: boolean; summary: string; data?: unknown }>;
}

export interface PluginHomeWidget {
  id: string;
  title: string;
  order?: number;
  render: (props: {
    activeWorkspaceId: string;
    activeWorkspaceName: string;
    openPluginTab: (pluginId: string, state?: unknown) => void;
  }) => ReactNode;
}

export interface PluginSearchHit {
  id: string;
  pluginId: string;
  kindLabel: string;
  title: string;
  subtitle: string;
  snippet?: string;
  score: number;
  tags?: string[];
  onOpen?: () => void;
}

export interface ModulePaneProps {
  ctx: ModuleRuntimeContext;
  tab: WorkspaceTab;
  isActive: boolean;
  onClose: () => void;
}

export interface AtervesModule {
  id: string;
  code: string;
  apiVersion?: number;
  core?: boolean;
  isExternal?: boolean;
  version?: string;
  author?: string;
  permissions?: string[];
  order?: number;
  category?: ModuleCategory;
  name: string;
  jpName: string;
  enabled: boolean;
  editorPriority?: number;
  tab?: ModuleTabConfig;
  sidebar?: ModuleSidebarConfig;
  titleBarActions?: ModuleTitleBarAction[];
  statusBarItems?: ModuleStatusBarItem[];
  renderPane?: (props: ModulePaneProps) => ReactNode;
  onActivate?: (ctx?: ModuleRuntimeContext) => void | Promise<void>;
  onDeactivate?: () => void | Promise<void>;
  docs?: ModuleDocs;
  contextActions?: ContextAction[];
  quickActions?: QuickAction[];
  onAction?: (
    action: ContextAction,
    item: WorkspaceItem | null,
    ctx: ModuleRuntimeContext
  ) => void | Promise<void>;
  onQuickAction?: (
    action: QuickAction,
    ctx: ModuleRuntimeContext
  ) => void | Promise<void>;
  canEdit?: (item: WorkspaceItem) => boolean;
  hideInspectorWhenEditing?: boolean;
  renderEditor?: (props: ModuleEditorProps) => ReactNode;
  renderModal?: (ctx: ModuleRuntimeContext) => ReactNode;
  renderOverlay?: (ctx: ModuleRuntimeContext) => ReactNode;
  paletteCommands?: (ctx: ModuleRuntimeContext) => PluginPaletteCommand[];
  shortcutDocs?: PluginShortcutDoc[];
  aiTools?: PluginAiToolDefinition[];
  homeWidgets?: PluginHomeWidget[];
  protocolHandlers?: string[];
  fileHandlers?: string[];
  onExternalOpen?: (
    payload:
      | { kind: "uri"; scheme: string; value: string }
      | { kind: "file"; ext: string; path: string },
    ctx: ModuleRuntimeContext
  ) => void | Promise<void>;
  searchProvider?: (
    query: string,
    opts: { activeWorkspaceId: string; scopeAll: boolean }
  ) => Promise<PluginSearchHit[]>;
  statusBarDrawers?: ModuleStatusBarDrawer[];
  inspectorActions?: ModuleInspectorAction[];
  settingsSections?: PluginSettingsSection[];
  onKeyDown?: (
    e: KeyboardEvent,
    inInput: boolean,
    ctx: ModuleRuntimeContext
  ) => boolean | void;
}

export type AtervesPlugin = AtervesModule;
