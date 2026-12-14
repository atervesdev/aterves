import type { AtelierModule } from "../../core/types";

export const thisPcModule: AtelierModule = {
  id: "this-pc",
  code: "MOD.32",
  order: 32,
  category: "workspace",
  name: "This PC",
  jpName: "PC・ドライブ",
  enabled: true,
  docs: {
    summary:
      "Lightweight OS drive and local filesystem browser (C:\\, D:\\, USB drives, Documents, pinned folders) without polluting workspace indexing.",
    capabilities: [
      "Browse mounted drives with live capacity telemetry, OS Quick Access folders, and custom pinned folders",
      "Open files directly inside Atelier's inline editors & media players without copying them first",
      "One-click Move or Copy into your active Workspace or Shared Library, plus Windows Recycle Bin deletion",
    ],
    shortcuts: ["Ctrl+L — Edit path address bar", "F2 — Rename", "Delete — Send to Windows Recycle Bin"],
    aiContext:
      "MOD.32 This PC lets the user browse local Windows drives, Documents, and external folders without leaving Atelier, and pull files into Workspaces or Shared Library.",
  },
};
