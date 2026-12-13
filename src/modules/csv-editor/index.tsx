import type { AtelierModule } from "../../core/types";
import { openWithDefault } from "../explorer/api";
import { CsvEditorPane } from "./CsvEditorPane";

export const CSV_EXTENSIONS = ["csv", "tsv"];

export function isCsvExtension(ext: string): boolean {
  return CSV_EXTENSIONS.includes(ext.toLowerCase());
}

export const csvEditorModule: AtelierModule = {
  id: "csv-editor",
  code: "MOD.10",
  name: "CSV Editor",
  jpName: "CSVエディタ",
  enabled: true,
  contextActions: [
    {
      id: "edit-csv-in-atelier",
      moduleId: "csv-editor",
      labelKey: "ctxEditInAtelier",
      shortcut: "enter",
      accent: true,
      target: "item",
      extensions: CSV_EXTENSIONS,
      group: "core",
    },
  ],
  canEdit: (item) => item.category !== "folder" && isCsvExtension(item.ext),
  onAction: (action, item, ctx) => {
    if (action.id === "edit-csv-in-atelier" && item) {
      ctx.openInEditor(item);
    }
  },
  renderEditor: ({ item, t, inspectorOpen, onToggleInspector, onClose, ctx }) => (
    <CsvEditorPane
      t={t}
      item={item}
      onClose={onClose}
      onOpenExternal={(p) => void openWithDefault(p).catch(console.error)}
      onSaved={() => void ctx.refreshWorkspace()}
      inspectorOpen={inspectorOpen}
      onToggleInspector={onToggleInspector}
    />
  ),
};
