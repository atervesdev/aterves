import type { AtelierModule } from "../../core/types";
import { isArchiveFileName } from "../archive/api";
import { openInBrowser, openWithDefault } from "../explorer/api";
import { TextEditorPane } from "./TextEditorPane";

export const textEditorModule: AtelierModule = {
  id: "text-editor",
  code: "PLG.06",
  order: 6,
  category: "editors",
  editorPriority: 10,
  name: "Text Editor",
  jpName: "エディタ",
  enabled: true,
  docs: {
    summary: "Built-in CodeMirror 6 editor with syntax highlighting and Obsidian-style Markdown live preview.",
    capabilities: [
      "Syntax highlighting for JS/TS, Rust, Python, HTML/CSS, JSON, YAML, SQL, Markdown",
      "Obsidian-style live Markdown preview with checkboxes and headings",
      "In-file search/replace and Ctrl+S save",
    ],
    shortcuts: ["Enter", "Ctrl+S", "Ctrl+F", "Esc"],
    aiContext: "CodeMirror 6 code and Markdown live-preview editor for text and source code files.",
  },
  contextActions: [
    {
      id: "edit-in-atelier",
      moduleId: "text-editor",
      labelKey: "ctxEditInAtelier",
      shortcut: "enter",
      accent: true,
      target: "item",
      categories: ["code", "text"],
      excludeExtensions: ["csv", "tsv", "docx", "zip", "tar", "tgz", "rar"],
      group: "core",
    },
  ],
  canEdit: (item) =>
    (item.category === "code" || item.category === "text") &&
    !isArchiveFileName(item.name, item.ext),
  onAction: (action, item, ctx) => {
    if (action.id === "edit-in-atelier" && item) {
      ctx.openInEditor(item);
    }
  },
  renderEditor: ({ item, t, inspectorOpen, onToggleInspector, onClose, ctx, isActive, onDirtyChange }) => (
    <TextEditorPane
      t={t}
      item={item}
      onClose={onClose}
      onOpenExternal={(p) => void openWithDefault(p).catch(console.error)}
      onOpenInBrowser={(p) => void openInBrowser(p).catch(console.error)}
      onSaved={() => void ctx.refreshWorkspace()}
      inspectorOpen={inspectorOpen}
      onToggleInspector={onToggleInspector}
      isActive={isActive}
      onDirtyChange={onDirtyChange}
    />
  ),
};
