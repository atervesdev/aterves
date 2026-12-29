# Aterves Plugin Authoring Guide

Aterves supports both **official signed plugins** from the [`atervesdev/plugins`](https://github.com/atervesdev/plugins) catalog (installed in-app from **Settings → Plugins → Catalog**) and **local external plugins** stored under `<AtervesRoot>/.aterves/plugins/<plugin-id>/`.

---

## 1. Package Structure

A plugin folder (or `.aterves-plugin` / `.zip` archive) requires:

```text
com.example.hello-studio/
├── manifest.json
├── index.js
└── style.css        # optional scoped CSS (Tailwind v4 utilities, no Preflight)
```

### `manifest.json`
```json
{
  "id": "com.example.hello-studio",
  "name": "Hello Studio",
  "jpName": "ハロー",
  "version": "1.0.0",
  "apiVersion": 1,
  "minAppVersion": "0.1.0-alpha.1",
  "author": "Your Name",
  "license": "Apache-2.0",
  "homepage": "https://github.com/atervesdev/plugins",
  "description": "Minimal example plugin for Aterves",
  "entry": "index.js",
  "styles": "style.css",
  "icon": "sparkles",
  "category": "studio",
  "starter": false,
  "permissions": ["storage:kv"]
}
```

### Supported Permissions
| Permission | Capability |
| :--- | :--- |
| `storage:kv` | Lightweight JSON key-value storage (`sdk.createPluginStorage(id)`, max key length 128 chars, up to 2 MiB per key) |
| `storage:files` | Plugin-private text & binary files under `<AtervesRoot>/.aterves/plugin_data/<plugin-id>/files/` (`sdk.createPluginDataFs(id)`, up to 8 MiB per write) |
| `storage:sqlite` | Dedicated per-plugin SQLite database at `<AtervesRoot>/.aterves/plugin_data/<plugin-id>/plugin.db` (`sdk.createPluginDb(id)`, defensive SQLite mode, `ATTACH` disabled, max 64 KiB SQL, 10,000 query rows, 256 statements/tx) |
| `fs:workspace-read` | Read files, list directories, stat paths, find enclosing marker folders, and resolve paths strictly inside the active workspace (`sdk.createPluginFs(id)`) |
| `fs:workspace-write` | Write text/binary files and collision-safe unique text exports strictly inside the active workspace (`sdk.createPluginFs(id)`, up to 8 MiB per write) |
| `fs:workspace-scan` | Walk workspace directory trees and compute fast prefix / full SHA-256 file hashes (`walkWorkspace`, `hashFiles`) |
| `fs:plugin-dir` | Access a user-visible, backup-excluded managed folder under `<AtervesRoot>/Plugins/<managedDirName>/` (`sdk.createPluginDir(id)`), plus user-picked custom roots |
| `dialogs:file-io` | User-consented OS file open/save text I/O (`sdk.dialogs.openTextFile` / `sdk.dialogs.saveTextFile`, up to 16 MiB) |
| `net:fetch` | SSRF-hardened HTTP/HTTPS text fetching (`sdk.net.fetchText`, blocks credentials, localhost, `.local`/`.internal`, loopback/RFC1918/link-local/CGNAT IPs on initial URL and every redirect hop, 4 MiB body cap) |
| `process:sidecar` | Spawn a `.vsix`-style sidecar binary bundled strictly under the plugin's own `bin/` directory and declared in `manifest.sidecars` (`sdk.sidecar`); auto-stopped on upgrade/uninstall/exit |
| `process:ffmpeg` | Spawn Aterves's configured `ffmpeg` / `ffprobe` binaries with sibling output resolution and live streaming progress |
| `process:waifu2x` | Spawn Aterves's configured `waifu2x-ncnn-vulkan` (and `ffmpeg` decode fallback for non-native inputs) with temp file helpers |
| `process:yt-dlp` | Spawn Aterves's configured `yt-dlp` binary with streaming stdout/stderr progress |
| `process:git` | Spawn `git` inside workspace directories or the Aterves Workspaces root (always enforces `GIT_TERMINAL_PROMPT=0`) |
| `process:pkg-managers` | Detect and invoke allowlisted JS package managers (`bun`, `pnpm`, `yarn`, `npm`) |
| `shell:open-external` | Open validated `http://` or `https://` URLs in the user's default browser (`sdk.shell.openExternal`) |
| `shell:terminal` | Launch an interactive OS terminal (Windows Terminal / PowerShell) running an allowlisted package manager command in a workspace directory (`sdk.shell.openTerminal`, paired with `process:pkg-managers`) |
| `workspace:manage` | Register a newly cloned folder inside `<AtervesRoot>/Workspaces/` as an Aterves workspace (`sdk.workspace.registerClonedDir`) |
| `jobs:progress` | Emit live background job progress updates to the core Job Manager (also granted automatically to any `process:*` permission) |

> **Security model:** Official catalog packages are verified with **Ed25519 + SHA-256** (`src-tauri/plugins-public.key`) before extraction and installed atomically without restarting Aterves. Manual folder/archive installs display a **Trusted Local Code** permission review dialog. Subprocess permissions never allow arbitrary shells or unlisted binaries.

> **Storage isolation & zero-restart upgrades:** Plugin data stored via `storage:sqlite` and `storage:files` lives under `<AtervesRoot>/.aterves/plugin_data/<plugin-id>/` (separate from `.aterves/plugins/<plugin-id>/`). Upgrades swap only the code directory atomically, reload the ES module + scoped `<link>` stylesheet in place, and preserve all user data (and generic workspace backups automatically include all non-vault plugin databases & KV entries).

---

## 2. Host SDK v1 (`window.__ATERVES_SDK__` / `@aterves/plugin-sdk`)

Aterves supports `apiVersion: 1`. External plugins externalize `react`, `react-dom`, and `react/jsx-runtime` to Aterves's single shared React 19 instance via `window.__ATERVES_SDK__` and use Aterves CSS variables (`--bg-canvas`, `--bg-surface`, `--ink-primary`, `--accent`, `--rule`):

- **`React`, `ReactDOM`, `jsxRuntime`**: Shared React 19 runtime.
- **`ui`**: Host UI primitives (`Button`, `Modal`, `Input`, `Textarea`, `Dropdown`, `Checkbox`, `Slider`, `Badge`, `Kbd`, `SegmentedButton`, `SectionLabel`, `cn`).
- **`components` & `icons`**: `{ ZineKanjiStamp }` and `{ resolvePluginIcon }`.
- **`runtime`**: `{ isTauri, convertFileSrc, isPluginEnabled }`.
- **`createPluginStorage(pluginId)`** (`storage:kv`): Simple JSON KV (`get`, `set`, `remove`).
- **`createPluginDataFs(pluginId)`** (`storage:files`): Private plugin files (`readText`, `writeText`, `readBytes`, `writeBytes`, `remove`, `list`).
- **`createPluginDb(pluginId)`** (`storage:sqlite`): Isolated per-plugin SQLite database (`execute`, `query`, `transaction`).
- **`createPluginDir(pluginId)`** (`fs:plugin-dir`): User-visible managed plugin directory under `<AtervesRoot>/Plugins/<slug>/` (`getRoot`, `listDir`, `stat`, `mkdir`, `move`, `pickCustomRoot`).
- **`sidecar`** (`process:sidecar`): Plugin-bundled `bin/` sidecar lifecycle (`start`, `send`, `stop`, `onEvent`).
- **`os`**: Windows protocol/file association toggles (`getAssociationStatus`, `setMagnetAssociation`, `setTorrentAssociation`).
- **`createPluginFs(pluginId)`** (`fs:workspace-*`): Workspace I/O (`readText`, `writeText`, `readBytes`, `writeBytes`, `walkWorkspace`, `hashFiles`, `listDir`, `stat`, `findEnclosing`, `writeUniqueText`, `resolvePath`).
- **`net`** (`net:fetch`): `{ fetchText }`.
- **`process`** (`process:*`): `{ exec, spawnStream, getBinariesInfo, siblingOutputPath, fileSize, tempFilePath, removeTempFile }`.
- **`shell`**: `{ openExternal, openTerminal }`.
- **`jobs`**: `{ emit }` (publishes live background job progress to core).
- **`media`**: `{ probe, checkTools }` (shared core media metadata & binary detection).
- **`explorer`**: `{ setFileBadges, setBanner, clear }` (publishes per-file badges and directory warning/info banners to Explorer).
- **`notifications` / `dialogs` / `clipboard` / `formatting` / `regional` / `currency` / `workspace` / `utils`**: Shared notifications, OS file dialogs, clipboard, date/timezone formatting, currency/city definitions, FX rate fetching, Moodboard/Ashtray/Workspace registration helpers, and unified/split line diff utilities.
- **`events`**: Unified pub/sub event bus (`on`, `emit`). Core emits `"workspace:active-changed"`, `"workspace:dir-changed"`, `"workspace:file-moved"`, `"aterves:currency-changed"`, and accepts `"workspace:registered"`, `"workspace:open-file-path"`, and `"statusbar:refresh"`.

### Declarative UI & Integration Slots (`apiVersion: 1`)
Plugins never need to edit core files (`App.tsx`, `TitleBar.tsx`, `StatusBar.tsx`, `Sidebar.tsx`, `ExplorerPane.tsx`, `ToolsPage.tsx`, `HomePane.tsx`, `GlobalSearchModal.tsx`, `ShortcutsPage.tsx`, or `ai/tools.ts`):
- `sidebar` & `tab` + `renderPane`: Registers a Sidebar entry, Tab view, and automatic Command Palette entry.
- `titleBarActions` & `statusBarItems`: Renders TitleBar buttons and StatusBar pills while enabled.
- `statusBarDrawers`: Registers resizable bottom-panel drawers (with pill renderer, visibility predicate, tab badge, and drawer body).
- `settingsSections`: Contributes native sub-tabs to **Settings → Tools & Binaries** (automatically indexed in Settings quick search).
- `explorer` decorations (`sdk.explorer`): Contributes per-file Explorer badges (e.g. Git status, missing `node_modules`) and contextual Explorer banners with action buttons.
- `contextActions` with `when?: (ctx) => boolean`: Conditional right-click menu entries on files or Explorer background.
- `renderOverlay` & `renderModal`: Renders persistent floating widgets (e.g. Calculator / Focus mini-timer) and plugin-owned modals.
- `paletteCommands`: Registers custom entries in the Command Palette (`Ctrl+K`).
- `shortcutDocs`: Appends plugin shortcuts dynamically to **Settings → Shortcuts & About**.
- `homeWidgets`: Contributes live interactive cards to the Home dashboard.
- `searchProvider`: Contributes live hits to Global Search (`Ctrl+Shift+F`).
- `aiTools`: Contributes callable tool schemas & executors to the AI Studio Assistant.
- `quickActions` / `onKeyDown` / `onActivate(ctx)` / `onDeactivate()`: Quick Actions, global shortcuts, and lifecycle hooks.
- `protocolHandlers` / `fileHandlers` / `onExternalOpen`: Declarative routing for OS URI schemes (e.g. `magnet:`), file associations (e.g. `.torrent`), and cross-plugin `plugin:external-open` handoffs.

---

## 3. Official Plugin Monorepo (`atervesdev/plugins`)

All **14 official optional plugins** (7 Tier 1 + 7 Tier 2) live in the sibling `plugins/` repository:
- **Tier 1 (`apiVersion: 1`)**: `aterves.calculator`, `aterves.compare`, `aterves.devtools`, `aterves.expenses`, `aterves.focus`, `aterves.swatches`, `aterves.tasks`
- **Tier 2 (`apiVersion: 1`)**: `aterves.bookmarks`, `aterves.git`, `aterves.media`, `aterves.package-runner`, `aterves.storage`, `aterves.waifu2x`, `aterves.youtube`

Only security-critical Tier 3 native plugins (`vault` and `vpn`) remain built into Aterves core.

```powershell
# Inside ../plugins:
bun install
bun run registry:keygen   # one-time Ed25519 keygen (syncs plugins-public.key into aterves core)
bun run build:all         # bundles ESM + scoped Tailwind CSS + deterministic .aterves-plugin zips + signed registry.json
bun run dev:registry      # local HTTP ETag server on http://127.0.0.1:4177
```

To test the local registry against a debug build of Aterves:
```powershell
$env:ATERVES_PLUGIN_REGISTRY_URL = "http://127.0.0.1:4177/registry.json"
bun run tauri dev
```

---

## 4. Installing & Testing Locally

1. Open **Settings → Plugins** (`Ctrl+,` or TitleBar Settings button).
2. Browse the **Catalog** tab to install or update official signed plugins in one click (zero restart).
3. Or open the **Installed** tab and click **Install Folder** / **Install Package** for local plugin development, then use **Reload** after rebuilding `index.js` / `style.css`.
