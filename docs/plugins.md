# Atelier Plugin Authoring Guide

Atelier supports both **built-in optional plugins** and **user-installed external plugins** stored under `<AtelierRoot>/.atelier/plugins/<plugin-id>/`.

---

## 1. Package Structure

A plugin folder (or `.atelier-plugin` / `.zip` archive) requires:

```text
com.example.hello-studio/
├── manifest.json
└── index.js
```

### `manifest.json`
```json
{
  "id": "com.example.hello-studio",
  "name": "Hello Studio",
  "jpName": "ハロー",
  "version": "1.0.0",
  "apiVersion": 1,
  "author": "Your Name",
  "description": "Minimal example plugin for Atelier",
  "entry": "index.js",
  "category": "studio",
  "permissions": ["storage:kv"]
}
```

### Supported Permissions
| Permission | Capability |
| :--- | :--- |
| `storage:kv` | Lightweight JSON key-value storage (`sdk.createPluginStorage(id)`, up to 2 MiB per key) |
| `storage:files` | Plugin-private text & binary files under `<AtelierRoot>/.atelier/plugin_data/<plugin-id>/files/` (`sdk.createPluginDataFs(id)`) |
| `storage:sqlite` | Dedicated per-plugin SQLite database at `<AtelierRoot>/.atelier/plugin_data/<plugin-id>/plugin.db` (`sdk.createPluginDb(id)`) |
| `fs:workspace-read` | Read text & binary files strictly inside the active workspace (`sdk.createPluginFs(id).readText` / `readBytes`) |
| `fs:workspace-write` | Write text & binary files strictly inside the active workspace (`sdk.createPluginFs(id).writeText` / `writeBytes`) |

> **Security model (Trusted Local Code):** External plugins load as ES modules inside Atelier's WebView. Permissions are enforced on all SDK-provided Rust commands, and Atelier displays a **Trusted Local Code** notice on install — only install plugins from authors you trust.

> **Storage isolation & upgrades:** Plugin data stored via `storage:sqlite` and `storage:files` lives under `<AtelierRoot>/.atelier/plugin_data/<plugin-id>/` (separate from the code directory `.atelier/plugins/<plugin-id>/`), so reinstalling or upgrading a plugin preserves its data, while uninstalling removes it cleanly.

---

## 2. Host SDK (`window.__ATELIER_SDK__`)

External plugins share Atelier's `React` instance, UI components, and CSS theme variables (`--bg-canvas`, `--bg-surface`, `--ink-primary`, `--accent`, `--rule`) via `window.__ATELIER_SDK__`:

- **`createPluginStorage(pluginId)`** (`storage:kv`): Simple JSON KV for plugin settings and small state (`get`, `set`, `remove`).
- **`createPluginDataFs(pluginId)`** (`storage:files`): Private plugin files (`readText`, `writeText`, `readBytes`, `writeBytes`, `remove`, `list`).
- **`createPluginDb(pluginId)`** (`storage:sqlite`): Isolated per-plugin SQLite database (`execute`, `query`, `transaction`).
- **`createPluginFs(pluginId)`** (`fs:workspace-read` / `fs:workspace-write`): Workspace text & binary files (`readText`, `writeText`, `readBytes`, `writeBytes`, 8 MiB limit).
- **`notifications`**: `{ info, success, error }` to push toasts & log entries into Atelier's Notification Center.
- **`dialogs`**: `{ open, save }` native OS file pickers.
- **`clipboard`**: `{ writeText }` clipboard helper.
- **`events`**: `{ on, emit }` lightweight pub/sub event bus.

### Declarative UI Slots on `AtelierModule`
Plugins never need to edit core files (`TitleBar.tsx`, `StatusBar.tsx`, `Sidebar.tsx`, or `buildPaletteItems.tsx`):
- `sidebar` & `tab` + `renderPane`: Registers a Sidebar entry, Tab bar view, and automatic Command Palette `Open <Plugin>` entry.
- `titleBarActions`: Renders buttons in the TitleBar while enabled.
- `statusBarItems`: Renders left- or right-aligned pills in the StatusBar while enabled.
- `contextActions` / `quickActions`: Adds right-click menu items and Quick Actions.
- `renderEditor` / `renderModal`: Provides inline file editors and plugin-owned modals.
- `onKeyDown` / `onActivate(ctx)` / `onDeactivate()`: Global shortcuts and lifecycle hooks.

```js
// Example: using isolated per-plugin SQLite (requires "storage:sqlite" permission)
const db = window.__ATELIER_SDK__.createPluginDb(PLUGIN_ID);
await db.execute(
  "CREATE TABLE IF NOT EXISTS entries (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL)"
);
await db.transaction([
  { sql: "INSERT INTO entries (title) VALUES (?1)", params: ["Draft 1"] },
  { sql: "INSERT INTO entries (title) VALUES (?1)", params: ["Draft 2"] },
]);
const rows = await db.query("SELECT id, title FROM entries ORDER BY id DESC");
```

```js
// index.js (ESM)
const sdk = window.__ATELIER_SDK__;
const { React, ui, definePlugin, createPluginStorage } = sdk;

const PLUGIN_ID = "com.example.hello-studio";
const storage = createPluginStorage(PLUGIN_ID);

function HelloPane({ ctx }) {
  const [count, setCount] = React.useState(0);

  React.useEffect(() => {
    storage.get("count").then((val) => {
      if (typeof val === "number") setCount(val);
    });
  }, []);

  const increment = () => {
    const next = count + 1;
    setCount(next);
    void storage.set("count", next);
  };

  return React.createElement(
    "div",
    { className: "flex-1 p-6 space-y-4", style: { backgroundColor: "var(--bg-canvas)" } },
    React.createElement("h2", { className: "text-[15px] font-medium" }, `Hello Studio (${ctx.activeWorkspace?.name ?? ""})`),
    React.createElement(ui.Button, { variant: "primary", onClick: increment }, `Clicked ${count} times`)
  );
}

export default definePlugin({
  id: PLUGIN_ID,
  code: "PLG.HELLO",
  name: "Hello Studio",
  jpName: "ハロー",
  enabled: true,
  tab: { title: "Hello Studio", icon: "sparkles", singleton: true },
  sidebar: { section: "tools", label: "Hello Studio", icon: "sparkles" },
  renderPane: (props) => React.createElement(HelloPane, props),
});
```

---

## 3. Installing & Testing Locally

1. Open **Settings → Plugins** (`Ctrl+,` or TitleBar Settings button).
2. Click **Install Folder** (for development) or **Install Package** (for `.atelier-plugin` / `.zip` archives).
3. Review the requested permissions in the confirmation modal and click **Approve & Install**.
4. Use the **Reload** button on your plugin row after rebuilding `index.js` during development.
