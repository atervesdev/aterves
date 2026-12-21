# Atelier — アトリエ

> **A quiet, modular desktop workspace for developers and creators.**  
> **開発者とクリエイターのための、静謐でモジュラーなデスクトップ作業空間。**

[English](#english) · [日本語](#日本語)

---

## English

### What is Atelier?

**Atelier** is a Windows-first, modular desktop workspace manager and creative studio built with **Tauri v2 (Rust)** and **React**. Rather than acting as a monolithic file manager or locking your work inside a proprietary cloud vault, Atelier sits cleanly on top of your real local folders—combining file exploration, a shared cross-workspace library, local drives browsing, zero-knowledge encrypted storage, rich metadata, inline editors, media transcoding, visual thinking, notes, VPN control, and local AI in one calm, keyboard-first environment.

### Core Principles

- **Small Core, Tiny Modules**  
  Every feature lives in an isolated, self-registering module (`MOD.01` – `MOD.34`). The lightweight core provides shared shell chrome, split-pane tabs, hooks, IPC, centralized notifications, and extension points so capabilities can be added, toggled, or evolved cleanly.
- **Real Files + Managed Atelier Root (Zero Lock-In)**  
  Your Windows folders remain the single source of truth—fully compatible with Git, VS Code, and Windows Explorer. During onboarding, you choose a portable **Atelier Root** directory housing `Workspaces/`, `Library/`, and `.atelier/` (which stores the SQLite database, all persisted client state, and relocated WebView2 data—leaving only a minimal `bootstrap.json` pointer in `%LOCALAPPDATA%`). Watched project folders stay completely clean.
- **Workspaces, Shared Library & System Access**  
  Create or link multiple local folders as independent workspaces (organized physically or via virtual folders), collect cross-workspace media and documents in **Shared Library** buckets with optional Auto-Sort and OS Intake, and browse any local drive directly via **This PC**.
- **Restrained Craft Aesthetic**  
  Guided by a *Tokyo Indie Zine × Quiet Speakeasy × Monospace Craft* visual language: hairline `1px` rules, crisp `2px` geometry, tabular monospace telemetry, Light / Dark / System themes, and three muted accents (**Ember**, **Brass**, **Monochrome**).

### Key Capabilities & Built-in Modules

#### Shell, Home & Navigation
- **Home Overview (`概観`)**: Live clock, multi-city weather, FX currency strip, workspace stats, Tasks "Today / Up Next" strip, and instant quick-launch controls.
- **Categorized Sidebar, Split-Pane Tabs & Command Palette**: Collapsible categorized left sidebar, split-pane multi-tab workspace, right-anchored Dossier Inspector (`E`), and full keyboard navigation via Command Palette (`Ctrl+K`).
- **Centralized Notification Center & Error Log**: Unified toast notifications, unread indicator, searchable drawer with severity and category filters, Auto-Tag queue controls, and SQLite-persisted error log.
- **First-Class Bilingual UI**: Switch between English and Japanese, with optional bilingual zine sub-labels (e.g., `WORKSPACES // ワークスペース`).

#### Core Workspace & System (`MOD.01` – `MOD.05`, `MOD.18`, `MOD.23`, `MOD.25` – `MOD.26`, `MOD.30` – `MOD.32`)
| Code | Module | Highlights |
| :--- | :--- | :--- |
| `MOD.01` | **Explorer** (`閲覧`) | Folder tree, breadcrumbs, unified filter/sort/view controls with persisted preferences, floating selection dock, marquee multi-select, batch rename (`Ctrl+Shift+R`), cross-pane clipboard & drag-and-drop, inline rename (`F2`), live filesystem watcher (`notify`), reveal in OS Explorer, open in terminal, and open HTML in browser. |
| `MOD.02` | **Quick-Create** (`雛形生成`) | Fast file creation with boilerplate templates (Markdown, JSON, code, CSV) via `Ctrl+N` and folder creation via `Ctrl+Shift+N`. |
| `MOD.03` | **Metadata DB** (`台帳管理`) | SQLite-backed tags, per-file notes, quick-tag presets, cached/editable media telemetry in the right Dossier Inspector (`E`), plus portable `.atelier.json` / `.zip` metadata backup & restore. |
| `MOD.04` | **Smart Clipboard** (`貼付解析`) | Intercepts `Ctrl+V` to save clipboard screenshots as PNGs, turn text/code into files or Quick Notes, download/embed pasted URLs, and maintains a searchable local **Clipboard History** (`Ctrl+Shift+V`). |
| `MOD.05` | **Ashtray** (`灰皿`) | Soft-delete staging bin (`Delete` or drag-and-drop) where discarded workspace, library, downloads, or moodboard items can be restored or permanently burned. |
| `MOD.18` | **Global Search** (`横断検索`) | Unified `Ctrl+Shift+F` search across filenames, text/code/PDF/DOCX contents, tags, Notes, Tasks, Bookmarks, Moodboard items, YouTube library, and Expense Ledger. |
| `MOD.23` | **Archive Inspector** (`書庫`) | Peek inside `.zip` / `.tar` / `.tar.gz` archives without extracting, extract all or selected entries, or compress multi-selected workspace items into a `.zip`. |
| `MOD.25` | **Storage Inspector** (`容量解析`) | Folder & category disk-usage breakdown, top largest files, and SHA-256 duplicate finder with one-click Send Extra Copies to Ashtray. |
| `MOD.26` | **Git Integration** (`版管理`) | Lightweight branch & dirty-count pill in the StatusBar, subtle `M`/`A`/`?`/`D` badges in Explorer, plus inline working-tree/staged diffs, commit history, and stash viewer. |
| `MOD.30` | **Shared Library** (`書庫`) | Cross-workspace `Documents`, `Pictures`, `Audio`, and `Videos` buckets inside the Atelier Root with full Explorer parity (marquee select, drag-and-drop, cross-pane clipboard, context menus), optional per-workspace Auto-Sort, and opt-in OS Intake rules (Downloads, Screenshots, Pictures, Captures, Videos, Music, Desktop). |
| `MOD.31` | **Vault** (`金庫`) | Zero-knowledge E2EE local safe (`Argon2id` + `XChaCha20-Poly1305`) for logins, TOTP 2FA, recovery codes, API/`.env` secrets, secure notes, licenses, and encrypted files—featuring encrypted Folders, 6 downloadable single-use hybrid Recovery Keys, in-memory preview/edit, Windows `Win+V`/Cloud Clipboard exclusion with auto-clear, `Ctrl+Shift+L` lock, and strict isolation from AI & Global Search. |
| `MOD.32` | **This PC** (`PC・ドライブ`) | Lightweight local drives & OS filesystem browser (`C:\`, `D:\`, USB drives, Quick Access, pinned folders) with live capacity telemetry, full Explorer parity, direct inline opening in Atelier editors/players, one-click Move/Copy into Workspaces or Shared Library, and Windows Recycle Bin deletion. |

#### Inline Editors & Media (`MOD.06` – `MOD.09`, `MOD.14`, `MOD.17`, `MOD.21` – `MOD.22`, `MOD.34`)
| Code | Module | Highlights |
| :--- | :--- | :--- |
| `MOD.06` | **Text Editor** (`エディタ`) | Built-in CodeMirror 6 editor with syntax highlighting (JS/TS, Rust, Python, HTML/CSS, JSON, YAML, SQL, Markdown), Obsidian-style Markdown live preview, and search/replace. |
| `MOD.07` | **CSV Editor** (`CSVエディタ`) | Spreadsheet-style tabular editor for `.csv` and `.tsv` files with inline cell editing, row/column tools, and search/filter. |
| `MOD.08` | **Image Editor** (`画像編集`) | Full-canvas viewer and editor with zoom/pan, crop, rotation/transforms, adjustments, palette extraction to Swatch Vault, image splitting, and non-destructive export. |
| `MOD.09` | **FFmpeg Media** (`映像圧縮`) | `ffmpeg` / `ffprobe`-powered Media & Image Studio with one-click target-size video compression (e.g. 8 MB), transcoding, trimming, image conversion, and live background job progress. |
| `MOD.14` | **Video Player** (`映像再生`) | Inline HTML5 player for MP4, WebM, MOV, and M4V with frame-stepping (`,` / `.`), playback speed (`0.25x–2x`), looping, PNG frame capture, and cached FFmpeg thumbnails. |
| `MOD.17` | **Audio Player** (`音声再生`) | Inline audio deck for MP3, WAV, FLAC, OGG, OPUS, M4A, and AAC with live spectrum visualizer, A–B looping, speed control, FFmpeg segment trim, and a compact docked bottom audio bar / persistent mini-deck. |
| `MOD.21` | **PDF Reader** (`文書閲覧`) | Inline PDF.js reader with page thumbnails, zoom/rotation, text search & copy, cached PDF text indexing for AI & Global Search, page extraction, and multi-PDF merge. |
| `MOD.22` | **Compare / Diff** (`差分比較`) | Side-by-side & unified line diffs for text/code files and interactive before/after drag-slider, side-by-side, and onion-skin comparison for images. |
| `MOD.34` | **DOCX Viewer** (`ワード閲覧`) | Read-only inline Word (`.docx`) viewer with paginated Page & responsive Flow layouts, auto-detected heading outline, zoom / Fit Width, live in-document find (`Ctrl+F`), text copy, and cached text indexing for Global Search & AI. |

#### Studio Tools (`MOD.10` – `MOD.13`, `MOD.15` – `MOD.16`, `MOD.19` – `MOD.20`, `MOD.24`, `MOD.27` – `MOD.29`, `MOD.33`)
| Code | Module | Highlights |
| :--- | :--- | :--- |
| `MOD.10` | **Notes** (`記録`) | Per-workspace Markdown notes library with search, pinning, live preview, one-click export to `.md`, and floating multi-sticky notes from anywhere (`Alt+N`). |
| `MOD.11` | **Moodboard** (`画廊`) | Infinite spatial pan/zoom canvas for pinning images, sticky notes, pure text, freehand pen/marker sketches, shapes, and links—with marquee multi-select, alignment, layers, grid snap, and undo/redo. |
| `MOD.12` | **Embedded YouTube** (`映像書庫`) | Curated YouTube reference shelf with inline playback, custom titles/notes, and direct video/audio downloading into the workspace via `yt-dlp`. |
| `MOD.13` | **AI Chat** (`人工知能`) | Local Ollama & OpenAI-compatible assistant (`Ctrl+Shift+A`) with live streaming, thinking traces, vision/file attachments, auto-tagging, and studio tools (file/PDF/DOCX search, Notes, Tasks, virtual folders, confirmed FFmpeg presets). |
| `MOD.15` | **Downloads** (`受信箱`) | Shared OS Downloads inbox across workspaces to quickly triage, move, copy into the active workspace, or flick unwanted files to Ashtray. |
| `MOD.16` | **Calculator** (`電卓`) | Dual-mode studio calculator: floating quick window (`Alt+C`) plus a full math workspace with multi-line variable scratchpad, scientific mode, 2D function grapher, programmer bitwise grid, and unit/media converters. |
| `MOD.19` | **Focus Timer** (`集中`) | Floating Pomodoro/stopwatch drawer (`Alt+P`), StatusBar pill, zen chime, daily goal tracking, and 14-day SQLite session log. |
| `MOD.20` | **Expense Ledger** (`出納帳`) | Global & per-workspace finance ledger (`Alt+E`) with custom Wallets/Accounts (`Cash`, `GoPay`, `Bank`, etc.), transfers, multi-currency FX (`USD`/`JPY`/`IDR`), monthly budgets, receipt linking, and CSV import/export. |
| `MOD.24` | **Tasks / Kanban** (`課題`) | Per-workspace 3-column Kanban board & list view with priorities, due dates, tags, bidirectional `TODO.md` sync, and a Home "Today / Up Next" strip. |
| `MOD.27` | **Swatch Vault** (`色彩`) | Save extracted color palettes per workspace, inspect HEX/RGB/OKLCH, check WCAG AA/AAA contrast, copy CSS/Tailwind `@theme` tokens, and drop swatch cards onto Moodboard. |
| `MOD.28` | **Bookmarks & Clippings** (`栞`) | Reference library for articles, GitHub repos, docs, and design links with auto-fetched metadata, tags, notes, and offline Markdown snapshots. |
| `MOD.29` | **Dev Utility Belt** (`工具`) | Offline studio utilities (`Alt+U`): JSON/YAML formatter & tree explorer, Regex tester, Base64/URL/JWT decoder, UUIDv7/SHA hash generator, and multi-zone Timestamp converter. |
| `MOD.33` | **VPN** (`通信`) | System-wide WireGuard VPN controller (`Alt+V`) with `.conf` profile management, one-time elevated Windows service ACL setup for zero-UAC daily toggling, live Rx/Tx throughput sparkline via native Win32 adapter stats, endpoint latency ping, public IP/geolocation check, StatusBar pill, and built-in Ubuntu/OCI server script & Curve25519 keypair generator. |

### Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Desktop Shell & Backend** | Tauri v2, Rust, `notify` (FS watcher), `tokio`, `reqwest`, `argon2` + `chacha20poly1305` (Vault E2EE), `windows-sys` |
| **Frontend** | React 19, TypeScript, Tailwind CSS v4, Vite, CodeMirror 6, PDF.js, `docx-preview`, Lucide Icons |
| **Package Manager** | Bun |
| **Local Storage** | Bundled SQLite (`rusqlite`) & WebView2 data inside `<AtelierRoot>/.atelier` (bootstrapped via `%LOCALAPPDATA%`) |
| **External Tools (Optional)** | `ffmpeg` / `ffprobe`, `yt-dlp`, WireGuard for Windows (`wireguard.exe` / `wg.exe`), Ollama or OpenAI-compatible endpoint |

### Getting Started

#### Prerequisites
- [Bun](https://bun.sh/)
- [Rust toolchain](https://rustup.rs/) & Tauri v2 Windows prerequisites (WebView2 / MSVC Build Tools)
- *(Optional)* `ffmpeg` & `ffprobe` for media inspection/transcoding, `yt-dlp` for YouTube downloads, [WireGuard for Windows](https://www.wireguard.com/install/) for `MOD.33` VPN, and [Ollama](https://ollama.com/) for local AI

#### Run in Development
```bash
bun install
bun run tauri dev
```

#### Build for Production
```bash
bun run tauri build
```

---