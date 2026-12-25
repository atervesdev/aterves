export type Locale = "en" | "ja";

export interface Dictionary {
  appName: string;
  tagline: string;
  // Titlebar & Controls
  themeLight: string;
  themeDark: string;
  themeSystem: string;
  themeVesperBasalt: string;
  themeVesperPearl: string;
  themeObsidianSmoke: string;
  themeAlabasterPaper: string;
  accentCeladon: string;
  accentEmber: string;
  accentBrass: string;
  accentMono: string;
  bilingualOn: string;
  bilingualOff: string;
  previewOnboarding: string;
  previewWorkspace: string;
  // Sidebar
  sectionWorkspaces: string;
  sectionViews: string;
  sectionModules: string;
  sidebarCore: string;
  sidebarLibrary: string;
  libraryDocuments: string;
  libraryPictures: string;
  libraryAudio: string;
  libraryVideos: string;
  sidebarOrganize: string;
  sidebarTools: string;
  downloadsTitle: string;
  thisPcTitle: string;
  vaultTitle: string;
  tasksTitle: string;
  bookmarksTitle: string;
  swatchesTitle: string;
  compareTitle: string;
  storageTitle: string;
  gitTitle: string;
  devToolsTitle: string;
  vpnTitle: string;
  viewAllFiles: string;
  viewMedia: string;
  viewTagged: string;
  viewRecent: string;
  // Main Explorer
  searchPlaceholder: string;
  copyPath: string;
  copied: string;
  viewList: string;
  viewGrid: string;
  colIndex: string;
  colName: string;
  colKind: string;
  colTags: string;
  colSize: string;
  colModified: string;
  itemsCount: string;
  selectedCount: string;
  // Inspector
  inspectorTitle: string;
  inspectorEmpty: string;
  metaFileId: string;
  metaLocation: string;
  metaSize: string;
  metaModified: string;
  metaMediaSpecs: string;
  metaTags: string;
  metaNotes: string;
  metaNotesPlaceholder: string;
  metaEdit: string;
  metaDone: string;
  metaActions: string;
  // Context Menu / Modules
  ctxEditInAterves: string;
  ctxPlayInAterves: string;
  ctxOpenInBrowser: string;
  ctxOpenDefault: string;
  ctxRevealExplorer: string;
  ctxOpenInTerminal: string;
  ctxCopy: string;
  ctxCut: string;
  ctxPaste: string;
  ctxCopyPath: string;
  ctxNewFile: string;
  ctxNewFolder: string;
  ctxNewHtml: string;
  ctxNewCss: string;
  ctxNewPy: string;
  ctxNewMd: string;
  ctxMedia: string;
  ctxOpenFfmpegStudio: string;
  ctxOpenImageStudio: string;
  ctxEnlarge: string;
  ctxOpenWaifu2x: string;
  ctxEnlarge2xAnime: string;
  ctxEnlarge2xPhoto: string;
  ctxEnlarge2xCunet: string;
  ctxEnlarge4xAnime: string;
  ctxDenoise1x: string;
  ctxCompress: string;
  ctxConvert: string;
  ctxCompressMedia: string;
  ctxCompressTarget8mb: string;
  ctxCompressTarget25mb: string;
  ctxCompressTarget50mb: string;
  ctxConvertTo: string;
  ctxMetadata: string;
  ctxQuickTag: string;
  ctxAddTag: string;
  ctxRename: string;
  ctxFlickToAsh: string;
  // Ashtray
  ashtrayTitle: string;
  ashtrayEmpty: string;
  ashtrayRetrieve: string;
  ashtrayRetrieveMoodboard: string;
  ashtrayRetrieveWorkspace: string;
  ashtrayMoodboardBadge: string;
  ashtrayBurn: string;
  ashtrayClear: string;
  ashtrayConfirmBurn: string;
  dragMove: string;
  dragCopy: string;
  dragAsh: string;
  dragLibrary: string;
  // Status Bar
  statusWatching: string;
  statusDbReady: string;
  statusQueueActive: string;
  statusIdle: string;
  // Media Studio
  mediaUiMode: string;
  mediaRawMode: string;
  mediaRun: string;
  // Text Editor
  editorSave: string;
  editorSaved: string;
  editorUnsaved: string;
  // CSV Editor
  csvViewTable: string;
  csvViewSource: string;
  csvToggleView: string;
  csvFilterPlaceholder: string;
  csvHeaderRow: string;
  csvDelimiter: string;
  csvRow: string;
  csvCol: string;
  csvAddRow: string;
  csvAddCol: string;
  csvDeleteRow: string;
  csvDeleteCol: string;
  csvSortColumn: string;
  csvEmpty: string;
  csvInitTable: string;
  csvNoMatches: string;
  csvNoRows: string;
  csvRowsLabel: string;
  csvColsLabel: string;
  // New File Modal
  newFileTitle: string;
  newFileNamePlaceholder: string;
  newFileFormat: string;
  newFileCreate: string;
  newFileCancel: string;
  newFileManualHint: string;
  // New Folder Modal
  newFolderTitle: string;
  newFolderNamePlaceholder: string;
  // Settings
  settingsTitle: string;
  settingsBack: string;
  settingsAppearance: string;
  settingsTheme: string;
  settingsAccent: string;
  settingsFontSize: string;
  fontSizeSmall: string;
  fontSizeNormal: string;
  fontSizeLarge: string;
  settingsCursor: string;
  cursorAterves: string;
  cursorAtervesLarge: string;
  cursorSystem: string;
  settingsLanguage: string;
  settingsBilingual: string;
  settingsBilingualDesc: string;
  settingsWorkspace: string;
  settingsChangeFolder: string;
  settingsMediaTools: string;
  // Onboarding
  onboardingEdition: string;
  onboardingHeading: string;
  onboardingSubtitle: string;
  onboardingCta: string;
  onboardingSecondary: string;
  onboardingNote: string;
  onboardingStep1: string;
  onboardingStep2: string;
  onboardingStep3: string;
  // Embedded YouTube
  youtubeTitle: string;
  youtubeEmpty: string;
  youtubePasteHint: string;
  youtubeAddUrl: string;
  youtubeTitlePlaceholder: string;
  youtubeEmbedAction: string;
  youtubeRemove: string;
  // Smart Clipboard
  clipTextTitle: string;
  clipImageTitle: string;
  clipUrlTitle: string;
  clipYoutubeTitle: string;
  clipYoutubeFormat: string;
  clipDownloadYtdlp: string;
  clipImageFromUrl: string;
  clipImageFromClipboard: string;
  clipDownloadImage: string;
  clipAddImage: string;
  clipUrlFetchRaw: string;
  clipUrlSaveText: string;
  // Command Palette
  paletteTitle: string;
  palettePlaceholder: string;
  paletteEmpty: string;
  paletteSectionRecent: string;
  paletteSectionSelection: string;
  paletteSectionCommands: string;
  paletteSectionNavigation: string;
  paletteSectionFiles: string;
  paletteSectionAppearance: string;
  paletteToggleInspector: string;
  paletteRefreshWorkspace: string;
  paletteParentFolder: string;
  paletteWorkspaceRoot: string;
  paletteAddWorkspace: string;
  paletteOpenSettings: string;
  paletteBackToWorkspace: string;
  paletteSwitchWorkspace: string;
  paletteJumpFolder: string;
  paletteOpenExplorer: string;
  // Moodboard
  moodboardTitle: string;
  moodboardNew: string;
  moodboardEmptyBoards: string;
  moodboardEmptyCanvas: string;
  moodboardAddNote: string;
  moodboardAddText: string;
  moodboardUpload: string;
  moodboardResetView: string;
  moodboardRename: string;
  moodboardDeleteBoard: string;
  moodboardDeleteConfirm: string;
  moodboardNotePlaceholder: string;
  moodboardNoteTitlePlaceholder: string;
  moodboardTextPlaceholder: string;
  moodboardDropHint: string;
  moodboardToolSelect: string;
  moodboardToolHand: string;
  moodboardToolText: string;
  moodboardToolNote: string;
  moodboardToolPen: string;
  moodboardToolMarker: string;
  moodboardToolEraser: string;
  moodboardToolShape: string;
  moodboardUndo: string;
  moodboardRedo: string;
  moodboardSnapGrid: string;
  moodboardDuplicate: string;
  moodboardBringFront: string;
  moodboardSendBack: string;
  moodboardLock: string;
  moodboardUnlock: string;
  moodboardDeleteItems: string;
  moodboardSelectAll: string;
  moodboardSelectedCount: string;
  moodboardTextHint: string;
  moodboardNoteHint: string;
  moodboardEraserHint: string;
  // Quick Actions & Notes
  quickActionsTitle: string;
  quickActionsEmptyHint: string;
  notesTitle: string;
  notesNew: string;
  notesQuickAdd: string;
  notesQuickAddDesc: string;
  notesOpenDesc: string;
  notesSearchPlaceholder: string;
  notesTitlePlaceholder: string;
  notesBodyPlaceholder: string;
  notesEmpty: string;
  notesPasteHint: string;
  notesPin: string;
  notesUnpin: string;
  notesDelete: string;
  notesExportMd: string;
  notesSaved: string;
  notesSaveAction: string;
  clipSaveQuickNote: string;
  quickActionNewFileDesc: string;
  quickActionNewFolderDesc: string;
  // AI Chat
  aiTitle: string;
  aiNewChat: string;
  aiSearchPlaceholder: string;
  aiEmptyThreads: string;
  aiWelcomeTitle: string;
  aiWelcomeHint: string;
  aiInputPlaceholder: string;
  aiQuickActionLabel: string;
  aiQuickActionDesc: string;
  // Calculator
  calcTitle: string;
  calcQuickTitle: string;
  calcQuickDesc: string;
  calcOpenFullPage: string;
  calcHistory: string;
  calcHistoryEmpty: string;
  calcNewSheet: string;
  calcModeScratchpad: string;
  calcModeScientific: string;
  calcModeGraph: string;
  calcModeTools: string;
  // Home Overview
  homeTitle: string;
  homeTimeWeather: string;
  homeCurrency: string;
  homeQuickLaunch: string;
  homeOpenWorkspace: string;
  paletteOpenHome: string;
  // Batch Rename, Global Search, Focus Timer & Expense Ledger
  ctxBatchRename: string;
  batchRenameTitle: string;
  ctxLogAsExpense: string;
  globalSearchTitle: string;
  globalSearchDesc: string;
  globalSearchPlaceholder: string;
  focusTitle: string;
  focusQuickTitle: string;
  focusQuickDesc: string;
  expensesTitle: string;
  expensesQuickTitle: string;
  expensesQuickDesc: string;
  // Notifications & Error Log
  notificationsTitle: string;
  notificationsEmpty: string;
  notificationsMarkAllRead: string;
  notificationsClearAll: string;
  notificationsClearRead: string;
  notificationsCopyErrors: string;
  notificationsSearchPlaceholder: string;
}

