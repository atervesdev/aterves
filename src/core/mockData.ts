import type { FolderNode, WorkspaceEntry, WorkspaceItem } from "./types";

export const MOCK_WORKSPACES: WorkspaceEntry[] = [
  {
    id: "WS-0001",
    name: "SHIBUYA_ZINE_04",
    jpLabel: "渋谷同人誌・第4号",
    path: "D:\\Workspaces\\shibuya_zine_04",
    memo: "雨の匂いと、静かな机。— late night edits & print spreads.",
    itemCount: 5,
  },
];

export const MOCK_FOLDERS: FolderNode[] = [
  {
    name: "00_masters",
    relPath: "00_masters",
    path: "D:\\Workspaces\\shibuya_zine_04\\00_masters",
    children: [],
  },
  {
    name: "01_stems_audio",
    relPath: "01_stems_audio",
    path: "D:\\Workspaces\\shibuya_zine_04\\01_stems_audio",
    children: [],
  },
];

export const MOCK_ITEMS: WorkspaceItem[] = [
  {
    id: "F-0001",
    index: "01",
    name: "00_masters",
    ext: "DIR",
    category: "folder",
    path: "D:\\Workspaces\\shibuya_zine_04\\00_masters",
    relPath: "00_masters",
    sizeBytes: 0,
    sizeLabel: "—",
    modified: "2026-12-13 11:42",
    tags: ["ARCHIVE"],
    note: "Final print-ready spreads and exported masters.",
  },
  {
    id: "F-0002",
    index: "02",
    name: "rain_alley_reel_04.mp4",
    ext: "MP4",
    category: "video",
    path: "D:\\Workspaces\\shibuya_zine_04\\rain_alley_reel_04.mp4",
    relPath: "rain_alley_reel_04.mp4",
    sizeBytes: 48444211,
    sizeLabel: "46.2 MB",
    modified: "2026-12-13 14:18",
    tags: ["RAW", "NEEDS-CMP"],
    note: "Handheld 24fps shot outside the quiet bar.",
    media: {
      resolution: "1920 × 1080",
      codec: "H.264 / AAC",
      fps: "23.976 FPS",
      duration: "00:42.8",
      bitrate: "9,140 kbps",
    },
  },
  {
    id: "F-0003",
    index: "03",
    name: "batch_transcode.py",
    ext: "PY",
    category: "code",
    path: "D:\\Workspaces\\shibuya_zine_04\\batch_transcode.py",
    relPath: "batch_transcode.py",
    sizeBytes: 4280,
    sizeLabel: "4.2 KB",
    modified: "2026-12-13 09:05",
    tags: ["SCRIPT"],
    note: "Two-pass bitrate calculator.",
  },
  {
    id: "F-0004",
    index: "04",
    name: "issue_04_shotlist.csv",
    ext: "CSV",
    category: "text",
    path: "D:\\Workspaces\\shibuya_zine_04\\issue_04_shotlist.csv",
    relPath: "issue_04_shotlist.csv",
    sizeBytes: 312,
    sizeLabel: "312 B",
    modified: "2026-12-13 18:20",
    tags: ["INDEX"],
    note: "Shot list and asset status ledger for Issue 04.",
  },
];
