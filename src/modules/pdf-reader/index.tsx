import type { AtelierModule } from "../../core/types";
import { PdfReaderPane } from "./PdfReaderPane";

export const pdfReaderModule: AtelierModule = {
  id: "pdf-reader",
  code: "MOD.21",
  name: "PDF Reader",
  jpName: "文書閲覧",
  category: "editors",
  order: 11,
  enabled: true,
  editorPriority: 22,
  hideInspectorWhenEditing: false,
  docs: {
    summary: "Inline PDF viewer with thumbnails, zoom, text search, page extraction, and PDF merge.",
    capabilities: [
      "Render local .pdf documents inline with zoom, rotation, and page thumbnails",
      "Extract and copy text per page, plus cached full-text search in Global Search and AI",
      "Extract page ranges (e.g. 1-3, 5) or merge multiple workspace PDFs",
    ],
    aiContext: "MOD.21 PDF Reader views .pdf files inline, caches PDF text for AI search_files, and extracts/merges pages.",
  },
  canEdit: (item) => item.category !== "folder" && item.ext.toLowerCase() === "pdf",
  renderEditor: (props) => <PdfReaderPane {...props} />,
};

export { PdfReaderPane };
