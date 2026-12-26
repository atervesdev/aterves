import type { Dispatch, ReactNode, SetStateAction } from "react";
import type { Dictionary, Locale } from "./i18n";
import type { NotifyInput } from "./notifications";

export type FileCategory = "folder" | "code" | "video" | "audio" | "image" | "text";

export type ExplorerViewMode =
  | "extra-large"
  | "large"
  | "medium"
  | "small"
  | "list"
  | "details";

export interface MediaSpecs {
  format?: string;
  audio?: string;
  subtitleTracks?: string[];
  resolution?: string;
  codec: string;
  fps?: string;
  duration?: string;
  bitrate: string;
  sampleRate?: string;
}

export interface WorkspaceItem {
  id: string;
  index: string;
  name: string;
  ext: string;
  category: FileCategory;
  path: string;
  relPath: string;
  sizeBytes: number;
  sizeLabel: string;
  modified: string;
  tags: string[];
  note: string;
  media?: MediaSpecs;
  aiTagStatus?: "none" | "running" | "done" | "skipped" | "failed";
  aiTagError?: string;
  aiTagAttempts?: number;
}

export type WorkspaceOrganizationMode = "folder" | "virtual";

export type LibraryBucket = string;

export interface LibraryItem {
  name: string;
  ext: string;
  category: FileCategory;
  path: string;
  relPath: string;
  isDir: boolean;
  sizeBytes: number;
  sizeLabel: string;
  modified: string;
  modifiedUnix: number;
  bucket: LibraryBucket;
}

export interface LibraryCounts {
  documents: number;
  pictures: number;
  audio: number;
  videos: number;
  [bucket: string]: number;
}

export interface AtervesRootStatus {
  configured: boolean;
  rootDir: string | null;
  configuredHint: string | null;
  missingOnDisk: boolean;
  roots: string[];
}

export interface WorkspaceEntry {
  id: string;
  name: string;
  jpLabel: string;
  path: string;
  memo: string;
  itemCount: number;
  isProjectFolder?: boolean;
  isGitRepo?: boolean;
  autoTagEnabled?: boolean;
  autoSortEnabled?: boolean;
  organizationMode?: WorkspaceOrganizationMode;
}

export interface FolderNode {
  name: string;
  relPath: string;
  path: string;
  children: FolderNode[];
}

export interface AshtrayItem {
  id: string;
  fileId: string;
  workspaceId: string;
  originalRelPath: string;
  name: string;
  ext: string;
  category: FileCategory;
  sizeBytes: number;
  sizeLabel: string;
  tags: string[];
  note: string;
  deletedAt: string;
  sourceKind?: "workspace" | "moodboard" | "downloads" | "library" | "library_root" | "youtube" | "note";
  moodboardId?: string | null;
  moodboardName?: string | null;
  libraryBucket?: LibraryBucket | null;
  payloadJson?: string | null;
  trashPath?: string | null;
}

export interface DownloadItem {
  name: string;
  ext: string;
  category: FileCategory;
  path: string;
  isDir: boolean;
  sizeBytes: number;
  sizeLabel: string;
  modified: string;
  modifiedUnix: number;
}

export type MoodboardItemKind =
  | "text"
  | "note"
  | "draw"
  | "shape"
  | "image"
  | "video"
  | "audio"
  | "link"
  | "file";

