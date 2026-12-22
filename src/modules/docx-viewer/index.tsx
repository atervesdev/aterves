import type { AtelierModule } from "../../core/types";
import { DocxViewerPane } from "./DocxViewerPane";

export const DOCX_EXTENSIONS = ["docx"];

export function isDocxExtension(ext: string): boolean {
  return DOCX_EXTENSIONS.includes(ext.toLowerCase());
}

export const docxViewerModule: AtelierModule = {
  id: "docx-viewer",
  code: "PLG.34",
  name: "DOCX Viewer",
  jpName: "ワード閲覧",
  category: "editors",
  order: 11.5,
  enabled: true,
  editorPriority: 22,
  hideInspectorWhenEditing: false,
  docs: {
    summary:
      "Inline Word (.docx) document viewer with page/flow layouts, outline navigation, zoom, in-document find, and cached text search.",
    capabilities: [
      "Render local .docx files inline with Word page layout, tables, images, headers, footers, and footnotes",
      "Switch between paginated Page mode and responsive Flow mode with zoom and Fit Width",
      "Navigate via auto-detected heading outline, search live with Ctrl+F, and copy extracted text",
      "Caches DOCX text for Global Search, Workspace Search, and AI file previews",
    ],
    shortcuts: ["Enter", "Ctrl+F", "Ctrl++", "Ctrl+-", "Ctrl+0"],
    aiContext:
      "PLG.34 DOCX Viewer renders .docx Word documents inline (read-only) with outline, zoom, live find, and caches DOCX text for AI search_files.",
  },
  contextActions: [
    {
      id: "view-docx-in-atelier",
      moduleId: "docx-viewer",
      label: "View in Atelier",
      shortcut: "enter",
      accent: true,
      target: "item",
      extensions: DOCX_EXTENSIONS,
      group: "core",
    },
  ],
  canEdit: (item) => item.category !== "folder" && isDocxExtension(item.ext),
  onAction: (action, item, ctx) => {
    if (action.id === "view-docx-in-atelier" && item) {
      ctx.openInEditor(item);
    }
  },
  renderEditor: (props) => <DocxViewerPane {...props} />,
};

export { DocxViewerPane };
