import type { AtelierModule } from "../../core/types";
import { openInBrowser, openWithDefault } from "../explorer/api";
import { TextEditorPane } from "./TextEditorPane";

export const textEditorModule: AtelierModule = {
  id: "text-editor",
  code: "MOD.05",
  name: "Text Editor",
  jpName: "エディタ",
  enabled: true,
  contextActions: [
    {
      id: "edit-in-atelier",
      moduleId: "text-editor",
      labelKey: "ctxEditInAtelier",
      shortcut: "enter",
      accent: true,
      target: "item",
      categories: ["code", "text"],
      excludeExtensions: ["csv", "tsv"],
      group: "core",
    },
  ],
  canEdit: (item) => item.category === "code" || item.category === "text",
  onAction: (action, item, ctx) => {
    if (action.id === "edit-in-atelier" && item) {
      ctx.openInEditor(item);
    }
  },
  renderEditor: ({ item, t, inspectorOpen, onToggleInspector, onClose, ctx }) => (
    <TextEditorPane
      t={t}
      item={item}
      onClose={onClose}
      onOpenExternal={(p) => void openWithDefault(p).catch(console.error)}
      onOpenInBrowser={(p) => void openInBrowser(p).catch(console.error)}
      onSaved={() => void ctx.refreshWorkspace()}
      inspectorOpen={inspectorOpen}
      onToggleInspector={onToggleInspector}
    />
  ),
};
