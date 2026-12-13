import type { AtelierModule, ContextAction, FileCategory } from "./types";

const registeredModules: AtelierModule[] = [
  {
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
        categories: ["code", "text", "image"],
        group: "core",
      },
    ],
  },
  {
    id: "explorer",
    code: "MOD.01",
    name: "Explorer",
    jpName: "閲覧",
    enabled: true,
    contextActions: [
      {
        id: "open-in-browser",
        moduleId: "explorer",
        labelKey: "ctxOpenInBrowser",
        target: "item",
        extensions: ["html", "htm"],
        group: "core",
      },
      {
        id: "open-default",
        moduleId: "explorer",
        labelKey: "ctxOpenDefault",
        target: "item",
        group: "core",
      },
      {
        id: "copy-path",
        moduleId: "explorer",
        labelKey: "ctxCopyPath",
        shortcut: "ctrl+c",
        target: "both",
        group: "core",
      },
      {
        id: "reveal-explorer",
        moduleId: "explorer",
        labelKey: "ctxRevealExplorer",
        shortcut: "alt+r",
        target: "both",
        group: "core",
      },
      {
        id: "open-in-terminal",
        moduleId: "explorer",
        labelKey: "ctxOpenInTerminal",
        shortcut: "alt+t",
        target: "both",
        group: "core",
      },
      {
        id: "rename",
        moduleId: "explorer",
        labelKey: "ctxRename",
        shortcut: "f2",
        target: "item",
        group: "core",
      },
    ],
  },
  {
    id: "quick-create",
    code: "MOD.02",
    name: "Quick Create",
    jpName: "雛形生成",
    enabled: true,
    contextActions: [
      {
        id: "new-file",
        moduleId: "quick-create",
        labelKey: "ctxNewFile",
        shortcut: "ctrl+n",
        target: "both",
        group: "create",
      },
    ],
  },
  {
    id: "media-ffmpeg",
    code: "MOD.04",
    name: "FFmpeg Media",
    jpName: "映像圧縮",
    enabled: true,
    contextActions: [
      {
        id: "cat-media",
        moduleId: "media-ffmpeg",
        labelKey: "ctxMedia",
        accent: true,
        target: "item",
        categories: ["video", "audio", "image"],
        group: "media",
        children: [
          {
            id: "open-ffmpeg-studio",
            moduleId: "media-ffmpeg",
            labelKey: "ctxOpenFfmpegStudio",
            accent: true,
            categories: ["video", "audio"],
            group: "media",
          },
          {
            id: "open-image-studio",
            moduleId: "media-ffmpeg",
            labelKey: "ctxOpenImageStudio",
            accent: true,
            categories: ["image"],
            group: "media",
          },
          {
            id: "cat-compress",
            moduleId: "media-ffmpeg",
            labelKey: "ctxCompress",
            categories: ["video", "audio"],
            group: "media",
            children: [
              {
                id: "compress-8mb",
                moduleId: "media-ffmpeg",
                labelKey: "ctxCompressTarget8mb",
                shortcut: "8mb",
                accent: true,
                group: "media",
              },
              {
                id: "compress-25mb",
                moduleId: "media-ffmpeg",
                labelKey: "ctxCompressTarget25mb",
                shortcut: "25mb",
                group: "media",
              },
              {
                id: "compress-50mb",
                moduleId: "media-ffmpeg",
                labelKey: "ctxCompressTarget50mb",
                shortcut: "50mb",
                group: "media",
              },
            ],
          },
          {
            id: "cat-convert",
            moduleId: "media-ffmpeg",
            labelKey: "ctxConvert",
            categories: ["video", "audio", "image"],
            group: "media",
            children: [
              {
                id: "convert-mp4",
                moduleId: "media-ffmpeg",
                label: "MP4 (H.264)",
                shortcut: ".mp4",
                categories: ["video"],
                group: "media",
              },
              {
                id: "convert-webm",
                moduleId: "media-ffmpeg",
                label: "WebM (VP9)",
                shortcut: ".webm",
                categories: ["video"],
                group: "media",
              },
              {
                id: "convert-mp3",
                moduleId: "media-ffmpeg",
                label: "MP3 Audio",
                shortcut: ".mp3",
                categories: ["video", "audio"],
                group: "media",
              },
              {
                id: "convert-webp",
                moduleId: "media-ffmpeg",
                label: "WebP Image",
                shortcut: ".webp",
                categories: ["image"],
                group: "media",
              },
              {
                id: "convert-jpg",
                moduleId: "media-ffmpeg",
                label: "JPEG Image",
                shortcut: ".jpg",
                categories: ["image"],
                group: "media",
              },
              {
                id: "convert-png",
                moduleId: "media-ffmpeg",
                label: "PNG Lossless",
                shortcut: ".png",
                categories: ["image"],
                group: "media",
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "metadata",
    code: "MOD.03",
    name: "Metadata DB",
    jpName: "台帳管理",
    enabled: true,
    contextActions: [
      {
        id: "cat-metadata",
        moduleId: "metadata",
        labelKey: "ctxMetadata",
        target: "item",
        group: "metadata",
        children: [
          {
            id: "meta-edit",
            moduleId: "metadata",
            labelKey: "metaEdit",
            shortcut: "e",
            group: "metadata",
          },
          {
            id: "cat-quick-tag",
            moduleId: "metadata",
            labelKey: "ctxQuickTag",
            group: "metadata",
            children: [
              { id: "tag:RAW", moduleId: "metadata", label: "raw", group: "metadata" },
              { id: "tag:ZINE", moduleId: "metadata", label: "zine", group: "metadata" },
              { id: "tag:MASTER", moduleId: "metadata", label: "master", group: "metadata" },
              { id: "tag:ARCHIVE", moduleId: "metadata", label: "archive", group: "metadata" },
              { id: "tag:NEEDS-CMP", moduleId: "metadata", label: "needs-cmp", group: "metadata" },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "ashtray",
    code: "MOD.06",
    name: "Ashtray",
    jpName: "灰皿",
    enabled: true,
    contextActions: [
      {
        id: "flick-to-ash",
        moduleId: "ashtray",
        labelKey: "ctxFlickToAsh",
        shortcut: "del",
        accent: true,
        target: "item",
        group: "danger",
      },
    ],
  },
];

export function getModules(): AtelierModule[] {
  return registeredModules;
}

function filterTree(
  nodes: ContextAction[],
  target: "item" | "background",
  category?: FileCategory,
  ext?: string
): ContextAction[] {
  const extLower = ext?.toLowerCase();
  const result: ContextAction[] = [];
  for (const node of nodes) {
    const nodeTarget = node.target ?? "both";
    if (nodeTarget !== "both" && nodeTarget !== target) continue;
    if (node.categories && (!category || !node.categories.includes(category))) {
      continue;
    }
    if (node.extensions && (!extLower || !node.extensions.includes(extLower))) {
      continue;
    }
    if (node.children) {
      const filteredChildren = filterTree(node.children, target, category, extLower);
      if (filteredChildren.length === 0) continue;
      result.push({ ...node, children: filteredChildren });
    } else {
      result.push(node);
    }
  }
  return result;
}

export function getContextActionsFor(
  target: "item" | "background",
  category?: FileCategory,
  ext?: string
): ContextAction[] {
  const all = registeredModules
    .filter((m) => m.enabled)
    .flatMap((m) => m.contextActions);
  return filterTree(all, target, category, ext);
}
