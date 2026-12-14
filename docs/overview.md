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

### Stage 6+ — Studio & Power-User Modules *(Completed: `MOD.06` – `MOD.29`)*
- **Local AI (`MOD.13`)**: Ollama & OpenAI-compatible chat with streaming, vision, auto-tagging, and studio tool calling
- **Inline Editors & Media (`MOD.06`–`MOD.09`, `MOD.14`, `MOD.17`, `MOD.21`–`MOD.22`)**: CodeMirror 6 + Markdown Live Preview, CSV Editor, Image Editor, FFmpeg Studio, Video Player, Audio Player + Mini-Deck, PDF Reader (with text search, extract & merge), Side-by-Side Text/Image Compare
- **Workspace Power Tools (`MOD.01`, `MOD.04`, `MOD.18`, `MOD.23`, `MOD.25`–`MOD.26`)**: Batch Rename, Clipboard History, Unified Global Search, Archive Inspector & Zipper, Storage & SHA-256 Duplicate Inspector, Lightweight Git Integration, Split-Pane Tabs, and Portable Metadata Backup/Restore
- **Creative Studio Suite (`MOD.10`–`MOD.12`, `MOD.15`–`MOD.16`, `MOD.19`–`MOD.20`, `MOD.24`, `MOD.27`–`MOD.29`)**: Notes + Floating Stickies, Moodboard, Embedded YouTube, Downloads Inbox, Calculator, Focus Timer, Expense Ledger with Wallets, Tasks/Kanban + `TODO.md` Sync, Color Swatch Vault, Reference Bookmarks & Web Clippings, and Offline Dev Utility Belt
- **System & Security Modules (`MOD.30`–`MOD.33`)**: Shared Library + OS Intake (`MOD.30`), E2EE Vault (`MOD.31`), This PC / Local Drives (`MOD.32`), and WireGuard VPN Controller (`MOD.33` — see [vpn.md](./vpn.md) for current status and items not yet implemented)

## Not Yet Implemented (Backlog)
- **Bundled Tauri Sidecars:** Automatic bundled fallback binaries for `ffmpeg` / `ffprobe` / `yt-dlp` (currently resolved via user-configured path or system `PATH`).
- **VPN (`MOD.33`) Follow-ups:** See [docs/vpn.md](./vpn.md) for the full list of unimplemented VPN items (server/OCI provisioning, Vault-encrypted `.conf` storage, kill switch, DNS/IPv6 leak test, `wireproxy`/`sing-box`/Tailscale backends, split-tunnel UI, QR export, auto-connect, Settings → Tools row, Home widget, and Linux/macOS support).

## Resolved Decisions
- [x] **UI Design & Visual Style** — *Tokyo Indie Zine × Quiet Speakeasy × Monospace Craft* (see `docs/design-system.md`)
- [x] **Layout & Navigation Ergonomics** — Multi-tab + Split-Pane Tabs, collapsible Sidebar, Command Palette (`Ctrl+K`), Unified Global Search (`Ctrl+Shift+F`), Editorial Home Overview
- [x] **Database Schema** — Local SQLite in `%LOCALAPPDATA%` with portable `.atelier.json` / `.zip` export & import