export interface MoodboardEntry {
  id: string;
  workspaceId: string;
  name: string;
  panX: number;
  panY: number;
  zoom: number;
  itemCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface MoodboardItem {
  id: string;
  boardId: string;
  workspaceId: string;
  kind: MoodboardItemKind;
  title: string;
  content: string;
  assetPath: string;
  ext: string;
  sizeBytes: number;
  sizeLabel: string;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  metaJson: string;
  createdAt: number;
  updatedAt: number;
}

export interface EmbeddedYoutubeItem {
  id: string;
  workspaceId: string;
  videoId: string;
  url: string;
  title: string;
  note: string;
  createdAt: number;
}

export interface NoteItem {
  id: string;
  workspaceId: string;
  title: string;
  content: string;
  pinned: boolean;
  color?: string;
  createdAt: number;
  updatedAt: number;
}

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

export type DragSourceKind = "workspace" | "library" | "this-pc";

export type DropTargetKind =
  | "ashtray"
  | "folder"
  | "library"
  | "library-folder"
  | "pc-folder"
  | "vault";

export interface DragState {
  item: WorkspaceItem;
  items: WorkspaceItem[];
  sourceKind: DragSourceKind;
  sourceBucket?: LibraryBucket;
  x: number;
  y: number;
  copyMode: boolean;
  dropKind: DropTargetKind | null;
  dropRelDir: string | null;
  dropBucket?: LibraryBucket | null;
}

export interface FileClipboardState {
  mode: "copy" | "cut";
  sourceKind: DragSourceKind;
  workspaceId?: string;
  sourceBucket?: LibraryBucket;
  items: WorkspaceItem[];
  copiedPathsText: string;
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
  /** Optional file extensions (lowercase without dot, e.g. ["html", "htm"]) */
  extensions?: string[];
  /** Optional file extensions to exclude (lowercase without dot, e.g. ["csv", "tsv"]) */
  excludeExtensions?: string[];
  /** Minimum selected item count (when target is "item") */
  minSelection?: number;
  /** Maximum selected item count (when target is "item") */
  maxSelection?: number;
  /** Optional filename predicate for compound extensions (e.g. .tar.gz) */
  matchFileName?: (fileName: string) => boolean;
  /** Place less frequent actions under "Show more options" */
  secondary?: boolean;
  group: "core" | "create" | "transfer" | "media" | "metadata" | "danger";
  /** Optional dynamic visibility predicate evaluated against the active runtime context */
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
  /** Optional sibling list from the source view (e.g. Library / This PC) for next/prev navigation */
  siblings?: WorkspaceItem[];
  /** True when this editor's tab is currently visible/active */
  isActive?: boolean;
  /** Report unsaved-changes state to the tab bar */
  onDirtyChange?: (dirty: boolean) => void;
}

export type WorkspaceTabKind =
  | "home"
  | "explorer"
  | "editor"
  | "downloads"
  | "this-pc"
  | "library-documents"
  | "library-pictures"
  | "library-audio"
  | "library-videos"
  | "library-custom"
  | "ashtray"
  | "plugin";

export interface WorkspaceTab {
  id: string;
  kind: WorkspaceTabKind;
  workspaceId: string;
  /** Folder path relative to workspace root (for kind === "explorer") */
  relDir?: string;
  libraryFolder?: string;
  /** Plugin ID when kind === "plugin" */
  pluginId?: string;
  /** Optional state passed to the plugin pane */
  pluginState?: unknown;
  /** Snapshot of the opened item (for kind === "editor") */
  item?: WorkspaceItem;
  /** True when an editor tab has unsaved changes */
  dirty?: boolean;
  /** Pinned tabs stay on the left and resist bulk-close */
  pinned?: boolean;
}

export interface ModuleRuntimeContext {
  // Active workspace & UI state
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

