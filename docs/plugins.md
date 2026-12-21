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
| `storage:kv` | Scoped SQLite key-value storage (`sdk.createPluginStorage(id)`) |
| `fs:workspace-read` | Read text files strictly inside the active workspace (`sdk.createPluginFs(id).readText`) |
| `fs:workspace-write` | Write text files strictly inside the active workspace (`sdk.createPluginFs(id).writeText`) |

---

## 2. Host SDK (`window.__ATELIER_SDK__`)

External plugins share Atelier's `React` instance, UI components, and CSS theme variables (`--bg-canvas`, `--bg-surface`, `--ink-primary`, `--accent`, `--rule`) via `window.__ATELIER_SDK__`:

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
