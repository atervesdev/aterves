import type { ReactNode } from "react";
import {
  FileText,
  Film,
  Flame,
  FolderOpen,
  Home,
  Image as ImageIcon,
  Lock,
  Monitor,
  Music,
  Sparkles,
  StickyNote,
} from "lucide-react";
import { isModuleEnabled } from "../../registry";
import type { LibraryBucket } from "../../types";
import type { PaletteItem } from "../CommandPalette";
import { PALETTE_ICON_CLS, type PaletteBuilderContext } from "./types";

export function buildNavigationItems(
  ctx: PaletteBuilderContext
): PaletteItem[] {
  const { p, otherDict } = ctx;
  const result: PaletteItem[] = [];

  if (p.onOpenThisPc && (!p.thisPcOpen || p.screen === "settings")) {
    result.push({
      id: "nav:this-pc",
      section: "navigation",
      filterKind: "place",
      label: p.t.thisPcTitle || "This PC",
      subLabel: p.bilingual
        ? otherDict.thisPcTitle
        : "Browse local drives, Documents & pinned folders",
      keywords: [
        otherDict.thisPcTitle,
        "this pc",
        "computer",
        "drives",
        "c:",
        "d:",
        "explorer",
        "usb",
        "documents",
        "disk",
        "PC",
        "ドライブ",
      ],
      icon: <Monitor className={PALETTE_ICON_CLS} />,
      run: () => p.onOpenThisPc?.(),
    });
  }

  if (p.activeWorkspace && (!p.homeOpen || p.screen === "settings")) {
    result.push({
      id: "nav:home",
      section: "navigation",
      filterKind: "place",
      label: p.t.paletteOpenHome,
      subLabel: p.bilingual ? otherDict.homeTitle : undefined,
      keywords: [
        otherDict.paletteOpenHome,
        otherDict.homeTitle,
        "home",
        "overview",
        "dashboard",
        "weather",
        "currency",
        "clock",
        "ホーム",
        "概観",
      ],
      icon: <Home className={PALETTE_ICON_CLS} />,
      run: () => p.onOpenHome(),
    });
  }

  if (
    p.screen === "settings" ||
    p.homeOpen ||
    p.ashtrayOpen ||
    p.notesOpen ||
    p.aiOpen ||
    Boolean(p.moduleCtx.activePluginId) ||
    p.editingItemId
  ) {
    result.push({
      id: "nav:explorer",
      section: "navigation",
      filterKind: "command",
      label:
        p.screen === "settings"
          ? p.t.paletteBackToWorkspace
          : p.t.paletteOpenExplorer,
      keywords: [
        otherDict.paletteBackToWorkspace,
        otherDict.paletteOpenExplorer,
        "explorer",
        "workspace",
        "files",
        "back",
      ],
      icon: <FolderOpen className={PALETTE_ICON_CLS} />,
      run: () => p.onOpenExplorer(),
    });
  }

  if (p.activeWorkspace) {
    result.push(
      {
        id: "nav:ai",
        section: "navigation",
        filterKind: "place",
        label: p.t.aiTitle,
        subLabel: p.bilingual ? otherDict.aiTitle : undefined,
        keywords: [
          otherDict.aiTitle,
          "ai",
          "chat",
          "ollama",
          "llm",
          "openai",
          "gpt",
          "qwen",
        ],
        badge: p.aiCount > 0 ? String(p.aiCount) : undefined,
        shortcut: "Ctrl+Shift+A",
        icon: <Sparkles className={PALETTE_ICON_CLS} />,
        run: () => p.onOpenAi(),
      },
      {
        id: "nav:notes",
        section: "navigation",
        filterKind: "place",
        label: p.t.notesTitle,
        subLabel: p.bilingual ? otherDict.notesTitle : undefined,
        keywords: [
          otherDict.notesTitle,
          "notes",
          "memo",
          "markdown",
          "quick note",
        ],
        badge: p.notesCount > 0 ? String(p.notesCount) : undefined,
        icon: <StickyNote className={PALETTE_ICON_CLS} />,
        run: () => p.onOpenNotes(),
      }
    );

    if (isModuleEnabled("vault")) {
      result.push({
        id: "nav:vault",
        section: "navigation",
        filterKind: "place",
        label: p.t.vaultTitle,
        subLabel: p.bilingual ? otherDict.vaultTitle : undefined,
        keywords: [
          otherDict.vaultTitle,
          "vault",
          "password",
          "secret",
          "e2ee",
          "totp",
          "env",
          "keys",
          "files",
          "bitwarden",
        ],
        badge: p.vaultUnlocked ? "UNLOCKED" : "LOCKED",
        icon: <Lock className={PALETTE_ICON_CLS} />,
        run: () => p.onOpenVault(),
      });

      if (p.vaultUnlocked) {
        result.push({
          id: "vault:lock",
          section: "commands",
          filterKind: "command",
          label: "Lock Vault",
          subLabel: p.bilingual ? "金庫を施錠" : undefined,
          keywords: ["vault", "lock", "security", "password", "施錠"],
          shortcut: "Ctrl+Shift+L",
          icon: <Lock className={PALETTE_ICON_CLS} />,
          run: () => p.onLockVault(),
        });
      }
    }

    if (p.onOpenLibraryBucket) {
      const openLib = p.onOpenLibraryBucket;
      const libEntries: {
        bucket: LibraryBucket;
        label: string;
        sub: string;
        count: number;
        keywords: string[];
        icon: ReactNode;
      }[] = [
        {
          bucket: "documents",
          label: p.t.libraryDocuments,
          sub: otherDict.libraryDocuments,
          count: p.libraryCounts?.documents ?? 0,
          keywords: [
            "library",
            "documents",
            "pdf",
            "docs",
            "markdown",
            "文書",
            "書庫",
          ],
          icon: <FileText className={PALETTE_ICON_CLS} />,
        },
        {
          bucket: "pictures",
          label: p.t.libraryPictures,
          sub: otherDict.libraryPictures,
          count: p.libraryCounts?.pictures ?? 0,
          keywords: ["library", "pictures", "images", "photos", "画像", "書庫"],
          icon: <ImageIcon className={PALETTE_ICON_CLS} />,
        },
        {
          bucket: "audio",
          label: p.t.libraryAudio,
          sub: otherDict.libraryAudio,
          count: p.libraryCounts?.audio ?? 0,
          keywords: ["library", "audio", "music", "sound", "音声", "書庫"],
          icon: <Music className={PALETTE_ICON_CLS} />,
        },
        {
          bucket: "videos",
          label: p.t.libraryVideos,
          sub: otherDict.libraryVideos,
          count: p.libraryCounts?.videos ?? 0,
          keywords: ["library", "videos", "movies", "clips", "映像", "書庫"],
          icon: <Film className={PALETTE_ICON_CLS} />,
        },
      ];
      for (const entry of libEntries) {
        result.push({
          id: `nav:library-${entry.bucket}`,
          section: "navigation",
          filterKind: "place",
          label: `${p.t.sidebarLibrary}: ${entry.label}`,
          subLabel: p.bilingual ? entry.sub : undefined,
          keywords: [entry.sub, ...entry.keywords],
          badge: entry.count > 0 ? String(entry.count) : undefined,
          icon: entry.icon,
          run: () => openLib(entry.bucket),
        });
      }
    }

    result.push({
      id: "nav:ashtray",
      section: "navigation",
      filterKind: "place",
      label: p.t.ashtrayTitle,
      subLabel: p.bilingual ? otherDict.ashtrayTitle : undefined,
      keywords: [otherDict.ashtrayTitle, "ashtray", "trash", "deleted", "ash"],
      badge: p.ashtrayCount > 0 ? String(p.ashtrayCount) : undefined,
      icon: <Flame className={PALETTE_ICON_CLS} />,
      run: () => p.onOpenAshtray(),
    });
  }

  return result;
}