export const dictionaries: Record<Locale, Dictionary> = {
  en: {
    appName: "ATERVES",
    tagline: "MODULAR WORKSPACE ARCHIVE",
    themeLight: "ALABASTER PAPER",
    themeDark: "OBSIDIAN SMOKE",
    themeSystem: "SYSTEM SYNC",
    themeVesperBasalt: "VESPER BASALT",
    themeVesperPearl: "VESPER PEARL",
    themeObsidianSmoke: "OBSIDIAN SMOKE",
    themeAlabasterPaper: "ALABASTER PAPER",
    accentCeladon: "CELADON",
    accentEmber: "EMBER",
    accentBrass: "BRASS",
    accentMono: "MONO",
    bilingualOn: "EN/JP",
    bilingualOff: "SINGLE",
    previewOnboarding: "ONBOARDING",
    previewWorkspace: "WORKSPACE",
    sectionWorkspaces: "WORKSPACES",
    sectionViews: "INDEX",
    sectionModules: "MODULES",
    sidebarCore: "CORE",
    sidebarLibrary: "LIBRARY",
    libraryDocuments: "Documents",
    libraryPictures: "Pictures",
    libraryAudio: "Audio",
    libraryVideos: "Videos",
    sidebarOrganize: "ORGANIZE",
    sidebarTools: "TOOLS",
    downloadsTitle: "Downloads",
    thisPcTitle: "This PC",
    vaultTitle: "Vault",
    tasksTitle: "Tasks",
    bookmarksTitle: "Bookmarks",
    swatchesTitle: "Swatches",
    compareTitle: "Compare",
    storageTitle: "Storage",
    gitTitle: "Git",
    devToolsTitle: "Dev Tools",
    vpnTitle: "VPN",
    viewAllFiles: "All Files",
    viewMedia: "Media & Reels",
    viewTagged: "Tagged Archive",
    viewRecent: "Recent Edits",
    searchPlaceholder: "Search files, tags, extensions...",
    copyPath: "Copy path",
    copied: "Copied",
    viewList: "LIST",
    viewGrid: "GRID",
    colIndex: "NO.",
    colName: "NAME",
    colKind: "TYPE",
    colTags: "TAGS",
    colSize: "SIZE",
    colModified: "MODIFIED",
    itemsCount: "ITEMS",
    selectedCount: "selected",
    inspectorTitle: "DOSSIER",
    inspectorEmpty: "Select an item to inspect its dossier, media specs, and metadata.",
    metaFileId: "FILE ID",
    metaLocation: "PATH",
    metaSize: "SIZE",
    metaModified: "MODIFIED",
    metaMediaSpecs: "FFPROBE // MEDIA TELEMETRY",
    metaTags: "TAGS",
    metaNotes: "NOTES",
    metaNotesPlaceholder: "Write a quiet note for this file...",
    metaEdit: "Edit metadata",
    metaDone: "Done",
    metaActions: "MODULE ACTIONS",
    ctxEditInAterves: "Open Editor",
    ctxPlayInAterves: "Play in Aterves",
    ctxOpenInBrowser: "Open in Default Browser",
    ctxOpenDefault: "Open",
    ctxRevealExplorer: "Reveal in Windows Explorer",
    ctxOpenInTerminal: "Open in Terminal",
    ctxCopy: "Copy",
    ctxCut: "Cut",
    ctxPaste: "Paste",
    ctxCopyPath: "Copy path",
    ctxNewFile: "New File",
    ctxNewFolder: "New Folder",
    ctxNewHtml: "HTML document",
    ctxNewCss: "CSS stylesheet",
    ctxNewPy: "Python script",
    ctxNewMd: "Markdown note",
    ctxMedia: "Media",
    ctxOpenFfmpegStudio: "FFmpeg Studio...",
    ctxOpenImageStudio: "Image Studio...",
    ctxEnlarge: "Enlarge (Waifu2x)",
    ctxOpenWaifu2x: "Waifu2x Enlarge...",
    ctxEnlarge2xAnime: "2× Illustration",
    ctxEnlarge2xPhoto: "2× Photo",
    ctxEnlarge2xCunet: "2× General (CUNet)",
    ctxEnlarge4xAnime: "4× Illustration",
    ctxDenoise1x: "1× Denoise Only",
    ctxCompress: "Compress size",
    ctxConvert: "Convert to",
    ctxCompressMedia: "Compress Media (FFmpeg)",
    ctxCompressTarget8mb: "Target 8 MB",
    ctxCompressTarget25mb: "Target 25 MB",
    ctxCompressTarget50mb: "Target 50 MB",
    ctxConvertTo: "Convert to WebP / MP4...",
    ctxMetadata: "Metadata",
    ctxQuickTag: "Quick tag",
    ctxAddTag: "Assign Tag...",
    ctxRename: "Rename",
    ctxFlickToAsh: "Flick to Ash",
    ashtrayTitle: "Ashtray",
    ashtrayEmpty: "The ashtray is clean.",
    ashtrayRetrieve: "Retrieve",
    ashtrayRetrieveMoodboard: "To Moodboard",
    ashtrayRetrieveWorkspace: "To Workspace",
    ashtrayMoodboardBadge: "MOODBOARD",
    ashtrayBurn: "Burn",
    ashtrayClear: "Clear Ashtray",
    ashtrayConfirmBurn: "Confirm Burn?",
    dragMove: "MOVE",
    dragCopy: "COPY",
    dragAsh: "ASH",
    dragLibrary: "LIBRARY",
    statusWatching: "WATCHING",
    statusDbReady: "SQLITE // READY",
    statusQueueActive: "FFMPEG // COMPRESSING",
    statusIdle: "QUEUE // IDLE",
    mediaUiMode: "Visual UI",
    mediaRawMode: "Raw Command",
    mediaRun: "Run",
    editorSave: "Save",
    editorSaved: "Saved",
    editorUnsaved: "Unsaved changes",
    csvViewTable: "Table",
    csvViewSource: "Raw",
    csvToggleView: "Switch between Table and Raw CSV",
    csvFilterPlaceholder: "Filter rows...",
    csvHeaderRow: "Use first row as column headers",
    csvDelimiter: "Field delimiter",
    csvRow: "Row",
    csvCol: "Col",
    csvAddRow: "Insert row",
    csvAddCol: "Insert column",
    csvDeleteRow: "Delete row",
    csvDeleteCol: "Delete column",
    csvSortColumn: "Sort column",
    csvEmpty: "This CSV file is empty.",
    csvInitTable: "Initialize 3 × 3 Table",
    csvNoMatches: "No rows match your filter.",
    csvNoRows: "No data rows.",
    csvRowsLabel: "rows",
    csvColsLabel: "cols",
    newFileTitle: "NEW FILE",
    newFileNamePlaceholder: "name or name.ext",
    newFileFormat: "FORMAT",
    newFileCreate: "Create",
    newFileCancel: "Cancel",
    newFileManualHint: "Include an extension to override the dropdown format",
    newFolderTitle: "NEW FOLDER",
    newFolderNamePlaceholder: "folder name",
    settingsTitle: "PREFERENCES",
    settingsBack: "Back",
    settingsAppearance: "APPEARANCE",
    settingsTheme: "Theme",
    settingsAccent: "Accent",
    settingsFontSize: "Font Size",
    fontSizeSmall: "Small",
    fontSizeNormal: "Normal",
    fontSizeLarge: "Large",
    settingsCursor: "Cursor",
    cursorAterves: "Aterves",
    cursorAtervesLarge: "Aterves Large",
    cursorSystem: "System",
    settingsLanguage: "LANGUAGE",
    settingsBilingual: "Bilingual sub-labels",
    settingsBilingualDesc: "Show secondary EN/JP labels on section titles",
    settingsWorkspace: "WORKSPACE",
    settingsChangeFolder: "Open watched folder...",
    settingsMediaTools: "MEDIA TOOLS",
    onboardingEdition: "ISSUE 01 — WORKSPACE INITIALIZATION",
    onboardingHeading: "Select a folder to watch.",
    onboardingSubtitle:
      "Aterves keeps your files untouched on disk while indexing metadata, tags, templates, and media telemetry in a quiet local SQLite ledger.",
    onboardingCta: "OPEN WATCHED FOLDER",
    onboardingSecondary: "ENTER DEMO WORKSPACE",
    onboardingNote: "Zero hidden files written to your folder. All metadata lives in local AppData.",
    onboardingStep1: "01 // WATCHED DIRECTORY",
    onboardingStep2: "02 // SQLITE METADATA",
    onboardingStep3: "03 // TINY MODULES",
    youtubeTitle: "YouTube",
    youtubeEmpty: "No embedded YouTube videos yet.",
    youtubePasteHint: "PRESS CTRL+V WITH A YOUTUBE URL ANYWHERE TO EMBED OR DOWNLOAD",
    youtubeAddUrl: "Add URL",
    youtubeTitlePlaceholder: "Optional title...",
    youtubeEmbedAction: "Embed",
    youtubeRemove: "Remove",
    clipTextTitle: "PASTE AS NEW FILE",
    clipImageTitle: "PASTE IMAGE",
    clipUrlTitle: "PASTE URL",
    clipYoutubeTitle: "YOUTUBE LINK DETECTED",
    clipYoutubeFormat: "yt-dlp format",
    clipDownloadYtdlp: "Download (yt-dlp)",
    clipImageFromUrl: "Download image from URL",
    clipImageFromClipboard: "Save image from clipboard",
    clipDownloadImage: "Download Image",
    clipAddImage: "Add Image",
    clipUrlFetchRaw: "Download Raw Content",
    clipUrlSaveText: "Save Link as File",
    paletteTitle: "COMMAND PALETTE",
    palettePlaceholder: "Type a command, folder, workspace, or file...",
    paletteEmpty: "No matching commands or items.",
    paletteSectionRecent: "RECENT",
    paletteSectionSelection: "SELECTED ITEM",
    paletteSectionCommands: "COMMANDS",
    paletteSectionNavigation: "NAVIGATION",
    paletteSectionFiles: "FILES IN FOLDER",
    paletteSectionAppearance: "APPEARANCE & UI",
    paletteToggleInspector: "Toggle Inspector Pane",
    paletteRefreshWorkspace: "Refresh Workspace",
    paletteParentFolder: "Go to Parent Folder",
    paletteWorkspaceRoot: "Go to Workspace Root",
    paletteAddWorkspace: "Add Watched Folder...",
    paletteOpenSettings: "Open Preferences",
    paletteBackToWorkspace: "Return to Workspace",
    paletteSwitchWorkspace: "Switch Workspace",
    paletteJumpFolder: "Folder",
    paletteOpenExplorer: "Open Explorer",
    moodboardTitle: "Moodboard",
    moodboardNew: "New Moodboard",
    moodboardEmptyBoards: "No moodboards yet.",
    moodboardEmptyCanvas: "Drop files, paste (Ctrl+V), double-click for text, or pick a tool below.",
    moodboardAddNote: "Add Sticky Note",
    moodboardAddText: "Add Text",
    moodboardUpload: "Upload",
    moodboardResetView: "Fit View",
    moodboardRename: "Rename board",
    moodboardDeleteBoard: "Delete board",
    moodboardDeleteConfirm: "Move all items to Ashtray?",
    moodboardNotePlaceholder: "Write a note...",
    moodboardNoteTitlePlaceholder: "Note title",
    moodboardTextPlaceholder: "Type text...",
    moodboardDropHint: "DROP TO PIN ON CANVAS",
    moodboardToolSelect: "Select",
    moodboardToolHand: "Pan",
    moodboardToolText: "Text",
    moodboardToolNote: "Sticky Note",
    moodboardToolPen: "Pen",
    moodboardToolMarker: "Marker",
    moodboardToolEraser: "Eraser",
    moodboardToolShape: "Shape",
    moodboardUndo: "Undo",
    moodboardRedo: "Redo",
    moodboardSnapGrid: "Snap to Grid",
    moodboardDuplicate: "Duplicate",
    moodboardBringFront: "Bring to Front",
    moodboardSendBack: "Send to Back",
    moodboardLock: "Lock",
    moodboardUnlock: "Unlock",
    moodboardDeleteItems: "Move to Ashtray",
    moodboardSelectAll: "Select All",
    moodboardSelectedCount: "SELECTED",
    moodboardTextHint: "CLICK CANVAS TO PLACE TEXT",
    moodboardNoteHint: "CLICK CANVAS TO PLACE NOTE",
    moodboardEraserHint: "SWEEP ACROSS STROKES TO ERASE",
    quickActionsTitle: "QUICK ACTIONS",
    quickActionsEmptyHint: "Select a file to inspect its details, or run a workspace action.",
    notesTitle: "Notes",
    notesNew: "New Note",
    notesQuickAdd: "Quick Note",
    notesQuickAddDesc: "Jot down a thought or snippet",
    notesOpenDesc: "Browse and edit workspace notes",
    notesSearchPlaceholder: "Search notes...",
    notesTitlePlaceholder: "Note title (optional)...",
    notesBodyPlaceholder: "Write in Markdown...",
    notesEmpty: "No notes in this workspace yet.",
    notesPasteHint: "PRESS ALT+N FOR QUICK NOTE, OR CTRL+V TO PASTE TEXT",
    notesPin: "Pin",
    notesUnpin: "Unpin",
    notesDelete: "Delete",
    notesExportMd: "Export .md",
    notesSaved: "Saved",
    notesSaveAction: "Save Note",
    clipSaveQuickNote: "Quick Note",
    quickActionNewFileDesc: "Create a text or code file",
    quickActionNewFolderDesc: "Create a folder here",
    aiTitle: "AI Chat",
    aiNewChat: "New Chat",
    aiSearchPlaceholder: "Search chats...",
    aiEmptyThreads: "No chats yet. Start a conversation below.",
    aiWelcomeTitle: "Quiet Studio Assistant",
    aiWelcomeHint:
      "Chat with local Ollama or any OpenAI-compatible API. Attach workspace files or images, tune top-k / context / temperature, and save replies to Notes.",
    aiInputPlaceholder: "Ask anything… (Enter to send, Shift+Enter for newline)",
    aiQuickActionLabel: "AI Chat",
    aiQuickActionDesc: "Chat with Ollama or OpenAI-compatible models",
    calcTitle: "Calculator",
    calcQuickTitle: "Quick Calculator",
    calcQuickDesc: "Floating calculator & math scratchpad",
    calcOpenFullPage: "Open Calculator Page (Alt+Shift+C)",
    calcHistory: "History",
    calcHistoryEmpty: "No calculations yet.",
    calcNewSheet: "New Sheet",
    calcModeScratchpad: "Scratchpad",
    calcModeScientific: "Scientific",
    calcModeGraph: "Graph",
    calcModeTools: "Tools",
    homeTitle: "Home",
    homeTimeWeather: "Time & Weather",
    homeCurrency: "Currency Exchange",
    homeQuickLaunch: "Quick Launch",
    homeOpenWorkspace: "Open Workspace Folder",
    paletteOpenHome: "Open Home Overview",
    ctxBatchRename: "Batch Rename...",
    batchRenameTitle: "Batch Rename",
    ctxLogAsExpense: "Log as Expense / Receipt...",
    globalSearchTitle: "Global Search",
    globalSearchDesc: "Search files, notes, moodboards, YouTube & ledger",
    globalSearchPlaceholder: "Search files, contents, tags, notes, moodboards, YouTube & ledger…",
    focusTitle: "Focus Timer",
    focusQuickTitle: "Quick Focus Timer",
    focusQuickDesc: "Floating Pomodoro timer & session log",
    expensesTitle: "Expense Ledger",
    expensesQuickTitle: "Expense Ledger",
    expensesQuickDesc: "Studio & personal expenses, FX, budgets & receipts",
    notificationsTitle: "Notifications",
    notificationsEmpty: "No notifications match this filter.",
    notificationsMarkAllRead: "Mark all read",
    notificationsClearAll: "Clear all",
    notificationsClearRead: "Clear read",
    notificationsCopyErrors: "Copy error log",
    notificationsSearchPlaceholder: "Filter title, file, source, or error detail…",
  },
  ja: {
    appName: "ATERVES",
    tagline: "モジュラー・ワークスペース書庫",
    themeLight: "白磁・紙",
    themeDark: "黒曜・煙",
    themeSystem: "自動・宵",
    themeVesperBasalt: "宵・玄武",
    themeVesperPearl: "宵・真珠",
    themeObsidianSmoke: "黒曜・煙",
    themeAlabasterPaper: "白磁・紙",
    accentCeladon: "青磁",
    accentEmber: "熾火",
    accentBrass: "真鍮",
    accentMono: "墨",
    bilingualOn: "併記",
    bilingualOff: "単一",
    previewOnboarding: "導入画面",
    previewWorkspace: "作業領域",
    sectionWorkspaces: "ワークスペース",
    sectionViews: "索引",
    sectionModules: "モジュール",
    sidebarCore: "コア",
    sidebarLibrary: "書庫",
    libraryDocuments: "文書",
    libraryPictures: "画像",
    libraryAudio: "音声",
    libraryVideos: "映像",
    sidebarOrganize: "整理",
    sidebarTools: "道具",
    downloadsTitle: "ダウンロード",
    thisPcTitle: "PC・ドライブ",
    vaultTitle: "金庫",
    tasksTitle: "タスク",
    bookmarksTitle: "ブックマーク",
    swatchesTitle: "スウォッチ",
    compareTitle: "差分比較",
    storageTitle: "ストレージ",
    gitTitle: "Git",
    devToolsTitle: "開発ツール",
    vpnTitle: "VPN",
    viewAllFiles: "すべてのファイル",
    viewMedia: "映像・音声",
    viewTagged: "タグ書庫",
    viewRecent: "最近の変更",
    searchPlaceholder: "ファイル名・タグ・拡張子を検索...",
    copyPath: "パスをコピー",
    copied: "コピー済",
    viewList: "一覧",
    viewGrid: "格子",
    colIndex: "番",
    colName: "名称",
    colKind: "種別",
    colTags: "タグ",
    colSize: "容量",
    colModified: "更新日時",
    itemsCount: "件",
    selectedCount: "件選択",
    inspectorTitle: "詳細記録",
    inspectorEmpty: "項目を選択すると、詳細情報・メディア解析・メモを表示します。",
    metaFileId: "ファイルID",
    metaLocation: "経路",
    metaSize: "容量",
    metaModified: "更新",
    metaMediaSpecs: "FFPROBE // メディア解析",
    metaTags: "タグ",
    metaNotes: "覚書",
    metaNotesPlaceholder: "このファイルについての短いメモ...",
    metaEdit: "メタデータを編集",
    metaDone: "完了",
    metaActions: "モジュール操作",
    ctxEditInAterves: "エディタで開く",
    ctxPlayInAterves: "Atervesで再生",
    ctxOpenInBrowser: "既定のブラウザで開く",
    ctxOpenDefault: "開く",
    ctxRevealExplorer: "エクスプローラーで表示",
    ctxOpenInTerminal: "ターミナルで開く",
    ctxCopy: "コピー",
    ctxCut: "切り取り",
    ctxPaste: "貼り付け",
    ctxCopyPath: "パスをコピー",
    ctxNewFile: "新規ファイル",
    ctxNewFolder: "新規フォルダ",
    ctxNewHtml: "HTML 文書",
    ctxNewCss: "CSS スタイルシート",
    ctxNewPy: "Python スクリプト",
    ctxNewMd: "Markdown ノート",
    ctxMedia: "メディア",
    ctxOpenFfmpegStudio: "FFmpeg スタジオ...",
    ctxOpenImageStudio: "画像スタジオ...",
    ctxEnlarge: "AI高解像度化 (Waifu2x)",
    ctxOpenWaifu2x: "Waifu2x で拡大...",
    ctxEnlarge2xAnime: "2× イラスト",
    ctxEnlarge2xPhoto: "2× 写真",
    ctxEnlarge2xCunet: "2× 汎用 (CUNet)",
    ctxEnlarge4xAnime: "4× イラスト",
    ctxDenoise1x: "1× ノイズ除去のみ",
    ctxCompress: "サイズ圧縮",
    ctxConvert: "形式を変換",
    ctxCompressMedia: "メディア圧縮 (FFmpeg)",
    ctxCompressTarget8mb: "8 MB に圧縮",
    ctxCompressTarget25mb: "25 MB に圧縮",
    ctxCompressTarget50mb: "50 MB に圧縮",
    ctxConvertTo: "形式を変換 (WebP / MP4)...",
    ctxMetadata: "メタデータ",
    ctxQuickTag: "クイックタグ",
    ctxAddTag: "タグを付与...",
    ctxRename: "名前を変更",
    ctxFlickToAsh: "灰皿へ送る",
    ashtrayTitle: "灰皿",
    ashtrayEmpty: "灰皿は空です。",
    ashtrayRetrieve: "取り戻す",
    ashtrayRetrieveMoodboard: "ボードへ復元",
    ashtrayRetrieveWorkspace: "作業領域へ出力",
    ashtrayMoodboardBadge: "ボード",
    ashtrayBurn: "焼却する",
    ashtrayClear: "灰を払う",
    ashtrayConfirmBurn: "完全に焼却しますか？",
    dragMove: "移動",
    dragCopy: "複製",
    dragAsh: "灰皿",
    dragLibrary: "書庫",
    statusWatching: "監視中",
    statusDbReady: "SQLITE // 接続済",
    statusQueueActive: "FFMPEG // 圧縮実行中",
    statusIdle: "待機中",
    mediaUiMode: "ビジュアルUI",
    mediaRawMode: "コマンド直接入力",
    mediaRun: "実行",
    editorSave: "保存",
    editorSaved: "保存済",
    editorUnsaved: "未保存の変更",
    csvViewTable: "テーブル",
    csvViewSource: "Raw",
    csvToggleView: "テーブル表示 / Raw CSV 切替",
    csvFilterPlaceholder: "行を絞り込み...",
    csvHeaderRow: "先頭行をヘッダーとして扱う",
    csvDelimiter: "区切り文字",
    csvRow: "行",
    csvCol: "列",
    csvAddRow: "行を挿入",
    csvAddCol: "列を挿入",
    csvDeleteRow: "行を削除",
    csvDeleteCol: "列を削除",
    csvSortColumn: "列で並び替え",
    csvEmpty: "このCSVファイルは空です。",
    csvInitTable: "3 × 3 テーブルを作成",
    csvNoMatches: "一致する行がありません。",
    csvNoRows: "データ行がありません。",
    csvRowsLabel: "行",
    csvColsLabel: "列",
    newFileTitle: "新規ファイル",
    newFileNamePlaceholder: "ファイル名 または name.ext",
    newFileFormat: "形式",
    newFileCreate: "作成",
    newFileCancel: "キャンセル",
    newFileManualHint: "拡張子を入力すると形式選択を上書きします",
    newFolderTitle: "新規フォルダ",
    newFolderNamePlaceholder: "フォルダ名",
    settingsTitle: "環境設定",
    settingsBack: "戻る",
    settingsAppearance: "外観",
    settingsTheme: "テーマ",
    settingsAccent: "アクセント",
    settingsFontSize: "文字サイズ",
    fontSizeSmall: "小",
    fontSizeNormal: "標準",
    fontSizeLarge: "大",
    settingsCursor: "カーソル",
    cursorAterves: "Aterves",
    cursorAtervesLarge: "Aterves (大)",
    cursorSystem: "システム",
    settingsLanguage: "言語",
    settingsBilingual: "日英併記ラベル",
    settingsBilingualDesc: "セクション見出しに補助ラベルを表示する",
    settingsWorkspace: "ワークスペース",
    settingsChangeFolder: "監視フォルダを開く...",
    settingsMediaTools: "メディアツール",
    onboardingEdition: "第01号 — ワークスペース初期化",
    onboardingHeading: "監視するフォルダを選択してください。",
    onboardingSubtitle:
      "Atervesはディスク上のファイルを変更せず、タグ・覚書・テンプレート・メディア解析情報をローカルのSQLite台帳に静かに記録します。",
    onboardingCta: "監視フォルダを開く",
    onboardingSecondary: "プレビュー領域へ進む",
    onboardingNote: "対象フォルダに隠しファイルは作成しません。データベースはAppDataに保存されます。",
    onboardingStep1: "01 // フォルダ監視",
    onboardingStep2: "02 // SQLITE 台帳",
    onboardingStep3: "03 // 小規模モジュール",
    youtubeTitle: "YouTube",
    youtubeEmpty: "埋め込み動画はまだありません。",
    youtubePasteHint: "YouTube URLをコピーして Ctrl+V で埋め込みまたはダウンロード",
    youtubeAddUrl: "URLを追加",
    youtubeTitlePlaceholder: "タイトル（任意）...",
    youtubeEmbedAction: "埋め込む",
    youtubeRemove: "削除",
    clipTextTitle: "新規ファイルとして貼付",
    clipImageTitle: "画像を貼付",
    clipUrlTitle: "URLを貼付",
    clipYoutubeTitle: "YouTubeリンクを検出",
    clipYoutubeFormat: "yt-dlp 形式",
    clipDownloadYtdlp: "ダウンロード (yt-dlp)",
    clipImageFromUrl: "URLから画像をダウンロード",
    clipImageFromClipboard: "クリップボードから画像を保存",
    clipDownloadImage: "画像をダウンロード",
    clipAddImage: "画像を追加",
    clipUrlFetchRaw: "リンク先を取得保存",
    clipUrlSaveText: "URLをファイルに保存",
    paletteTitle: "コマンドパレット",
    palettePlaceholder: "コマンド・フォルダ・ワークスペース・ファイルを検索...",
    paletteEmpty: "一致するコマンドや項目がありません。",
    paletteSectionRecent: "最近の操作",
    paletteSectionSelection: "選択中の項目",
    paletteSectionCommands: "コマンド",
    paletteSectionNavigation: "移動・切替",
    paletteSectionFiles: "このフォルダのファイル",
    paletteSectionAppearance: "外観・表示",
    paletteToggleInspector: "詳細パネルを表示/非表示",
    paletteRefreshWorkspace: "ワークスペースを再読み込み",
    paletteParentFolder: "上のフォルダへ移動",
    paletteWorkspaceRoot: "ワークスペースのルートへ移動",
    paletteAddWorkspace: "監視フォルダを追加...",
    paletteOpenSettings: "環境設定を開く",
    paletteBackToWorkspace: "ワークスペースに戻る",
    paletteSwitchWorkspace: "ワークスペース切替",
    paletteJumpFolder: "フォルダ",
    paletteOpenExplorer: "エクスプローラーを表示",
    moodboardTitle: "ムードボード",
    moodboardNew: "新規ムードボード",
    moodboardEmptyBoards: "ムードボードはまだありません。",
    moodboardEmptyCanvas: "ファイルをドロップ、貼付 (Ctrl+V)、ダブルクリックでテキスト追加、または下のツールバーを使用",
    moodboardAddNote: "付箋メモ追加",
    moodboardAddText: "テキスト追加",
    moodboardUpload: "アップロード",
    moodboardResetView: "全体を表示",
    moodboardRename: "ボード名を変更",
    moodboardDeleteBoard: "ボードを削除",
    moodboardDeleteConfirm: "すべての項目を灰皿へ移動？",
    moodboardNotePlaceholder: "メモを書く...",
    moodboardNoteTitlePlaceholder: "タイトル",
    moodboardTextPlaceholder: "テキストを入力...",
    moodboardDropHint: "キャンバスにドロップして配置",
    moodboardToolSelect: "選択",
    moodboardToolHand: "移動",
    moodboardToolText: "テキスト",
    moodboardToolNote: "付箋メモ",
    moodboardToolPen: "ペン",
    moodboardToolMarker: "マーカー",
    moodboardToolEraser: "消しゴム",
    moodboardToolShape: "図形",
    moodboardUndo: "元に戻す",
    moodboardRedo: "やり直す",
    moodboardSnapGrid: "グリッド吸着",
    moodboardDuplicate: "複製",
    moodboardBringFront: "最前面へ",
    moodboardSendBack: "最背面へ",
    moodboardLock: "ロック",
    moodboardUnlock: "ロック解除",
    moodboardDeleteItems: "灰皿へ移動",
    moodboardSelectAll: "すべて選択",
    moodboardSelectedCount: "件選択中",
    moodboardTextHint: "クリックしてテキストを配置",
    moodboardNoteHint: "クリックして付箋メモを配置",
    moodboardEraserHint: "線をなぞって消去",
    quickActionsTitle: "クイック操作",
    quickActionsEmptyHint: "ファイルを選択すると詳細を表示します。ここから素早く操作できます。",
    notesTitle: "ノート",
    notesNew: "新規ノート",
    notesQuickAdd: "クイックノート",
    notesQuickAddDesc: "思いつきやメモを素早く記録",
    notesOpenDesc: "ワークスペースのノートを開く",
    notesSearchPlaceholder: "ノートを検索...",
    notesTitlePlaceholder: "タイトル（任意）...",
    notesBodyPlaceholder: "Markdown で記述...",
    notesEmpty: "このワークスペースにはまだノートがありません。",
    notesPasteHint: "Alt+N でクイックノート、または Ctrl+V でテキストを貼り付け",
    notesPin: "ピン留め",
    notesUnpin: "ピン解除",
    notesDelete: "削除",
    notesExportMd: ".md 書出",
    notesSaved: "保存済",
    notesSaveAction: "ノートを保存",
    clipSaveQuickNote: "クイックノート",
    quickActionNewFileDesc: "新規ファイルを作成",
    quickActionNewFolderDesc: "新規フォルダを作成",
    aiTitle: "AIチャット",
    aiNewChat: "新規チャット",
    aiSearchPlaceholder: "チャットを検索...",
    aiEmptyThreads: "チャットはまだありません。",
    aiWelcomeTitle: "スタジオAIアシスタント",
    aiWelcomeHint:
      "ローカルのOllamaやOpenAI互換APIと対話できます。ファイルや画像の添付、Top-K・コンテキスト長・温度の調整、ノート保存に対応しています。",
    aiInputPlaceholder: "メッセージを入力… (Enter で送信、Shift+Enter で改行)",
    aiQuickActionLabel: "AIチャット",
    aiQuickActionDesc: "OllamaやOpenAI互換モデルと対話",
    calcTitle: "電卓",
    calcQuickTitle: "クイック電卓",
    calcQuickDesc: "フローティング電卓・高度な数式シート",
    calcOpenFullPage: "電卓ページを開く (Alt+Shift+C)",
    calcHistory: "履歴",
    calcHistoryEmpty: "計算履歴はまだありません。",
    calcNewSheet: "新規シート",
    calcModeScratchpad: "計算メモ",
    calcModeScientific: "関数電卓",
    calcModeGraph: "グラフ",
    calcModeTools: "変換・進数",
    homeTitle: "ホーム",
    homeTimeWeather: "時刻・気象",
    homeCurrency: "為替相場",
    homeQuickLaunch: "クイック起動",
    homeOpenWorkspace: "ワークスペースを開く",
    paletteOpenHome: "ホーム概観を表示",
    ctxBatchRename: "一括リネーム...",
    batchRenameTitle: "一括リネーム",
    ctxLogAsExpense: "領収書として出納帳へ記録...",
    globalSearchTitle: "横断検索",
    globalSearchDesc: "ファイル・ノート・画廊・YouTube・出納帳を一括検索",
    globalSearchPlaceholder: "ファイル・本文・タグ・ノート・画廊・YouTube・出納帳を検索…",
    focusTitle: "集中タイマー",
    focusQuickTitle: "集中タイマー",
    focusQuickDesc: "フローティング・ポモドーロ＆作業記録",
    expensesTitle: "出納帳",
    expensesQuickTitle: "出納帳",
    expensesQuickDesc: "収支管理・多通貨為替・予算・領収書紐付け",
    notificationsTitle: "通知ログ",
    notificationsEmpty: "該当する通知はありません。",
    notificationsMarkAllRead: "すべて既読",
    notificationsClearAll: "すべて削除",
    notificationsClearRead: "既読を削除",
    notificationsCopyErrors: "エラーログをコピー",
    notificationsSearchPlaceholder: "タイトル・ファイル・ソース・エラー詳細で絞り込み…",
  },
};

export function getSubLabel(
  key: keyof Dictionary,
  locale: Locale,
  bilingual: boolean
): string | null {
  if (!bilingual) return null;
  const other: Locale = locale === "en" ? "ja" : "en";
  return dictionaries[other][key];
}
