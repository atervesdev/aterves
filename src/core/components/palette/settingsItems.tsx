import {
  ArrowDownToLine,
  Blocks,
  FolderOpen,
  Globe,
  Keyboard,
  Languages,
  MousePointer2,
  Palette,
  PanelRight,
  RotateCw,
  Settings,
  Sparkles,
  SunMoon,
  Type,
  Wrench,
} from "lucide-react";
import type {
  AccentMode,
  CursorMode,
  FontSizeMode,
  ThemeMode,
} from "../../theme";
import {
  checkForUpdates,
  getUpdaterState,
  requestRestartToUpdate,
} from "../../updater";
import type { PaletteItem } from "../CommandPalette";
import type { SettingsPageId } from "../SettingsView";
import { PALETTE_ICON_CLS, type PaletteBuilderContext } from "./types";

const SETTINGS_PAGES: {
  id: SettingsPageId;
  en: string;
  ja: string;
  icon: typeof Settings;
}[] = [
  { id: "appearance", en: "Appearance", ja: "外観・言語", icon: Palette },
  { id: "workspaces", en: "Workspaces", ja: "ワークスペース", icon: FolderOpen },
  { id: "tools", en: "Tools & Binaries", ja: "外部ツール", icon: Wrench },
  { id: "ai", en: "AI & Models", ja: "AI・モデル", icon: Sparkles },
  { id: "modules", en: "Plugins", ja: "プラグイン", icon: Blocks },
  { id: "shortcuts", en: "Shortcuts & About", ja: "操作・情報", icon: Keyboard },
];

export function buildSettingsPageAndUpdateItems(
  ctx: PaletteBuilderContext
): PaletteItem[] {
  const { p } = ctx;
  const result: PaletteItem[] = [];

  for (const page of SETTINGS_PAGES) {
    const PageIcon = page.icon;
    const label =
      p.locale === "en"
        ? `${p.t.settingsTitle}: ${page.en}`
        : `${p.t.settingsTitle}: ${page.ja}`;
    result.push({
      id: `nav:settings:${page.id}`,
      section: "navigation",
      filterKind: "command",
      label,
      subLabel: p.bilingual
        ? p.locale === "en"
          ? page.ja
          : page.en
        : undefined,
      keywords: [
        "settings",
        "preferences",
        "環境設定",
        page.en,
        page.ja,
        page.id,
      ],
      icon: <PageIcon className={PALETTE_ICON_CLS} />,
      run: () => p.onOpenSettings(page.id),
    });
  }

  // Software Updates commands
  const upd = getUpdaterState().status;
  if (upd.phase === "ready" && upd.release) {
    result.push({
      id: "cmd:updater:restart",
      section: "commands",
      filterKind: "command",
      label: `Restart & Update to v${upd.release.version}`,
      subLabel: "Install verified Aterves update seamlessly",
      keywords: [
        "update",
        "upgrade",
        "restart",
        "install",
        "アップデート",
        "更新",
        "再起動",
      ],
      badge: "READY",
      icon: <RotateCw className={PALETTE_ICON_CLS} />,
      run: () => requestRestartToUpdate(),
    });
  }
  result.push({
    id: "cmd:updater:check",
    section: "commands",
    filterKind: "command",
    label: "Check for Updates",
    subLabel: `Current: v${upd.currentVersion}`,
    keywords: [
      "update",
      "upgrade",
      "version",
      "release",
      "check",
      "アップデート",
      "更新確認",
    ],
    icon: <ArrowDownToLine className={PALETTE_ICON_CLS} />,
    run: () => void checkForUpdates({ silent: false }),
  });

  return result;
}

