# Aterves — Modular Architecture

## Philosophy: Small Core, Tiny Modules
To keep Aterves easy to extend over time, the **Core** only provides shared infrastructure, hooks, and UI slots. User-facing features are implemented as isolated, self-registering **Modules**.

```
aterves/
├── docs/                  # Project & design documentation
├── src/                   # React + TypeScript + Tailwind frontend
│   ├── core/              # Shell, Module Registry, Plugin SDK, Hooks, IPC, Theme, i18n
│   │   ├── __tests__/     # Automated registry & surface contract tests (bun test)
│   │   ├── components/    # Shell chrome (TitleBar, Sidebar, InspectorPane, ContextMenu, StatusBar)
│   │   │   └── settings/  # Settings pages (Appearance, Workspaces, Tools, AI, Modules, Shortcuts)
│   │   ├── hooks/         # Core shell hooks (usePreferences, useWorkspace, useBackgroundJobs, useDragAndDrop)
│   │   ├── notifications/ # Centralized toast & persistent error log store/API
│   │   ├── ui/            # Shared UI primitives (Modal, Button, Input, Dropdown, Checkbox, Slider)
│   │   ├── formatting.ts  # Date/size/number formatting helpers
│   │   ├── pluginIcons.ts # Icon resolver for plugin tabs & sidebar entries
│   │   ├── pluginLoader.ts# External plugin loader & data management IPC wrappers
│   │   ├── pluginSdk.ts   # window.__ATERVES_SDK__ runtime API (storage, files, SQLite, dialogs, events)
│   │   ├── regional.ts    # Cities, currencies & regional presets
│   │   ├── registry.ts    # Dynamic module registry & action/slot/editor/shortcut dispatchers
│   │   ├── theme.ts       # Theme palettes, accents, font sizes, cursor & JP UI style variants
│   │   └── types.ts       # AtervesModule & ModuleRuntimeContext contracts
│   └── modules/           # Self-contained frontend modules (PLG.01 – PLG.36)
│       ├── index.ts       # Single manifest calling registerBuiltinModules()
│       ├── ai/            # PLG.13 AI Chat & Studio Tools
│       ├── archive/       # PLG.23 Archive Inspector & Zipper
│       ├── ashtray/       # PLG.05 Ashtray Soft-Delete
│       ├── audio-player/  # PLG.17 Audio Player & Mini-Deck
│       ├── bookmarks/     # PLG.28 Reference Bookmarks & Clippings
│       ├── calculator/    # PLG.16 Quick & Full Studio Calculator
│       ├── compare/       # PLG.22 Side-by-Side Text & Image Diff
│       ├── csv-editor/    # PLG.07 CSV/TSV Table Editor
│       ├── devtools/      # PLG.29 Dev & Creator Utility Belt
│       ├── docx-viewer/   # PLG.34 Read-Only DOCX Viewer
│       ├── downloads/     # PLG.15 Shared Downloads Inbox
│       ├── expenses/      # PLG.20 Expense Ledger & Wallets
│       ├── explorer/      # PLG.01 Explorer & Batch Rename
│       ├── focus/         # PLG.19 Focus Timer & Session Log
│       ├── git/           # PLG.26 Lightweight Git Integration
│       ├── global-search/ # PLG.18 Unified Cross-Workspace Search
│       ├── home/          # Editorial Home Overview
│       ├── image-editor/  # PLG.08 Image Editor & Palette Extractor
│       ├── library/       # PLG.30 Shared Library & OS Intake
│       ├── media/         # PLG.09 FFmpeg Media & Image Studio
│       ├── metadata/      # PLG.03 SQLite Metadata DB
│       ├── moodboard/     # PLG.11 Infinite Spatial Moodboard
│       ├── notes/         # PLG.10 Notes & Multi-Sticky Windows
│       ├── package-runner/# PLG.36 Package Runner (npm / pnpm / yarn / bun)
│       ├── pdf-reader/    # PLG.21 Inline PDF Reader & Extract/Merge
│       ├── preferences/   # Preferences IPC
│       ├── quick-create/  # PLG.02 Boilerplate File & Folder Create
│       ├── smart-clipboard/# PLG.04 Smart Clipboard & Clipboard History
│       ├── storage/       # PLG.25 Storage & SHA-256 Duplicate Inspector
│       ├── swatches/      # PLG.27 Color & Token Swatch Vault
│       ├── tasks/         # PLG.24 Workspace Tasks / Kanban & TODO.md Sync
│       ├── text-editor/   # PLG.06 CodeMirror 6 & Markdown Live Preview
│       ├── this-pc/       # PLG.32 Local Drives & System File Browser
│       ├── vault/         # PLG.31 Zero-Knowledge E2EE Vault
│       ├── video-player/  # PLG.14 Inline Video Player
│       ├── vpn/           # PLG.33 WireGuard VPN Controller (see docs/vpn.md)
│       ├── waifu2x/       # PLG.35 Waifu2x Image Upscaler & Denoiser
│       ├── workspaces/    # Workspaces & Portable Backup/Restore
│       └── youtube/       # PLG.12 Embedded YouTube & yt-dlp
└── src-tauri/             # Rust backend
    └── src/
        ├── core/          # App state, SQLite DB, module_db, plugin_host, file_identity, FS ops, watcher, binaries
        └── modules/       # Matching Rust commands/services per module (incl. backup, clipboard_history, docx, notifications)
```

