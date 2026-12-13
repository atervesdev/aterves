# Atelier — Modular Architecture

## Philosophy: Small Core, Tiny Modules
To keep Atelier easy to extend over time, the **Core** only provides shared infrastructure and UI slots. User-facing features are implemented as isolated **Modules**.

```
atelier/
├── docs/                  # Project & design documentation
├── src/                   # React + TypeScript + Tailwind frontend
│   ├── core/              # Shell, Module Registry, IPC bindings, Job UI, Theme
│   └── modules/           # Self-contained frontend modules
│       ├── explorer/
│       ├── quick-create/
│       ├── metadata/
│       └── media-ffmpeg/
└── src-tauri/             # Rust backend
    └── src/
        ├── core/          # App state, SQLite DB, FS watcher, Job Queue, Binary resolver
        └── modules/       # Matching Rust commands/services per module
            ├── explorer/
            ├── quick-create/
            ├── metadata/
            └── media-ffmpeg/
```

## Core Primitives
1. **Filesystem & Watcher (`core/fs`)**
   - Fast directory traversal, file metadata reading, and live change events via `notify`.
2. **SQLite Database (`core/db`)**
   - Stored in local AppData (`%LOCALAPPDATA%`) so watched folders are never polluted with hidden files.
   - Tracks workspaces, file metadata, cached `ffprobe` stats, and namespaced per-module data.
3. **Background Job Queue (`core/jobs`)**
   - Runs long-lived tasks (FFmpeg compression/conversion, future Local AI indexing/inference) off the UI thread and streams progress/status events to the frontend.
4. **Module Registry (`core/registry`)**
   - Central registration point where each module declares what it contributes to the app without modifying core components.

## Module Extension Points
Each module can register into any combination of these hooks:

| Extension Point | Purpose | Example |
| :--- | :--- | :--- |
| **Sidebar Items** | Navigation entries or virtual views | Workspaces, Tags, Media Inbox |
| **Context Menu Actions** | Right-click actions filtered by file type/extension | `Compress video...` (`.mp4`/`.mkv`), `New Python file` (folder) |
| **Inspector Panels** | Details/widgets shown for the selected file or folder | Media specs (`ffprobe`), Tags & Notes editor |
| **Toolbar / Command Actions** | Global or view-level shortcuts and commands | Quick-create modal, Workspace switcher |
| **Background Jobs** | Long-running Rust tasks with progress reporting | FFmpeg transcode, Local AI tagging |

## Binary Resolution (FFmpeg & Future Tools)
- `core/binaries` resolves external tools (`ffmpeg`, `ffprobe`) in order:
  1. User-configured path in Settings
  2. System `PATH`
  3. *(Future)* Bundled Tauri sidecar fallback
- This keeps development lightweight while remaining distribution-ready.
