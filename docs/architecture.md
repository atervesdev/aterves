# Atelier — Modular Architecture

## Philosophy: Small Core, Tiny Modules
To keep Atelier easy to extend over time, the **Core** only provides shared infrastructure, hooks, and UI slots. User-facing features are implemented as isolated, self-registering **Modules**.

```
atelier/
├── docs/                  # Project & design documentation
├── src/                   # React + TypeScript + Tailwind frontend
│   ├── core/              # Shell, Module Registry, Hooks, IPC bindings, Theme, i18n
│   │   ├── components/    # Shell chrome (TitleBar, Sidebar, InspectorPane, ContextMenu, StatusBar)
│   │   ├── hooks/         # Core shell hooks (usePreferences, useWorkspace, useBackgroundJobs, useDragAndDrop)
│   │   ├── registry.ts    # Dynamic module registry & action/editor/shortcut dispatchers
│   │   └── types.ts       # AtelierModule & ModuleRuntimeContext contracts
│   └── modules/           # Self-contained frontend modules
│       ├── index.ts       # Single manifest calling registerBuiltinModules()
│       ├── ashtray/
│       ├── explorer/
│       ├── image-editor/
│       ├── media/
│       ├── metadata/
│       ├── preferences/
│       ├── quick-create/
│       ├── text-editor/
│       └── workspaces/
└── src-tauri/             # Rust backend
    └── src/
        ├── core/          # App state, SQLite DB, FS ops, FS watcher, Binary resolver
        └── modules/       # Matching Rust commands/services per module
            ├── ashtray/
            ├── explorer/
            ├── image_editor/
            ├── media/
            ├── metadata/
            ├── preferences/
            ├── quick_create/
            ├── text_editor/
            └── workspaces/
```

## Core Primitives
1. **Filesystem & Watcher (`src-tauri/src/core/fs_ops.rs`, `watcher.rs`)**
   - Fast directory traversal, file metadata reading, and live change events via `notify`.
2. **SQLite Database (`src-tauri/src/core/db.rs`)**
   - Stored in local AppData (`%LOCALAPPDATA%`) so watched folders are never polluted with hidden files.
   - Tracks workspaces, file metadata, cached `ffprobe` stats, ashtray entries, and preferences.
3. **Background Job Events (`src/core/hooks/useBackgroundJobs.ts`)**
   - Streams progress/status events (`atelier://job-progress`) from long-lived Rust tasks (FFmpeg, image processing, future Local AI) to the StatusBar.
4. **Module Registry (`src/core/registry.ts`)**
   - Central registration point where each module declares what it contributes without modifying `App.tsx`.

## Module Extension Points (`AtelierModule`)
Each module in `src/modules/<feature>/index.tsx` can implement any combination of these hooks:

| Extension Point | Purpose | Example |
| :--- | :--- | :--- |
| `contextActions` | Right-click menu items filtered by target, file category, or extension | `Compress video...` (`.mp4`/`.mkv`), `New file` |
| `onAction(action, item, ctx)` | Executes actions owned by the module | Run FFmpeg job, open modal, apply quick tag |
| `canEdit(item)` + `renderEditor(props)` | Provides an inline editor pane for matching files | `TextEditorPane` (`code`/`text`), `ImageEditorPane` (`image`) |
| `hideInspectorWhenEditing` | Optionally hides the right-hand Inspector while the editor is open | `true` for `image-editor` |
| `renderModal(ctx)` | Renders module-owned modals triggered via `ctx.openModal(id, payload)` | `MediaStudioModal`, `NewFileModal`, `RenameModal` |
| `onKeyDown(e, inInput, ctx)` | Handles global keyboard shortcuts owned by the module | `Ctrl+N` (`quick-create`), `F2` (`explorer`), `Del` (`ashtray`) |

## How to Add a New Feature Module
1. **Frontend**: Create `src/modules/<my-feature>/`:
   - `api.ts` — typed `tauriInvoke` wrappers (if calling Rust).
   - UI components / pure helper functions.
   - `index.tsx` — export `myFeatureModule: AtelierModule`.
2. **Register**: Add `myFeatureModule` to `registerBuiltinModules()` in `src/modules/index.ts`.
3. **Backend (optional)**: Create `src-tauri/src/modules/<my_feature>/mod.rs`, export it in `src-tauri/src/modules/mod.rs`, and add its `#[tauri::command]` functions to `tauri::generate_handler!` in `src-tauri/src/lib.rs`.

## Binary Resolution (FFmpeg & Future Tools)
- `core/binaries` resolves external tools (`ffmpeg`, `ffprobe`) in order:
  1. User-configured path in Settings
  2. System `PATH`
  3. *(Future)* Bundled Tauri sidecar fallback
