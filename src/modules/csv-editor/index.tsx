import type { AtelierModule } from "../../core/types";
import { openWithDefault } from "../explorer/api";
import { CsvEditorPane } from "./CsvEditorPane";

export const CSV_EXTENSIONS = ["csv", "tsv"];

export function isCsvExtension(ext: string): boolean {
  return CSV_EXTENSIONS.includes(ext.toLowerCase());
}

export const csvEditorModule: AtelierModule = {
  id: "csv-editor",
  code: "PLG.07",
  order: 7,
  category: "editors",
  editorPriority: 20,
  name: "CSV Editor",
  jpName: "CSVエディタ",
  enabled: true,
  docs: {
    summary: "Spreadsheet-style tabular editor for CSV and TSV files with inline cell editing and row/column tools.",
    capabilities: [
      "Grid view for .csv and .tsv files with keyboard navigation",
      "Add/remove rows and columns, search/filter, and instant save",
    ],
    shortcuts: ["Enter", "Ctrl+S", "Esc"],
    aiContext: "Spreadsheet grid editor for .csv and .tsv files with cell editing and row/column management.",
  },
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
  renderEditor: ({ item, t, inspectorOpen, onToggleInspector, onClose, ctx, isActive, onDirtyChange }) => (
    <CsvEditorPane
      t={t}
      item={item}
      onClose={onClose}
      onOpenExternal={(p) => void openWithDefault(p).catch(console.error)}
      onSaved={() => void ctx.refreshWorkspace()}
      inspectorOpen={inspectorOpen}
      onToggleInspector={onToggleInspector}
      isActive={isActive}
      onDirtyChange={onDirtyChange}
    />
  ),
};