  // Core actions exposed to modules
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
  /** Internal bridge for built-in plugins that integrate with core workspace/shell state */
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
  /** Short 1-line human description shown in Settings → Modules */
  summary: string;
  /** Key user-facing capabilities / features */
  capabilities: string[];
  /** Optional keyboard shortcuts */
  shortcuts?: string[];
  /** Compact, token-efficient context sentence for AI prompts */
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
  /** If true (default), opening this plugin reuses its existing tab */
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
  /** Plugin API version (1 for current) */
  apiVersion?: number;
  /** Core modules cannot be disabled by the user */
  core?: boolean;
  /** True for user-installed external plugins loaded from .aterves/plugins */
  isExternal?: boolean;
  /** Version string for plugins */
  version?: string;
  /** Author for plugins */
  author?: string;
  /** Declared permissions for external plugins */
  permissions?: string[];
  /** Display order in Settings → Modules and AI context (1..N) */
  order?: number;
  category?: ModuleCategory;
  name: string;
  jpName: string;
  enabled: boolean;
  /** Higher priority wins when multiple editors match a file (e.g. CSV over Text) */
  editorPriority?: number;
  /** Optional tab metadata when this module opens as a full-page `"plugin"` tab */
  tab?: ModuleTabConfig;
  /** Optional sidebar entry rendered dynamically by Core */
  sidebar?: ModuleSidebarConfig;
  /** Optional TitleBar action buttons rendered dynamically by Core when enabled */
  titleBarActions?: ModuleTitleBarAction[];
  /** Optional StatusBar pills/items rendered dynamically by Core when enabled */
  statusBarItems?: ModuleStatusBarItem[];
  /** Render the module's full-page pane inside a `"plugin"` tab */
  renderPane?: (props: ModulePaneProps) => ReactNode;
  /** Lifecycle hook called when plugin is enabled/loaded */
  onActivate?: (ctx?: ModuleRuntimeContext) => void | Promise<void>;
  /** Lifecycle hook called when plugin is disabled/unloaded */
  onDeactivate?: () => void | Promise<void>;
  /** Structured documentation & AI context for this module */
  docs?: ModuleDocs;
  contextActions?: ContextAction[];
  /** Quick Actions shown in the right panel when no file is selected */
  quickActions?: QuickAction[];
  /** Handle context menu actions belonging to this module */
  onAction?: (
    action: ContextAction,
    item: WorkspaceItem | null,
    ctx: ModuleRuntimeContext
  ) => void | Promise<void>;
  /** Handle Quick Action button clicks belonging to this module */
  onQuickAction?: (
    action: QuickAction,
    ctx: ModuleRuntimeContext
  ) => void | Promise<void>;
  /** Return true if this module provides an inline editor pane for `item` */
  canEdit?: (item: WorkspaceItem) => boolean;
  /** Hide the right-hand Inspector pane while this module's editor is active */
  hideInspectorWhenEditing?: boolean;
  /** Render the module's inline editor pane */
  renderEditor?: (props: ModuleEditorProps) => ReactNode;
  /** Render any modal owned by this module when `ctx.activeModal` matches */
  renderModal?: (ctx: ModuleRuntimeContext) => ReactNode;
  /** Render non-blocking floating overlays (e.g. Floating Calculator, Floating Focus Timer) */
  renderOverlay?: (ctx: ModuleRuntimeContext) => ReactNode;
  /** Declarative Command Palette entries contributed by this plugin */
  paletteCommands?: (ctx: ModuleRuntimeContext) => PluginPaletteCommand[];
  /** Declarative shortcut rows displayed in Settings → Shortcuts */
  shortcutDocs?: PluginShortcutDoc[];
  /** Declarative AI function-calling tools contributed by this plugin */
  aiTools?: PluginAiToolDefinition[];
  /** Declarative compact widgets rendered on the Home dashboard */
  homeWidgets?: PluginHomeWidget[];
  /** Optional provider for Ctrl+Shift+F Unified Global Search */
  searchProvider?: (
    query: string,
    opts: { activeWorkspaceId: string; scopeAll: boolean }
  ) => Promise<PluginSearchHit[]>;
  /** Optional bottom StatusBar resizable drawer tabs */
  statusBarDrawers?: ModuleStatusBarDrawer[];
  /** Optional Inspector / Dossier action buttons contributed by this plugin */
  inspectorActions?: ModuleInspectorAction[];
  /** Optional Settings sub-tab sections contributed by this plugin */
  settingsSections?: PluginSettingsSection[];
  /** Handle global keyboard shortcuts owned by this module; return true if handled */
  onKeyDown?: (
    e: KeyboardEvent,
    inInput: boolean,
    ctx: ModuleRuntimeContext
  ) => boolean | void;
}

export type AtervesPlugin = AtervesModule;

export interface BackgroundJob {
  id: string;
  moduleId: string;
  label: string;
  targetFile: string;
  progress: number;
  status: "running" | "done" | "error";
  detail?: string;
}
