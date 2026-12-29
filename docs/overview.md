# Aterves — Project Overview

## Vision & Goal
**Aterves** is a modular, Windows-first workspace manager and rich file explorer tailored to developer and creator workflows.

Instead of being a monolithic file manager, Aterves is designed around **tiny, independent modules** plugged into a lightweight core—making it effortless to add new workflows over time (file templates, metadata, FFmpeg media tools, local AI, etc.) without tangling existing features.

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
| **Database** | SQLite inside portable `<AtervesRoot>/.aterves/aterves.db` (plus isolated `.aterves/plugin_data/<id>/plugin.db` for Vault & plugins) |
| **Media & External Tools** | `ffmpeg` / `ffprobe`, `yt-dlp`, `waifu2x-ncnn-vulkan` (auto-detected from `PATH`, with configurable path override; sidecar-ready later) |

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

### Stage 6+ — Studio & Power-User Modules *(Completed: `PLG.06` – `PLG.36`)*
- **Local AI (`PLG.13`)**: Ollama & OpenAI-compatible chat with streaming, vision, auto-tagging, and studio tool calling
- **Inline Editors & Media (`PLG.06`–`PLG.09`, `PLG.14`, `PLG.17`, `PLG.21`–`PLG.22`, `PLG.34`–`PLG.35`)**: CodeMirror 6 + Markdown Live Preview, CSV Editor, Image Editor, FFmpeg Studio, Waifu2x Upscaler, Video Player, Audio Player + Mini-Deck, PDF Reader (with text search, extract & merge), Side-by-Side Text/Image Compare, and read-only DOCX Viewer
- **Workspace Power Tools (`PLG.01`, `PLG.04`, `PLG.18`, `PLG.23`, `PLG.25`–`PLG.26`, `PLG.36`)**: Batch Rename, Clipboard History, Unified Global Search, Archive Inspector & Zipper, Storage & SHA-256 Duplicate Inspector, Lightweight Git Integration, Package Runner, and Portable Metadata Backup/Restore
- **Creative Studio Suite (`PLG.10`–`PLG.12`, `PLG.15`–`PLG.16`, `PLG.19`–`PLG.20`, `PLG.24`, `PLG.27`–`PLG.29`)**: Notes + Floating Stickies, Moodboard, Embedded YouTube, Downloads Inbox, Calculator, Focus Timer, Expense Ledger with Wallets, Tasks/Kanban + `TODO.md` Sync, Color Swatch Vault, Reference Bookmarks & Web Clippings, and Offline Dev Utility Belt
- **System & Security Modules (`PLG.30`–`PLG.33`)**: Shared Library + OS Intake (`PLG.30`), E2EE Vault with password import/export (`PLG.31`), This PC / Local Drives (`PLG.32`), and WireGuard VPN Controller (`PLG.33` — see [vpn.md](./vpn.md) for current status and items not yet implemented)
- **Plugin System & Onboarding**: The 20 `core: true` modules (Explorer, Quick-Create, Metadata, Smart Clipboard, Ashtray, Global Search, Shared Library, This PC, Archive Inspector, Text/CSV/Image/Video/Audio/PDF/DOCX viewers & editors, Notes, Moodboard, AI Chat, and Downloads) are always enabled. The 2 native Tier-3 security/network plugins (`vault`, `vpn`) remain optional built-ins inside `aterves`. The 16 official studio/dev/media plugins (`storage`, `git`, `package-runner`, `media`, `waifu2x`, `compare`, `youtube`, `calculator`, `focus`, `expenses`, `tasks`, `swatches`, `bookmarks`, `devtools`, `rss`, `torrent`) live in `atervesdev/plugins` as Ed25519-signed packages installed via **Settings → Plugins → Catalog**. External plugins are supported via `window.__ATERVES_SDK__` (see [plugins.md](./plugins.md)).

## Not Yet Implemented (Backlog)
- **Bundled Tauri Sidecars:** Automatic bundled fallback binaries for `ffmpeg` / `ffprobe` / `yt-dlp` / `waifu2x-ncnn-vulkan` (currently resolved via user-configured path or system `PATH`).
- **VPN (`PLG.33`) Follow-ups:** See [docs/vpn.md](./vpn.md) for the full list of unimplemented VPN items (server/OCI provisioning, Vault-encrypted `.conf` storage, kill switch, DNS/IPv6 leak test, `wireproxy`/`sing-box`/Tailscale backends, split-tunnel UI, QR export, auto-connect, Settings → Tools row, Home widget, and Linux/macOS support).

## Resolved Decisions
- [x] **UI Design & Visual Style** — *Tokyo Indie Zine × Quiet Speakeasy × Monospace Craft* with 4 palettes (default: **Vesper Basalt** + **Celadon**), 4 Japanese UI styles, and 3 font scales (see `docs/design-system.md`)
- [x] **Layout & Navigation Ergonomics** — Multi-tab Navigation, collapsible Sidebar, Command Palette (`Ctrl+K`), Unified Global Search (`Ctrl+Shift+F`), Editorial Home Overview
- [x] **Database Schema** — Portable SQLite inside `<AtervesRoot>/.aterves/aterves.db` (isolated `.aterves/plugin_data/<id>/plugin.db` for plugins & Vault) with portable export/import & backup/restore
