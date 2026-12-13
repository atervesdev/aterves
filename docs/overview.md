# Atelier — Project Overview

## Vision & Goal
**Atelier** is a modular, Windows-first workspace manager and rich file explorer tailored to developer and creator workflows.

Instead of being a monolithic file manager, Atelier is designed around **tiny, independent modules** plugged into a lightweight core—making it effortless to add new workflows over time (file templates, metadata, FFmpeg media tools, local AI, etc.) without tangling existing features.

## Core Principles
1. **Tiny-Module Architecture:** Every feature lives in its own isolated module with clear extension points so new capabilities can be added, disabled, or replaced cleanly.
2. **Real Files + Rich Metadata (Hybrid Model):** Standard Windows folders remain the source of truth (no lock-in; works seamlessly alongside VS Code, Git, and Windows Explorer). A local SQLite database layers tags, notes, workspace config, and cached media/file info on top.
3. **Workspace-First Workflow:** Onboarding starts by picking a folder to watch, which becomes the active workspace (with support for multiple workspaces over time).
4. **Incremental Build:** Build and verify one small stage/module at a time rather than overbuilding upfront.

## Tech Stack
| Layer | Choice |
| :--- | :--- |
| **Desktop Shell & Backend** | Tauri v2 (Rust) |
| **Package Manager / Runtime** | Bun |
| **Frontend** | React + TypeScript + Tailwind CSS |
| **Database** | SQLite (stored in local AppData so watched folders stay clean) |
| **Media Processing** | FFmpeg / FFprobe (auto-detected from `PATH`, with configurable path override; sidecar-ready later) |

## Planned Feature Set & Phased Roadmap

### Stage 1 — App Shell, Module System & Onboarding
- Tauri v2 + Bun + React + TypeScript + Tailwind scaffold
- Core **Module Registry** (Context Menu, Inspector, Sidebar, Toolbar/Actions)
- Onboarding flow: *"Open a folder to watch"* → saved to SQLite
- Minimal multi-pane shell ready to host modules

### Stage 2 — Core File Explorer (`explorer`)
- Directory browsing, breadcrumbs, list/grid views
- Standard actions: open with default app, reveal in Windows Explorer, rename, delete, new folder
- Live Rust file watcher (`notify`) to stay in sync with external changes

### Stage 3 — Quick-Create (`quick-create`)
- Fast creation of text/code files (`.html`, `.css`, `.py`, `.ts`, `.md`, etc.) with starter templates
- Validates the Context Menu / Action module extension point

### Stage 4 — Metadata & Database (`metadata`)
- SQLite-backed tags, notes, color labels, favorites
- Search & filter by metadata within the workspace
- Validates Inspector Panel & DB module extension points

### Stage 5 — FFmpeg & Media Tools (`media-ffmpeg`)
- Auto-detect media properties via `ffprobe` (size, resolution, codec, duration, bitrate) with SQLite caching
- Background **Job Queue** with live progress streaming
- Context-menu actions: **Compress** (auto/target size) and **Convert to...**

### Stage 6+ — Future Modules
- **Local AI** (auto-tagging, semantic search, summarization via Ollama / `llama.cpp` / ONNX)
- Additional workflow modules as needed (e.g., Git badges, project launchers, batch rename)

## Open Decisions
- [ ] **UI Design & Visual Style** *(currently discussing)*
- [ ] Exact layout structure & navigation ergonomics
- [ ] Database schema details for workspaces & per-module metadata