export function buildAppearanceItems(
  ctx: PaletteBuilderContext
): PaletteItem[] {
  const { p, otherDict } = ctx;
  const result: PaletteItem[] = [];

  result.push({
    id: "ui:toggle-inspector",
    section: "appearance",
    filterKind: "command",
    label: p.t.paletteToggleInspector,
    keywords: [
      otherDict.paletteToggleInspector,
      "inspector",
      "dossier",
      "sidebar",
      "panel",
    ],
    badge: p.inspectorOpen ? "ON" : "OFF",
    icon: <PanelRight className={PALETTE_ICON_CLS} />,
    run: () => p.onToggleInspector(),
  });

  const themes: { id: ThemeMode; label: string; other: string }[] = [
    {
      id: "vesper-basalt",
      label: p.t.themeVesperBasalt,
      other: otherDict.themeVesperBasalt,
    },
    {
      id: "vesper-pearl",
      label: p.t.themeVesperPearl,
      other: otherDict.themeVesperPearl,
    },
    {
      id: "obsidian-smoke",
      label: p.t.themeObsidianSmoke,
      other: otherDict.themeObsidianSmoke,
    },
    {
      id: "alabaster-paper",
      label: p.t.themeAlabasterPaper,
      other: otherDict.themeAlabasterPaper,
    },
    { id: "system", label: p.t.themeSystem, other: otherDict.themeSystem },
  ];
  for (const th of themes) {
    result.push({
      id: `ui:theme:${th.id}`,
      section: "appearance",
      filterKind: "command",
      label: `${p.t.settingsTheme}: ${th.label}`,
      keywords: ["theme", "テーマ", th.id, th.label, th.other],
      badge: p.theme === th.id ? "ACTIVE" : undefined,
      icon: <SunMoon className={PALETTE_ICON_CLS} />,
      run: () => p.onThemeChange(th.id),
    });
  }

  const accents: { id: AccentMode; label: string; other: string }[] = [
    { id: "celadon", label: p.t.accentCeladon, other: otherDict.accentCeladon },
    { id: "ember", label: p.t.accentEmber, other: otherDict.accentEmber },
    { id: "amber", label: p.t.accentAmber, other: otherDict.accentAmber },
    { id: "mono", label: p.t.accentMono, other: otherDict.accentMono },
  ];
  for (const ac of accents) {
    result.push({
      id: `ui:accent:${ac.id}`,
      section: "appearance",
      filterKind: "command",
      label: `${p.t.settingsAccent}: ${ac.label}`,
      keywords: ["accent", "color", "アクセント", ac.id, ac.label, ac.other],
      badge: p.accent === ac.id ? "ACTIVE" : undefined,
      icon: <Palette className={PALETTE_ICON_CLS} />,
      run: () => p.onAccentChange(ac.id),
    });
  }

  const fontSizes: { id: FontSizeMode; label: string; other: string }[] = [
    { id: "small", label: p.t.fontSizeSmall, other: otherDict.fontSizeSmall },
    {
      id: "normal",
      label: p.t.fontSizeNormal,
      other: otherDict.fontSizeNormal,
    },
    { id: "large", label: p.t.fontSizeLarge, other: otherDict.fontSizeLarge },
  ];
  for (const fs of fontSizes) {
    result.push({
      id: `ui:fontsize:${fs.id}`,
      section: "appearance",
      filterKind: "command",
      label: `${p.t.settingsFontSize}: ${fs.label}`,
      keywords: ["font", "size", "text", "文字サイズ", fs.id, fs.label, fs.other],
      badge: p.fontSize === fs.id ? "ACTIVE" : undefined,
      icon: <Type className={PALETTE_ICON_CLS} />,
      run: () => p.onFontSizeChange(fs.id),
    });
  }

  const cursorModes: { id: CursorMode; label: string; other: string }[] = [
    { id: "aterves", label: p.t.cursorAterves, other: otherDict.cursorAterves },
    {
      id: "aterves-large",
      label: p.t.cursorAtervesLarge,
      other: otherDict.cursorAtervesLarge,
    },
    { id: "system", label: p.t.cursorSystem, other: otherDict.cursorSystem },
  ];
  for (const cm of cursorModes) {
    result.push({
      id: `ui:cursor:${cm.id}`,
      section: "appearance",
      filterKind: "command",
      label: `${p.t.settingsCursor}: ${cm.label}`,
      keywords: [
        "cursor",
        "pointer",
        "mouse",
        "windows",
        "カーソル",
        "マウス",
        cm.id,
        cm.label,
        cm.other,
      ],
      badge: p.cursorMode === cm.id ? "ACTIVE" : undefined,
      icon: <MousePointer2 className={PALETTE_ICON_CLS} />,
      run: () => p.onCursorModeChange(cm.id),
    });
  }

  result.push(
    {
      id: "ui:locale:en",
      section: "appearance",
      filterKind: "command",
      label: `${p.t.settingsLanguage}: English`,
      keywords: ["language", "english", "en", "言語", "英語"],
      badge: p.locale === "en" ? "ACTIVE" : undefined,
      icon: <Globe className={PALETTE_ICON_CLS} />,
      run: () => p.onLocaleChange("en"),
    },
    {
      id: "ui:locale:ja",
      section: "appearance",
      filterKind: "command",
      label: `${p.t.settingsLanguage}: 日本語`,
      keywords: ["language", "japanese", "ja", "jp", "言語", "日本語"],
      badge: p.locale === "ja" ? "ACTIVE" : undefined,
      icon: <Globe className={PALETTE_ICON_CLS} />,
      run: () => p.onLocaleChange("ja"),
    },
    {
      id: "ui:toggle-bilingual",
      section: "appearance",
      filterKind: "command",
      label: p.t.settingsBilingual,
      keywords: [otherDict.settingsBilingual, "bilingual", "en/jp", "併記"],
      badge: p.bilingual ? "ON" : "OFF",
      icon: <Languages className={PALETTE_ICON_CLS} />,
      run: () => p.onBilingualChange(!p.bilingual),
    }
  );

  return result;
}
