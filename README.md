# Aterves — アテルヴェス

> **A quiet, plugin-based desktop workspace for developers and creators.**  
> Built with **Tauri v2 (Rust)**, **React 19**, **TypeScript**, and **Tailwind CSS v4**.

[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

[Introduction (English)](docs/introduction_en.md) · [紹介 (日本語)](docs/introduction_ja.md) · [Plugin Authoring Guide](docs/plugins.md) · [Architecture](docs/architecture.md)

---

## Overview

**Aterves** is a Windows-first, local-first desktop workspace manager and creative studio. It sits cleanly on top of your real local folders without lock-in—combining fast file exploration, cross-workspace Shared Library buckets, local drives access, rich SQLite metadata, inline editors, media transcoding, visual moodboards, notes, E2EE vault, WireGuard VPN control, and local AI in one calm, keyboard-first environment.

### Core + Plugin Architecture

Aterves separates **Core** infrastructure from **Plugins**:

- **Core (Always On — 20 modules)**:
  - *Workspace*: Explorer, Quick-Create, Metadata DB, Smart Clipboard, Ashtray (soft-delete), Global Search (`Ctrl+Shift+F`), Shared Library, This PC, Archive Inspector
  - *Editors & Media*: CodeMirror 6 Text/Markdown Editor, CSV Editor, Image Editor, Video Player, Audio Player + Mini-Deck, PDF Reader, DOCX Viewer
  - *Studio & Shell*: Notes + Sticky Windows, Spatial Moodboard, Local/OpenAI-Compatible AI Chat, Downloads Inbox, Command Palette (`Ctrl+K`), Split-Pane Tabs, and Centralized Notifications
- **Built-in Optional Native Plugins (2 modules)**: Toggleable at runtime in **Settings → Plugins** (start disabled on first install):
  - *Security & Networking*: Zero-Knowledge E2EE Vault (`Argon2id` + `XChaCha20-Poly1305`), WireGuard VPN Controller
- **Official External Plugins (16 modules in `atervesdev/plugins`)**: Ed25519-signed `.aterves-plugin` packages that hot-install and update from **Settings → Plugins → Catalog** with zero app restart:
  - *Workspace & Media*: Storage & Duplicate Inspector, Git Integration, Package Runner, FFmpeg Media Studio, Waifu2x Enlarge, Compare/Diff
  - *Studio Tools*: Embedded YouTube, Calculator, Focus Timer, Expense Ledger, Tasks/Kanban, Swatch Vault, Bookmarks, Dev Utility Belt, RSS Reader, Torrent Manager
- **Custom User Plugins**: Install custom `.aterves-plugin` / `.zip` packages or folders into `<AtervesRoot>/.aterves/plugins/` with permission consent and crash-isolated `PluginErrorBoundary` wrappers. See [docs/plugins.md](docs/plugins.md).

---

## Tech Stack

- **Shell & Backend**: Tauri v2, Rust, `rusqlite` (bundled SQLite), `notify`, `tokio`, `reqwest`, `argon2`, `chacha20poly1305`, `lopdf`, `zip`, `tar`/`flate2`, `winreg`, `windows-sys`
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Vite, CodeMirror 6, PDF.js, `docx-preview`, `jassub`, `jszip`, `react-markdown`, Lucide Icons
- **Package Manager**: Bun

---

## Getting Started

### Prerequisites
- [Bun](https://bun.sh/)
- [Rust toolchain](https://rustup.rs/) & Tauri v2 Windows prerequisites (WebView2 / MSVC Build Tools)
- *(Optional)* `ffmpeg` / `ffprobe`, `yt-dlp`, `waifu2x-ncnn-vulkan`, [WireGuard for Windows](https://www.wireguard.com/install/), [Ollama](https://ollama.com/)

### Development
```bash
bun install
bun run tauri dev
```

### Production Build
```bash
bun run tauri build
# Or build the standalone Windows setup installer (Slint):
bun run build:installer
```

---

## Author & License

- **Author**: **Kur Zagin** — [@kurzagin](https://github.com/kurzagin)
- **License**: Licensed under the [Apache License, Version 2.0](LICENSE).
