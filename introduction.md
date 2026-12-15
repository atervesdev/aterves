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

## 日本語

### アトリエとは

**Atelier（アトリエ）** は、**Tauri v2（Rust）** と **React** で構築された、Windows 向けのモジュラー型デスクトップ作業空間・クリエイティブスタジオです。重厚な一枚岩のファイルマネージャーでも、独自フォーマットにデータを閉じ込めるクラウドアプリでもありません。ローカルの実フォルダをそのまま活かしつつ、ファイル閲覧・横断ライブラリ・ローカルドライブ参照・ゼロ知識暗号化金庫・台帳メタデータ・内蔵エディタ・メディア変換・ムードボード・ノート・VPN 制御・ローカル AI を、静かでキーボード主体のひとつの空間に統合します。

### 設計思想

- **小さなコアと、独立した小さなモジュール**  
  すべての機能は自己登録型の独立モジュール（`MOD.01` – `MOD.34`）として実装されています。軽量なコアはシェル UI・分割タブ管理・フック・IPC・統合通知センター・拡張ポイントのみを担い、機能の追加・切り替え・保守をシンプルに保ちます。
- **実ファイル＋管理ルート（ロックインなし）**  
  Windows の実フォルダを常に唯一の正（Source of Truth）とし、Git・VS Code・エクスプローラーとそのまま併用できます。初回セットアップで指定した **Atelier Root** 内に `Workspaces/`・`Library/`・`.atelier/` を集約し、SQLite データベース・全クライアント状態・WebView2 データをすべてルート内に保存します（`%LOCALAPPDATA%` に残るのは最小限の `bootstrap.json` のみ）。監視中のプロジェクトフォルダは一切汚れません。
- **ワークスペース・共有書庫・システム参照の融合**  
  複数のローカルフォルダをワークスペースとして管理（物理フォルダ／仮想フォルダ両対応）しながら、横断メディアや文書は **共有書庫（Shared Library）** に自動整理・OS 取り込みでき、**PC・ドライブ（This PC）** からローカルドライブ全体にも直接アクセスできます。
- **節度ある工芸的なデザイン**  
  *東京インディーズ Zine × 静かなバー × 等幅クラフト* を美学の軸に据え、`1px` の極細罫線、`2px` の端正な角丸、等幅テレメトリ表記を採用。ライト／ダーク／システム連動テーマに加え、抑制の効いた 3 つのアクセント（**Ember**・**Brass**・**Monochrome**）を選べます。

### 主な機能と内蔵モジュール

#### シェル・ホーム・ナビゲーション
- **ホーム概観（`概観`）**: 時計・複数都市の天気・為替レート・作業空間の統計・課題の「今日 / 次の予定」ストリップ・クイック起動をひと目で確認できます。
- **カテゴリ別サイドバー＆分割タブ＆コマンドパレット**: 折りたたみ可能なカテゴリ別左サイドバー、分割ペイン対応のマルチタブ、右固定のドシエ・インスペクタ（`E`）、コマンドパレット（`Ctrl+K`）による高速なキーボード操作。
- **統合通知センター＆永続エラーログ**: 一元化されたトースト通知、未読バッジ、重要度／カテゴリ別の検索・絞り込みドロワー、自動タグ付けキュー操作、SQLite 永続化エラーログ。
- **日英バイリンガル UI**: 日本語と英語をネイティブに切り替えられ、Zine 風のバイリンガル併記ラベル（例：`WORKSPACES // ワークスペース`）にも対応します。

