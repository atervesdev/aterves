# Aterves — アテルヴェス

> **A quiet, plugin-based desktop workspace for developers and creators.**  
> Built with **Tauri v2 (Rust)**, **React 19**, **TypeScript**, and **Tailwind CSS v4**.

[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

[Introduction (English)](introduction_en.md) · [紹介 (日本語)](introduction_ja.md) · [Plugin Authoring Guide](docs/plugins.md) · [Architecture](docs/architecture.md)

---

## Overview

**Aterves** is a Windows-first, local-first desktop workspace manager and creative studio. It sits cleanly on top of your real local folders without lock-in—combining fast file exploration, cross-workspace Shared Library buckets, local drives access, rich SQLite metadata, inline editors, media transcoding, visual moodboards, notes, E2EE vault, WireGuard VPN control, and local AI in one calm, keyboard-first environment.

### Core + Plugin Architecture

Aterves separates **Core** infrastructure from **Plugins**:

- **Core (Always On)**: Explorer, Quick-Create, Metadata DB, Smart Clipboard, Ashtray (soft-delete), Global Search (`Ctrl+Shift+F`), Shared Library, This PC, Command Palette (`Ctrl+K`), Split-Pane Tabs, and Centralized Notifications.
- **Built-in Optional Plugins**: Toggleable at runtime in **Settings → Plugins**:
  - *Workspace & Security*: Archive Inspector, Storage & Duplicate Inspector, Git Integration, Zero-Knowledge E2EE Vault (`Argon2id` + `XChaCha20-Poly1305`)
  - *Editors & Media*: CodeMirror 6 Text/Markdown Editor, CSV Editor, Image Editor, FFmpeg Media Studio, Video Player, Audio Player + Mini-Deck, PDF Reader, Compare/Diff, DOCX Viewer
  - *Studio Tools*: Notes + Sticky Windows, Spatial Moodboard, Embedded YouTube (`yt-dlp`), Local/OpenAI-Compatible AI Chat, Downloads Inbox, Dual-Mode Calculator, Focus Timer, Expense Ledger, Tasks/Kanban, Swatch Vault, Bookmarks, Dev Utility Belt, WireGuard VPN Controller
- **External User Plugins**: Install custom plugins (`.aterves-plugin` / `.zip` packages or folders) into `<AtervesRoot>/.aterves/plugins/` with permission consent (`storage:kv`, `fs:workspace-read`, `fs:workspace-write`) and crash-isolated `PluginErrorBoundary` wrappers. See [docs/plugins.md](docs/plugins.md).

---

## Tech Stack

- **Shell & Backend**: Tauri v2, Rust, `rusqlite` (bundled SQLite), `notify`, `tokio`, `reqwest`, `argon2`, `chacha20poly1305`, `windows-sys`
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Vite, CodeMirror 6, PDF.js, `docx-preview`, Lucide Icons
- **Package Manager**: Bun

---

## Getting Started

### Prerequisites
- [Bun](https://bun.sh/)
- [Rust toolchain](https://rustup.rs/) & Tauri v2 Windows prerequisites (WebView2 / MSVC Build Tools)
- *(Optional)* `ffmpeg` / `ffprobe`, `yt-dlp`, [WireGuard for Windows](https://www.wireguard.com/install/), [Ollama](https://ollama.com/)

### Development
```bash
bun install
bun run tauri dev
```

### Production Build
```bash
bun run tauri build
```

---

## Author & License

- **Author**: **Kur Zagin** — [@kurzagin](https://github.com/kurzagin)
- **License**: Licensed under the [Apache License, Version 2.0](LICENSE).
