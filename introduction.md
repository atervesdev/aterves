# Atelier — アトリエ

> **A quiet, modular desktop workspace for developers and creators.**  
> **開発者とクリエイターのための、静謐でモジュラーなデスクトップ作業空間。**

[English](#english) · [日本語](#日本語)

---

## English

### What is Atelier?

**Atelier** is a Windows-first, modular desktop workspace manager and creative studio built with **Tauri v2 (Rust)** and **React**. Rather than acting as a monolithic file manager or locking your work inside a proprietary cloud vault, Atelier sits cleanly on top of your real local folders—combining file exploration, rich metadata, inline editors, media transcoding, visual thinking, notes, and local AI in one calm, keyboard-first environment.

### Core Principles

- **Small Core, Tiny Modules**  
  Every feature lives in an isolated, self-registering module (`MOD.01` – `MOD.29`). The lightweight core provides shared shell chrome, split-pane tabs, hooks, IPC, and extension points so capabilities can be added, toggled, or evolved cleanly.
- **Real Files + Local Metadata (Zero Lock-In)**  
  Your Windows folders remain the single source of truth—fully compatible with Git, VS Code, and Windows Explorer. Tags, notes, cached `ffprobe` telemetry, ashtray history, and workspace configuration are stored in a local SQLite database inside `%LOCALAPPDATA%`, keeping your watched directories completely clean.
- **Folder & Virtual Organization**  
  Watch multiple local folders as independent workspaces, and organize items either by physical directories or virtual folders without breaking external references.
- **Restrained Craft Aesthetic**  
  Guided by a *Tokyo Indie Zine × Quiet Speakeasy × Monospace Craft* visual language: hairline `1px` rules, crisp `2px` geometry, tabular monospace telemetry, Light / Dark / System themes, and three muted accents (**Ember**, **Brass**, **Monochrome**).

### Key Capabilities & Built-in Modules

#### Home & Navigation
- **Home Overview (`概観`)**: Live clock, multi-city weather, FX currency strip, workspace stats, and instant quick-launch controls.
- **Multi-Tab Workspace & Command Palette**: Work across Explorer, editors, Notes, Moodboard, AI Chat, and Calculator tabs with full keyboard navigation.
- **First-Class Bilingual UI**: Switch between English and Japanese, with optional bilingual zine sub-labels (e.g., `WORKSPACES // ワークスペース`).

#### Core Workspace (`MOD.01` – `MOD.05`, `MOD.18`, `MOD.23`, `MOD.25` – `MOD.26`)
| Code | Module | Highlights |
| :--- | :--- | :--- |
| `MOD.01` | **Explorer** (`閲覧`) | Folder tree, breadcrumbs, multi-select, batch rename (`Ctrl+Shift+R`), drag-and-drop move/copy, copy/cut/paste, inline rename (`F2`), live filesystem watcher (`notify`), reveal in OS Explorer, open in terminal, and open HTML in browser. |
| `MOD.02` | **Quick-Create** (`雛形生成`) | Fast file creation with boilerplate templates (Markdown, JSON, code, CSV) via `Ctrl+N` and folder creation via `Ctrl+Shift+N`. |
| `MOD.03` | **Metadata DB** (`台帳管理`) | SQLite-backed tags, per-file notes, quick-tag presets, cached/editable media telemetry in the right Inspector pane (`E`), plus portable `.atelier.json` / `.zip` metadata backup & restore. |
| `MOD.04` | **Smart Clipboard** (`貼付解析`) | Intercepts `Ctrl+V` to save clipboard screenshots as PNGs, turn text/code into files or Quick Notes, download/embed pasted URLs, and maintains a searchable local **Clipboard History** (`Ctrl+Shift+V`). |
| `MOD.05` | **Ashtray** (`灰皿`) | Soft-delete staging bin (`Delete` or drag-and-drop) where discarded workspace, downloads, or moodboard items can be restored or permanently burned. |
| `MOD.18` | **Global Search** (`横断検索`) | Unified `Ctrl+Shift+F` search across filenames, text/code/PDF contents, tags, Notes, Tasks, Bookmarks, Moodboard items, YouTube library, and Expense Ledger. |
| `MOD.23` | **Archive Inspector** (`書庫`) | Peek inside `.zip` / `.tar` / `.tar.gz` archives without extracting, extract all or selected entries, or compress multi-selected workspace items into a `.zip`. |
| `MOD.25` | **Storage Inspector** (`容量解析`) | Folder & category disk-usage breakdown, top largest files, and SHA-256 duplicate finder with one-click Send Extra Copies to Ashtray. |
| `MOD.26` | **Git Integration** (`版管理`) | Lightweight branch & dirty-count pill in the StatusBar, subtle `M`/`A`/`?`/`D` badges in Explorer, plus inline working-tree/staged diffs, commit history, and stash viewer. |

#### Inline Editors & Media (`MOD.06` – `MOD.09`, `MOD.14`, `MOD.17`, `MOD.21` – `MOD.22`)
| Code | Module | Highlights |
| :--- | :--- | :--- |
| `MOD.06` | **Text Editor** (`エディタ`) | Built-in CodeMirror 6 editor with syntax highlighting (JS/TS, Rust, Python, HTML/CSS, JSON, YAML, SQL, Markdown), Obsidian-style Markdown live preview, and search/replace. |
| `MOD.07` | **CSV Editor** (`CSVエディタ`) | Spreadsheet-style tabular editor for `.csv` and `.tsv` files with inline cell editing, row/column tools, and search/filter. |
| `MOD.08` | **Image Editor** (`画像編集`) | Full-canvas viewer and editor with zoom/pan, crop, rotation/transforms, adjustments, palette extraction to Swatch Vault, image splitting, and non-destructive export. |
| `MOD.09` | **FFmpeg Media** (`映像圧縮`) | `ffmpeg` / `ffprobe`-powered Media & Image Studio with one-click target-size video compression (e.g. 8 MB), transcoding, trimming, image conversion, and live background job progress. |
| `MOD.14` | **Video Player** (`映像再生`) | Inline HTML5 player for MP4, WebM, MOV, and M4V with frame-stepping (`,` / `.`), playback speed (`0.25x–2x`), looping, PNG frame capture, and cached FFmpeg thumbnails. |
| `MOD.17` | **Audio Player** (`音声再生`) | Inline audio player with waveform scrubbing, A–B looping, speed control, FFmpeg trim, and a persistent StatusBar mini-deck. |
| `MOD.21` | **PDF Reader** (`文書閲覧`) | Inline PDF.js reader with page thumbnails, zoom/rotation, text search & copy, cached PDF text indexing for AI & Global Search, page extraction, and multi-PDF merge. |
| `MOD.22` | **Compare / Diff** (`差分比較`) | Side-by-side & unified line diffs for text/code files and interactive before/after drag-slider, side-by-side, and onion-skin comparison for images. |

#### Studio Tools (`MOD.10` – `MOD.13`, `MOD.15` – `MOD.16`, `MOD.19` – `MOD.20`, `MOD.24`, `MOD.27` – `MOD.29`)
| Code | Module | Highlights |
| :--- | :--- | :--- |
| `MOD.10` | **Notes** (`記録`) | Per-workspace Markdown notes library with search, pinning, live preview, one-click export to `.md`, and floating multi-sticky notes from anywhere (`Alt+N`). |
| `MOD.11` | **Moodboard** (`画廊`) | Infinite spatial pan/zoom canvas for pinning images, sticky notes, pure text, freehand pen/marker sketches, shapes, and links—with marquee multi-select, alignment, layers, grid snap, and undo/redo. |
| `MOD.12` | **Embedded YouTube** (`映像書庫`) | Curated YouTube reference shelf with inline playback, custom titles/notes, and direct video/audio downloading into the workspace via `yt-dlp`. |
| `MOD.13` | **AI Chat** (`人工知能`) | Local Ollama & OpenAI-compatible assistant (`Ctrl+Shift+A`) with live streaming, thinking traces, vision/file attachments, auto-tagging, and studio tools (file/PDF search, Notes, Tasks, virtual folders, confirmed FFmpeg presets). |
| `MOD.15` | **Downloads** (`受信箱`) | Shared OS Downloads inbox across workspaces to quickly triage, move, copy into the active workspace, or flick unwanted files to Ashtray. |
| `MOD.16` | **Calculator** (`電卓`) | Dual-mode studio calculator: floating quick window (`Alt+C`) plus a full math workspace with multi-line variable scratchpad, scientific mode, 2D function grapher, programmer bitwise grid, and unit/media converters. |
| `MOD.19` | **Focus Timer** (`集中`) | Floating Pomodoro/stopwatch drawer (`Alt+P`), StatusBar pill, zen chime, daily goal tracking, and 14-day SQLite session log. |
| `MOD.20` | **Expense Ledger** (`出納帳`) | Global & per-workspace finance ledger (`Alt+E`) with custom Wallets/Accounts (`Cash`, `GoPay`, `Bank`, etc.), transfers, multi-currency FX (`USD`/`JPY`/`IDR`), monthly budgets, receipt linking, and CSV import/export. |
| `MOD.24` | **Tasks / Kanban** (`課題`) | Per-workspace 3-column Kanban board & list view with priorities, due dates, tags, bidirectional `TODO.md` sync, and a Home "Today / Up Next" strip. |
| `MOD.27` | **Swatch Vault** (`色彩`) | Save extracted color palettes per workspace, inspect HEX/RGB/OKLCH, check WCAG AA/AAA contrast, copy CSS/Tailwind `@theme` tokens, and drop swatch cards onto Moodboard. |
| `MOD.28` | **Bookmarks & Clippings** (`栞`) | Reference library for articles, GitHub repos, docs, and design links with auto-fetched metadata, tags, notes, and offline Markdown snapshots. |
| `MOD.29` | **Dev Utility Belt** (`工具`) | Offline studio utilities (`Alt+U`): JSON/YAML formatter & tree explorer, Regex tester, Base64/URL/JWT decoder, UUIDv7/SHA hash generator, and multi-zone Timestamp converter. |

### Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Desktop Shell & Backend** | Tauri v2, Rust, `notify` (FS watcher), `tokio`, `reqwest` |
| **Frontend** | React 19, TypeScript, Tailwind CSS v4, Vite, CodeMirror 6, Lucide Icons |
| **Package Manager** | Bun |
| **Local Storage** | Bundled SQLite (`rusqlite`) stored in `%LOCALAPPDATA%` |
| **External Tools (Optional)** | `ffmpeg` / `ffprobe`, `yt-dlp`, Ollama or OpenAI-compatible endpoint |

### Getting Started

#### Prerequisites
- [Bun](https://bun.sh/)
- [Rust toolchain](https://rustup.rs/) & Tauri v2 Windows prerequisites (WebView2 / MSVC Build Tools)
- *(Optional)* `ffmpeg` & `ffprobe` for media inspection/transcoding, `yt-dlp` for YouTube downloads, and [Ollama](https://ollama.com/) for local AI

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

**Atelier（アトリエ）** は、**Tauri v2（Rust）** と **React** で構築された、Windows 向けのモジュラー型デスクトップ作業空間・クリエイティブスタジオです。重厚な一枚岩のファイルマネージャーでも、独自フォーマットにデータを閉じ込めるクラウドアプリでもありません。ローカルの実フォルダをそのまま活かしつつ、ファイル閲覧・台帳メタデータ・内蔵エディタ・メディア変換・ムードボード・ノート・ローカル AI を、静かでキーボード主体のひとつの空間に統合します。

### 設計思想

- **小さなコアと、独立した小さなモジュール**  
  すべての機能は自己登録型の独立モジュール（`MOD.01` – `MOD.29`）として実装されています。軽量なコアはシェル UI・分割タブ管理・フック・IPC・拡張ポイントのみを担い、機能の追加・切り替え・保守をシンプルに保ちます。
- **実ファイル＋ローカル台帳（ロックインなし）**  
  Windows の実フォルダを常に唯一の正（Source of Truth）とし、Git・VS Code・エクスプローラーとそのまま併用できます。タグ・メモ・`ffprobe` の解析キャッシュ・灰皿履歴・ワークスペース設定は `%LOCALAPPDATA%` 内の SQLite に保存されるため、監視フォルダに不要な隠しファイルが混ざりません。
- **物理フォルダと仮想整理の両立**  
  複数のローカルフォルダをワークスペースとして監視でき、通常のディレクトリ構造での管理だけでなく、外部参照を壊さない仮想フォルダ整理にも対応します。
- **節度ある工芸的なデザイン**  
  *東京インディーズ Zine × 静かなバー × 等幅クラフト* を美学の軸に据え、`1px` の極細罫線、`2px` の端正な角丸、等幅テレメトリ表記を採用。ライト／ダーク／システム連動テーマに加え、抑制の効いた 3 つのアクセント（**Ember**・**Brass**・**Monochrome**）を選べます。

### 主な機能と内蔵モジュール

#### ホームとナビゲーション
- **ホーム概観（`概観`）**: 時計・複数都市の天気・為替レート・作業空間の統計・クイック起動をひと目で確認できます。
- **マルチタブ＆コマンドパレット**: ファイル閲覧・各種エディタ・記録・画廊・AI 対話・電卓をタブで自在に行き来でき、キーボード中心で素早く操作できます。
- **日英バイリンガル UI**: 日本語と英語をネイティブに切り替えられ、Zine 風のバイリンガル併記ラベル（例：`WORKSPACES // ワークスペース`）にも対応します。

#### コアワークスペース（`MOD.01` – `MOD.05`）
| コード | モジュール | 主な機能 |
| :--- | :--- | :--- |
| `MOD.01` | **閲覧（Explorer）** | フォルダツリー・パンくず表示・複数選択・ドラッグ＆ドロップ移動／コピー・コピー／切り取り／貼り付け・名前変更（`F2`）・`notify` によるリアルタイム監視・OS エクスプローラー／ターミナル／ブラウザ起動。 |
| `MOD.02` | **雛形生成（Quick-Create）** | Markdown・JSON・コード・CSV などのテンプレートから `Ctrl+N` で即座にファイル作成、`Ctrl+Shift+N` でフォルダ作成。 |
| `MOD.03` | **台帳管理（Metadata DB）** | SQLite に紐づくタグ・ファイル別メモ・クイックタグ・メディア仕様（解像度・コーデック・FPS 等）を右インスペクタ（`E`）で管理。 |
| `MOD.04` | **貼付解析（Smart Clipboard）** | `Ctrl+V` を自動判別し、スクリーンショットを PNG 保存、テキストやコードを新規ファイル／付箋メモ化、URL や YouTube リンクを保存・ダウンロード。 |
| `MOD.05` | **灰皿（Ashtray）** | 即座に削除せず一時退避するソフト削除トレイ（`Delete` またはドラッグ＆ドロップ）。ワークスペース・受信箱・画廊からの復元、または完全焼却に対応。 |

#### 内蔵エディタ＆メディア（`MOD.06` – `MOD.09`, `MOD.14`）
| コード | モジュール | 主な機能 |
| :--- | :--- | :--- |
| `MOD.06` | **エディタ（Text Editor）** | CodeMirror 6 ベースの軽量コード＆テキストエディタ。多言語シンタックスハイライト、Obsidian 風の Markdown ライブプレビュー、検索・置換に対応。 |
| `MOD.07` | **CSV エディタ（CSV Editor）** | `.csv` / `.tsv` 向けの表形式エディタ。セルのインライン編集、行・列の追加削除、検索フィルタリングに対応。 |
| `MOD.08` | **画像編集（Image Editor）** | ズーム／パン確認、トリミング、回転・変形、色調補正、画像分割、非破壊エクスポートを備えたキャンバス型ビューア＆エディタ。 |
| `MOD.09` | **映像圧縮（FFmpeg Media）** | `ffmpeg` / `ffprobe` 連携のメディア＆画像スタジオ。目標容量（例：8 MB）へのワンクリック自動圧縮、変換、トリミング、画像形式変換をバックグラウンド進捗付きで実行。 |
| `MOD.14` | **映像再生（Video Player）** | MP4・WebM・MOV・M4V のアプリ内再生。コマ送り（`,` / `.`）、再生速度変更（`0.25x–2x`）、ループ、PNG フレーム書き出し、FFmpeg サムネイルキャッシュに対応。 |

#### スタジオツール（`MOD.10` – `MOD.13`, `MOD.15` – `MOD.16`）
| コード | モジュール | 主な機能 |
| :--- | :--- | :--- |
| `MOD.10` | **記録（Notes）** | ワークスペースごとの Markdown ノート管理。検索・ピン留め・ライブプレビュー・`.md` 書き出しに加え、`Alt+N` でどこからでも複数のフローティング付箋を展開可能。 |
| `MOD.11` | **画廊（Moodboard）** | 無限パン／ズーム対応のビジュアルボード。画像・付箋・純テキスト・ペン／マーカー描画・図形・リンクを自由に配置し、範囲選択・整列・レイヤー制御・スナップ・アンドゥ／リドゥに対応。 |
| `MOD.12` | **映像書庫（Embedded YouTube）** | YouTube 動画のリファレンス書庫。アプリ内再生やメモ管理に加え、`yt-dlp` によるワークスペースへの動画・音声ダウンロードに対応。 |
| `MOD.13` | **人工知能（AI Chat）** | ローカル Ollama および OpenAI 互換 API 対応のチャット（`Ctrl+Shift+A`）。ストリーミング応答、思考トレース、ファイル／画像添付、自動タグ付け、ノート／Markdown 出力に対応。 |
| `MOD.15` | **受信箱（Downloads）** | 全ワークスペース共通の OS ダウンロードフォルダ閲覧。ブラウザとの紐付けを壊さず、作業中のワークスペースへの移動／コピーや灰皿への破棄を素早く実行。 |
| `MOD.16` | **電卓（Calculator）** | どの画面にも重ねて呼び出せるフローティング電卓（`Alt+C`）と、変数付きマルチライン計算メモ・関数電卓・2D グラフ描画・プログラマ向けビット演算・単位／メディア換算を備えたフル電卓タブの二刀流。 |

### 技術スタック

| レイヤー | 採用技術 |
| :--- | :--- |
| **デスクトップシェル＆バックエンド** | Tauri v2, Rust, `notify`（ファイル監視）, `tokio`, `reqwest` |
| **フロントエンド** | React 19, TypeScript, Tailwind CSS v4, Vite, CodeMirror 6, Lucide Icons |
| **パッケージマネージャ** | Bun |
| **ローカルデータベース** | 同梱 SQLite（`rusqlite` / `%LOCALAPPDATA%` に保存） |
| **外部ツール（任意）** | `ffmpeg` / `ffprobe`, `yt-dlp`, Ollama または OpenAI 互換エンドポイント |

### 開発・起動方法

#### 前提環境
- [Bun](https://bun.sh/)
- [Rust ツールチェーン](https://rustup.rs/) および Tauri v2 の Windows ビルド環境（WebView2 / MSVC Build Tools）
- *（任意）* メディア解析・変換用の `ffmpeg` / `ffprobe`、YouTube ダウンロード用の `yt-dlp`、ローカル AI 用の [Ollama](https://ollama.com/)

#### 開発サーバーの起動
```bash
bun install
bun run tauri dev
```

#### プロダクションビルド
```bash
bun run tauri build
```