#### コアワークスペース＆システム（`MOD.01` – `MOD.05`, `MOD.18`, `MOD.23`, `MOD.25` – `MOD.26`, `MOD.30` – `MOD.32`）
| コード | モジュール | 主な機能 |
| :--- | :--- | :--- |
| `MOD.01` | **閲覧（Explorer）** | フォルダツリー・パンくず表示・設定永続化付きフィルタ／並び替え／表示切替・フローティング選択ドック・ドラッグ範囲選択・一括リネーム（`Ctrl+Shift+R`）・ペイン横断クリップボード＆ドラッグ＆ドロップ・名前変更（`F2`）・`notify` によるリアルタイム監視・OS エクスプローラー／ターミナル／ブラウザ起動。 |
| `MOD.02` | **雛形生成（Quick-Create）** | Markdown・JSON・コード・CSV などのテンプレートから `Ctrl+N` で即座にファイル作成、`Ctrl+Shift+N` でフォルダ作成。 |
| `MOD.03` | **台帳管理（Metadata DB）** | SQLite に紐づくタグ・ファイル別メモ・クイックタグ・メディア仕様を右インスペクタ（`E`）で管理。ポータブルな `.atelier.json` / `.zip` 形式でのバックアップ＆復元にも対応。 |
| `MOD.04` | **貼付解析（Smart Clipboard）** | `Ctrl+V` を自動判別し、スクリーンショットを PNG 保存、テキストやコードを新規ファイル／付箋メモ化、URL を保存・ダウンロード。検索可能なローカル**クリップボード履歴**（`Ctrl+Shift+V`）も搭載。 |
| `MOD.05` | **灰皿（Ashtray）** | 即座に削除せず一時退避するソフト削除トレイ（`Delete` またはドラッグ＆ドロップ）。ワークスペース・共有書庫・受信箱・画廊からの復元、または完全焼却に対応。 |
| `MOD.18` | **横断検索（Global Search）** | `Ctrl+Shift+F` でファイル名、テキスト／コード／PDF／DOCX 本文、タグ、記録、課題、栞、画廊、映像書庫、出納帳を横断検索。 |
| `MOD.23` | **書庫（Archive Inspector）** | `.zip` / `.tar` / `.tar.gz` を展開せずに中身を閲覧し、全体・選択項目のみの展開や、複数選択ファイルからの `.zip` 圧縮を実行。 |
| `MOD.25` | **容量解析（Storage Inspector）** | フォルダ別・カテゴリ別のディスク使用量分析、大容量ファイル一覧、SHA-256 による重複検出とワンクリックでの灰皿送り。 |
| `MOD.26` | **版管理（Git Integration）** | ステータスバーへのブランチ／変更数表示、エクスプローラー上の `M`/`A`/`?`/`D` バッジ、ワーキングツリー／ステージ済み差分、コミット履歴、スタッシュ閲覧。 |
| `MOD.30` | **共有書庫（Shared Library）** | Atelier Root 内の横断バケット（`Documents`・`Pictures`・`Audio`・`Videos`）。閲覧モジュールと同等の操作性（範囲選択・D&D・ペイン横断コピー・右クリックメニュー）に加え、ワークスペース別の自動仕分けやオプトイン方式の OS 取り込みルールに対応。 |
| `MOD.31` | **金庫（Vault）** | ゼロ知識 E2EE ローカル金庫（`Argon2id` + `XChaCha20-Poly1305`）。ログイン情報・TOTP 2FA・リカバリーコード・API／`.env` 秘匿情報・セキュアメモ・ライセンス・暗号化ファイルを安全に保管。暗号化フォルダ、再発行可能な 6 本のハイブリッド・リカバリーキー、メモリ内プレビュー／編集、Windows `Win+V`／クラウドクリップボード除外＋自動消去、`Ctrl+Shift+L` 即時ロック、AI／横断検索からの完全隔離を実現。 |
| `MOD.32` | **PC・ドライブ（This PC）** | ローカルドライブ（`C:\`・`D:\`・USB 等）、クイックアクセス、ピン留めフォルダをワークスペース索引を汚さず直接閲覧。容量テレメトリ、閲覧モジュール同等の操作、内蔵エディタ／プレイヤーでの直接再生・閲覧、ワークスペース／共有書庫への移動・コピー、Windows ごみ箱削除に対応。 |

#### 内蔵エディタ＆メディア（`MOD.06` – `MOD.09`, `MOD.14`, `MOD.17`, `MOD.21` – `MOD.22`, `MOD.34`）
| コード | モジュール | 主な機能 |
| :--- | :--- | :--- |
| `MOD.06` | **エディタ（Text Editor）** | CodeMirror 6 ベースの軽量コード＆テキストエディタ（JS/TS・Rust・Python・HTML/CSS・JSON・YAML・SQL・Markdown 対応）。Obsidian 風の Markdown ライブプレビュー、検索・置換に対応。 |
| `MOD.07` | **CSV エディタ（CSV Editor）** | `.csv` / `.tsv` 向けの表形式エディタ。セルのインライン編集、行・列の追加削除、検索フィルタリングに対応。 |
| `MOD.08` | **画像編集（Image Editor）** | ズーム／パン確認、トリミング、回転・変形、色調補正、色彩金庫（Swatch Vault）へのパレット抽出、画像分割、非破壊エクスポートを備えたキャンバス型ビューア＆エディタ。 |
| `MOD.09` | **映像圧縮（FFmpeg Media）** | `ffmpeg` / `ffprobe` 連携のメディア＆画像スタジオ。目標容量（例：8 MB）へのワンクリック自動圧縮、変換、トリミング、画像形式変換をバックグラウンド進捗付きで実行。 |
| `MOD.14` | **映像再生（Video Player）** | MP4・WebM・MOV・M4V のアプリ内再生。コマ送り（`,` / `.`）、再生速度変更（`0.25x–2x`）、ループ、PNG フレーム書き出し、FFmpeg サムネイルキャッシュに対応。 |
| `MOD.17` | **音声再生（Audio Player）** | MP3・WAV・FLAC・OGG・OPUS・M4A・AAC 対応の内蔵オーディオデッキ。リアルタイム・スペクトラム表示、A–B ループ、速度変更、FFmpeg 区間切り出し、画面下部のコンパクトな常駐ミニ再生バーを搭載。 |
| `MOD.21` | **文書閲覧（PDF Reader）** | PDF.js ベースの内蔵リーダー。ページサムネイル、ズーム／回転、本文検索・コピー、AI・横断検索用のテキスト索引キャッシュ、ページ抽出、複数 PDF 結合に対応。 |
| `MOD.22` | **差分比較（Compare / Diff）** | テキスト／コードの並列・統合ライン差分表示、および画像のドラッグスライダー・並列・オニオンスキン比較。 |
| `MOD.34` | **ワード閲覧（DOCX Viewer）** | Word（`.docx`）専用の読み取り専用内蔵ビューア。ページ表示／フロー表示切替、見出しアウトライン自動生成、ズーム／幅合わせ、`Ctrl+F` ライブ検索、テキストコピー、横断検索・AI 向けテキスト索引キャッシュに対応。 |

#### スタジオツール（`MOD.10` – `MOD.13`, `MOD.15` – `MOD.16`, `MOD.19` – `MOD.20`, `MOD.24`, `MOD.27` – `MOD.29`, `MOD.33`）
| コード | モジュール | 主な機能 |
| :--- | :--- | :--- |
| `MOD.10` | **記録（Notes）** | ワークスペースごとの Markdown ノート管理。検索・ピン留め・ライブプレビュー・`.md` 書き出しに加え、`Alt+N` でどこからでも複数のフローティング付箋を展開可能。 |
| `MOD.11` | **画廊（Moodboard）** | 無限パン／ズーム対応のビジュアルボード。画像・付箋・純テキスト・ペン／マーカー描画・図形・リンクを自由に配置し、範囲選択・整列・レイヤー制御・スナップ・アンドゥ／リドゥに対応。 |
| `MOD.12` | **映像書庫（Embedded YouTube）** | YouTube 動画のリファレンス書庫。アプリ内再生やメモ管理に加え、`yt-dlp` によるワークスペースへの動画・音声ダウンロードに対応。 |
| `MOD.13` | **人工知能（AI Chat）** | ローカル Ollama および OpenAI 互換 API 対応のチャット（`Ctrl+Shift+A`）。ストリーミング応答、思考トレース、ファイル／画像添付、自動タグ付け、スタジオツール呼び出し（ファイル／PDF／DOCX 検索、記録、課題、仮想フォルダ、確認付き FFmpeg プリセット）に対応。 |
| `MOD.15` | **受信箱（Downloads）** | 全ワークスペース共通の OS ダウンロードフォルダ閲覧。ブラウザとの紐付けを壊さず、作業中のワークスペースへの移動／コピーや灰皿への破棄を素早く実行。 |
| `MOD.16` | **電卓（Calculator）** | どの画面にも重ねて呼び出せるフローティング電卓（`Alt+C`）と、変数付きマルチライン計算メモ・関数電卓・2D グラフ描画・プログラマ向けビット演算・単位／メディア換算を備えたフル電卓タブの二刀流。 |
| `MOD.19` | **集中（Focus Timer）** | フローティングのポモドーロ／ストップウォッチドロワー（`Alt+P`）、ステータスバー表示、禅チャイム、日次目標管理、SQLite による 14 日間セッション記録。 |
| `MOD.20` | **出納帳（Expense Ledger）** | グローバル＆ワークスペース別の収支台帳（`Alt+E`）。カスタム口座・ウォレット（現金・電子マネー・銀行等）、振替、多通貨為替（`USD`/`JPY`/`IDR`）、月次予算、領収書リンク、CSV 入出力に対応。 |
| `MOD.24` | **課題（Tasks / Kanban）** | ワークスペース別の 3 列カンバン＆リストビュー。優先度・期限・タグ管理、`TODO.md` との双方向同期、ホーム画面の「今日 / 次の予定」表示に対応。 |
| `MOD.27` | **色彩（Swatch Vault）** | 抽出したカラーパレットをワークスペース別に保存。HEX/RGB/OKLCH 確認、WCAG AA/AAA コントラスト判定、CSS／Tailwind `@theme` トークンのコピー、画廊へのスウォッチ配置に対応。 |
| `MOD.28` | **栞（Bookmarks & Clippings）** | 記事・GitHub リポジトリ・ドキュメント・デザイン参照のブックマーク書庫。メタデータ自動取得、タグ・メモ管理、オフライン Markdown スナップショット保存に対応。 |
| `MOD.29` | **工具（Dev Utility Belt）** | オフライン開発ユーティリティ（`Alt+U`）：JSON/YAML 整形＆ツリー閲覧、正規表現テスター、Base64/URL/JWT デコーダ、UUIDv7/SHA ハッシュ生成、複数タイムゾーンのタイムスタンプ変換。 |
| `MOD.33` | **通信（VPN）** | システム全体の WireGuard VPN コントローラー（`Alt+V`）。`.conf` プロファイル管理、初回のみの権限昇格による Windows サービス ACL 設定（日常の接続／切断は UAC 不要）、Win32 ネイティブ統計によるリアルタイム送受信スパークライン、エンドポイント遅延計測、公開 IP／地域確認、ステータスバー表示、Ubuntu/OCI サーバー構築スクリプト＆Curve25519 鍵ペア生成を内蔵。 |

### 技術スタック

| レイヤー | 採用技術 |
| :--- | :--- |
| **デスクトップシェル＆バックエンド** | Tauri v2, Rust, `notify`（ファイル監視）, `tokio`, `reqwest`, `argon2` + `chacha20poly1305`（Vault 暗号化）, `windows-sys` |
| **フロントエンド** | React 19, TypeScript, Tailwind CSS v4, Vite, CodeMirror 6, PDF.js, `docx-preview`, Lucide Icons |
| **パッケージマネージャ** | Bun |
| **ローカルストレージ** | `<AtelierRoot>/.atelier` 内の同梱 SQLite（`rusqlite`）および WebView2 データ（`%LOCALAPPDATA%` 経由でブートストラップ） |
| **外部ツール（任意）** | `ffmpeg` / `ffprobe`, `yt-dlp`, WireGuard for Windows（`wireguard.exe` / `wg.exe`）, Ollama または OpenAI 互換エンドポイント |

### 開発・起動方法

#### 前提環境
- [Bun](https://bun.sh/)
- [Rust ツールチェーン](https://rustup.rs/) および Tauri v2 の Windows ビルド環境（WebView2 / MSVC Build Tools）
- *（任意）* メディア解析・変換用の `ffmpeg` / `ffprobe`、YouTube ダウンロード用の `yt-dlp`、`MOD.33` VPN 用の [WireGuard for Windows](https://www.wireguard.com/install/)、ローカル AI 用の [Ollama](https://ollama.com/)

#### 開発サーバーの起動
```bash
bun install
bun run tauri dev
```

#### プロダクションビルド
```bash
bun run tauri build
```