## Core Primitives
1. **Filesystem & Watcher (`src-tauri/src/core/fs_ops.rs`, `watcher.rs`)**
   - Fast directory traversal, file metadata reading, and live change events via `notify`.
2. **SQLite Database (`src-tauri/src/core/db.rs`, `module_db.rs`)**
   - Stored inside the portable Aterves Root at `<AtervesRoot>/.aterves/aterves.db` so watched workspaces stay clean and the entire Aterves setup can be moved or backed up easily.
   - Vault and plugins using isolated storage maintain dedicated databases at `<AtervesRoot>/.aterves/plugin_data/<plugin-id>/plugin.db`.
   - Tracks workspaces, file metadata, cached `ffprobe` stats, ashtray entries, preferences, and plugin KV (`plugin_kv`).
3. **Background Job Events (`src/core/hooks/useBackgroundJobs.ts`)**
   - Streams progress/status events (`aterves://job-progress`) from long-lived Rust tasks (FFmpeg, image processing, future Local AI) to the StatusBar.
4. **Module Registry (`src/core/registry.ts`)**
   - Central registration point where each module declares its UI surfaces and actions without modifying core shell components.
   - All 20 `core: true` modules are always on; all 16 optional built-in plugins start **disabled** on first install (hydrated from `getOptionalModuleIds()` when `disabledPlugins` is absent).

## Module Extension Points (`AtervesModule`)
Each module in `src/modules/<feature>/index.tsx` can implement any combination of these hooks:

| Extension Point | Purpose | Example |
| :--- | :--- | :--- |
| `sidebar` + `tab` + `renderPane` | Dynamic Sidebar entry, full-page tab view, and automatic Command Palette `Open <Plugin>` entry | `vault`, `vpn`, `calculator`, `focus` |
| `titleBarActions` | Dynamic TitleBar buttons rendered only while enabled | `focus` (`Alt+P`), `calculator` (`Alt+C`) |
| `statusBarItems` | Dynamic left/right StatusBar pills rendered only while enabled | `vpn`, `vault`, `focus` |
| `contextActions` | Right-click menu items filtered by target, file category, or extension | `Compress video...` (`.mp4`/`.mkv`), `Move to Vault` |
| `quickActions` | Quick Action entries when no file is selected | `open-quick-calculator`, `open-quick-focus` |
| `onAction(action, item, ctx)` | Executes actions owned by the module | Run FFmpeg job, open modal, apply quick tag |
| `canEdit(item)` + `renderEditor(props)` | Provides an inline editor pane for matching files | `TextEditorPane` (`code`/`text`), `ImageEditorPane` (`image`) |
| `hideInspectorWhenEditing` | Optionally hides the right-hand Inspector while the editor is open | `true` for `image-editor` |
| `renderModal(ctx)` | Renders module-owned modals triggered via `ctx.openModal(id, payload)` | `MediaStudioModal`, `VaultMoveUnlockModal` |
| `onKeyDown(e, inInput, ctx)` | Handles global keyboard shortcuts owned by the module | `Ctrl+N` (`quick-create`), `Alt+V` (`vpn`) |
| `onActivate(ctx)` / `onDeactivate()` | Lifecycle hooks fired when toggled on/off | Start/stop listeners, clean up state |

See [docs/plugins.md](./plugins.md) for external plugin authoring and `window.__ATERVES_SDK__`.

## How to Add a New Feature Module
1. **Frontend**: Create `src/modules/<my-feature>/`:
   - `api.ts` — typed `tauriInvoke` wrappers (if calling Rust).
   - UI components / pure helper functions.
   - `index.tsx` — export `myFeatureModule: AtervesModule`.
2. **Register**: Add `myFeatureModule` to `registerBuiltinModules()` in `src/modules/index.ts`.
3. **Backend (optional)**: Create `src-tauri/src/modules/<my_feature>/mod.rs`, export it in `src-tauri/src/modules/mod.rs`, and add its `#[tauri::command]` functions to `tauri::generate_handler!` in `src-tauri/src/lib.rs`.

## Binary Resolution (External Tools)
- `src-tauri/src/core/binaries.rs` resolves external tools (`ffmpeg`, `ffprobe`, `yt-dlp`, `waifu2x-ncnn-vulkan`) in order:
  1. User-configured path in Settings (`ToolsPage.tsx`)
  2. System `PATH`
  3. *(Future)* Bundled Tauri sidecar fallback
- For `waifu2x-ncnn-vulkan`, `detect_waifu2x_models()` also scans the executable's directory for `models-cunet`, `models-upconv_7_anime_style_art_rgb`, and `models-upconv_7_photo`.
