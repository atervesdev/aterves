import type { AtelierModule } from "../../core/types";
import { StoragePane } from "./StoragePane";

export const storageModule: AtelierModule = {
  id: "storage",
  code: "MOD.25",
  name: "Storage Inspector",
  jpName: "容量解析",
  category: "workspace",
  order: 8,
  enabled: true,
  docs: {
    summary: "Workspace disk usage breakdown, largest files table, and SHA-256 duplicate finder.",
    capabilities: [
      "Folder and file-category disk space breakdown with proportional bars",
      "Top largest files list with direct click-to-open",
      "SHA-256 duplicate finder with one-click Send Extra Copies to Ashtray",
    ],
    aiContext: "MOD.25 Storage Inspector analyzes workspace disk usage and finds exact SHA-256 duplicate files.",
  },
};

export { StoragePane };
