import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Blocks,
  Compass,
  FolderOpen,
  Keyboard,
  Palette,
  Search,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import type {
  AccentMode,
  CursorMode,
  FontSizeMode,
  JpStyleMode,
  ThemeMode,
} from "../theme";
import type { Dictionary, Locale } from "../i18n";
import { getSubLabel } from "../i18n";
import type { WorkspaceEntry, WorkspaceOrganizationMode } from "../types";
import type {
  OsIntakeMode,
  OsIntakeSnapshot,
  OsIntakeSweepResult,
  SortWorkspaceResult,
} from "../../modules/library/api";
import { ZineKanjiStamp } from "./ZineArt";
import {
  getModulesSnapshot,
  getPluginSettingsSections,
  subscribeModules,
} from "../registry";
import { AppearancePage } from "./settings/AppearancePage";
import { WorkspacesPage } from "./settings/WorkspacesPage";
import { ToolsPage } from "./settings/ToolsPage";
import { ModulesPage } from "./settings/ModulesPage";
import { ShortcutsPage } from "./settings/ShortcutsPage";
import { AiPage } from "./settings/AiPage";
import type { AiSettingsConfig } from "../../modules/ai/types";
import type { CityPreference, CurrencyPreference } from "../regional";
import { getUpdaterState, subscribeUpdater } from "../updater";

export type SettingsPageId =
  | "appearance"
  | "workspaces"
  | "tools"
  | "ai"
  | "modules"
  | "shortcuts";

export interface RequestedSubTab {
  page: SettingsPageId;
  tab: string;
  nonce: number;
}

interface SettingsViewProps {
  t: Dictionary;
  locale: Locale;
  initialPage?: SettingsPageId;
  initialSubTab?: RequestedSubTab | null;
  onLocaleChange: (locale: Locale) => void;
  city: CityPreference;
  homeComparisonCity: CityPreference;
  homeCurrencies: CurrencyPreference[];
  currency: CurrencyPreference;
  dateFormat: "system" | "mdy" | "dmy" | "ymd";
  onCityChange: (city: CityPreference) => void;
  onHomeComparisonCityChange: (city: CityPreference) => void;
  onHomeCurrenciesChange: (currencies: CurrencyPreference[]) => void;
  onCurrencyChange: (currency: CurrencyPreference) => void;
  onDateFormatChange: (format: "system" | "mdy" | "dmy" | "ymd") => void;
  bilingual: boolean;
  onBilingualChange: (bilingual: boolean) => void;
  backgroundTexture: boolean;
  onBackgroundTextureChange: (enabled: boolean) => void;
  theme: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  accent: AccentMode;
  onAccentChange: (accent: AccentMode) => void;
  fontSize: FontSizeMode;
  onFontSizeChange: (size: FontSizeMode) => void;
  jpStyle: JpStyleMode;
  onJpStyleChange: (style: JpStyleMode) => void;
  cursorMode: CursorMode;
  onCursorModeChange: (mode: CursorMode) => void;
  ffmpegPath: string;
  onFfmpegPathChange: (val: string) => void;
  ffprobePath: string;
  onFfprobePathChange: (val: string) => void;
  ytDlpPath: string;
  onYtDlpPathChange: (val: string) => void;
  waifu2xPath: string;
  onWaifu2xPathChange: (val: string) => void;
  aiSettings: AiSettingsConfig;
  onUpdateAiSettings: (patch: Partial<AiSettingsConfig>) => void;
  rootDir: string | null;
  roots: string[];
  onAddRoot: (path: string) => Promise<void>;
  onSelectRoot: (path: string) => Promise<void>;
  workspaces: WorkspaceEntry[];
  activeWorkspaceId: string;
  onSelectWorkspace: (id: string) => void;
  onRemoveWorkspace: (id: string) => void;
  onToggleWorkspaceAutoTag: (id: string, enabled: boolean) => void;
  onToggleWorkspaceAutoSort: (id: string, enabled: boolean) => void;
  onSortWorkspaceNow: (id: string) => Promise<SortWorkspaceResult>;
  onChangeWorkspaceMode: (id: string, mode: WorkspaceOrganizationMode) => void;
  osIntake?: OsIntakeSnapshot;
  onUpdateOsIntakeMode?: (
    sourceId: string,
    mode: OsIntakeMode
  ) => Promise<OsIntakeSnapshot>;
  onSweepOsIntakeNow?: (
    sourceId?: string | null
  ) => Promise<OsIntakeSweepResult>;
  onBack: () => void;
  onAddWorkspace: () => void;
  onOpenOnboarding: () => void;
  onPluginDisabled?: (pluginId: string) => void;
}

const PAGES: {
  id: SettingsPageId;
  index: string;
  labelEn: string;
  labelJa: string;
  icon: typeof Palette;
}[] = [
  {
    id: "appearance",
    index: "01",
    labelEn: "Appearance",
    labelJa: "外観・言語",
    icon: Palette,
  },
  {
    id: "workspaces",
    index: "02",
    labelEn: "Workspaces",
    labelJa: "ワークスペース",
    icon: FolderOpen,
  },
  {
    id: "tools",
    index: "03",
    labelEn: "Tools & Binaries",
    labelJa: "外部ツール",
    icon: Wrench,
  },
  {
    id: "ai",
    index: "04",
    labelEn: "AI & Models",
    labelJa: "AI・モデル",
    icon: Sparkles,
  },
  {
    id: "modules",
    index: "05",
    labelEn: "Plugins",
    labelJa: "プラグイン",
    icon: Blocks,
  },
  {
    id: "shortcuts",
    index: "06",
    labelEn: "Shortcuts & About",
    labelJa: "操作・情報",
    icon: Keyboard,
  },
];

interface SettingsSearchEntry {
  id: string;
  pageId: SettingsPageId;
  subTab?: string;
  labelEn: string;
  labelJa: string;
  pathEn: string;
  pathJa: string;
  keywords: string;
}

const SETTINGS_SEARCH_INDEX: SettingsSearchEntry[] = [
  {
    id: "theme-palette",
    pageId: "appearance",
    subTab: "theme",
    labelEn: "Color Theme & Accent",
    labelJa: "カラーテーマ・アクセント",
    pathEn: "Appearance · Theme & Style",
    pathJa: "外観・言語 · テーマとスタイル",
    keywords:
      "theme dark light vesper basalt pearl classic noir blanc alabaster obsidian system accent celadon ember amber mono color palette テーマ 色 ダーク ライト",
  },
  {
    id: "ui-style",
    pageId: "appearance",
    subTab: "theme",
    labelEn: "UI Style & Japanese Typography",
    labelJa: "UIスタイル・日本語書体",
    pathEn: "Appearance · Theme & Style",
    pathJa: "外観・言語 · テーマとスタイル",
    keywords:
      "typography font style tokyo editorial shibuya street kyoto mincho neo blueprint cyber brutal 書体 明朝 フォント",
  },
  {
    id: "font-size",
    pageId: "appearance",
    subTab: "display",
    labelEn: "Font Size",
    labelJa: "文字サイズ",
    pathEn: "Appearance · Display & Input",
    pathJa: "外観・言語 · 表示と入力",
    keywords: "font size scale compact normal large text density 文字 サイズ 拡大",
  },
  {
    id: "cursor-mode",
    pageId: "appearance",
    subTab: "display",
    labelEn: "Cursor Rendering",
    labelJa: "カーソル表示",
    pathEn: "Appearance · Display & Input",
    pathJa: "外観・言語 · 表示と入力",
    keywords: "cursor pointer mouse software windows win11 aterves カーソル マウス",
  },
  {
    id: "background-texture",
    pageId: "appearance",
    subTab: "display",
    labelEn: "Background Texture & Grain",
    labelJa: "背景テクスチャ・粒子オーバーレイ",
    pathEn: "Appearance · Display & Input",
    pathJa: "外観・言語 · 表示と入力",
    keywords:
      "texture grain noise rice pattern overlay paper film background テクスチャ 粒子 背景 模様 ノイズ",
  },
  {
    id: "language-bilingual",
    pageId: "appearance",
    subTab: "region",
    labelEn: "Language & Bilingual Labels",
    labelJa: "言語・バイリンガル表記",
    pathEn: "Appearance · Language & Region",
    pathJa: "外観・言語 · 言語と地域",
    keywords: "language locale english japanese bilingual kanji labels 言語 日本語 英語 バイリンガル",
  },
  {
    id: "regional-currency",
    pageId: "appearance",
    subTab: "region",
    labelEn: "Cities, Currencies & Date Format",
    labelJa: "都市・通貨・日付形式",
    pathEn: "Appearance · Language & Region",
    pathJa: "外観・言語 · 言語と地域",
    keywords:
      "city timezone clock home currency wallet usd jpy eur idr date format mdy dmy ymd regional 都市 時刻 通貨 日付 地域",
  },
  {
    id: "workspaces-folders",
    pageId: "workspaces",
    subTab: "folders",
    labelEn: "Watched Workspaces & Modes",
    labelJa: "ワークスペース・自動整理",
    pathEn: "Workspaces · Folders",
    pathJa: "ワークスペース · フォルダ",
    keywords:
      "workspace folder virtual mode auto sort auto tag project unwatch switch ワークスペース 自動整理 自動タグ 仮想",
  },
  {
    id: "workspaces-root",
    pageId: "workspaces",
    subTab: "intake",
    labelEn: "Aterves Root & OS Intake",
    labelJa: "ルートディレクトリ・OS取り込み",
    pathEn: "Workspaces · Root & Intake",
    pathJa: "ワークスペース · ルートと取り込み",
    keywords:
      "root directory storage library intake desktop downloads pictures sweep system drive ルート 取り込み ダウンロード",
  },
  {
    id: "workspaces-backup",
    pageId: "workspaces",
    subTab: "backup",
    labelEn: "Metadata Backup & Restore",
    labelJa: "バックアップ・復元",
    pathEn: "Workspaces · Backup",
    pathJa: "ワークスペース · バックアップ",
    keywords: "backup export import restore zip json sqlite metadata バックアップ エクスポート インポート 復元",
  },
  {
    id: "tools-binaries",
    pageId: "tools",
    subTab: "binaries",
    labelEn: "Media Binaries (ffmpeg, yt-dlp, waifu2x)",
    labelJa: "メディア外部ツール",
    pathEn: "Tools & Binaries · Media Binaries",
    pathJa: "外部ツール · メディアバイナリ",
    keywords: "ffmpeg ffprobe yt-dlp ytdlp youtube waifu2x vulkan upscale video audio path winget executable",
  },
  {
    id: "ai-connection",
    pageId: "ai",
    subTab: "connection",
    labelEn: "AI Provider, Endpoint & Model",
    labelJa: "AI プロバイダー・接続・モデル",
    pathEn: "AI & Models · Connection",
    pathJa: "AI・モデル · 接続",
    keywords: "ai llm ollama openai openrouter lm studio vllm endpoint base url api key model protocol 接続 モデル",
  },
  {
    id: "ai-personalization",
    pageId: "ai",
    subTab: "personalization",
    labelEn: "System Prompt & Profile",
    labelJa: "システムプロンプト・パーソナライズ",
    pathEn: "AI & Models · Personalization",
    pathJa: "AI・モデル · パーソナライズ",
    keywords:
      "system prompt custom instruction nickname occupation about context modules auto tag code プロンプト 指示 プロフィール",
  },
  {
    id: "ai-tools",
    pageId: "ai",
    subTab: "tools",
    labelEn: "AI Tool Access",
    labelJa: "AI ツール権限",
    pathEn: "AI & Models · Tools",
    pathJa: "AI・モデル · ツール",
    keywords: "ai tool calling function access permissions ツール",
  },
  {
    id: "ai-parameters",
    pageId: "ai",
    subTab: "parameters",
    labelEn: "Sampling Parameters & Presets",
    labelJa: "生成パラメータ・プリセット",
    pathEn: "AI & Models · Parameters",
    pathJa: "AI・モデル · パラメータ",
    keywords:
      "temperature top p top k min p max tokens repeat presence frequency penalty num_ctx context window thinking qwen preset パラメータ 思考",
  },
  {
    id: "plugins-manage",
    pageId: "modules",
    subTab: "workspace",
    labelEn: "Manage & Install Plugins",
    labelJa: "プラグイン管理・インストール",
    pathEn: "Plugins · Workspace",
    pathJa: "プラグイン · 基本領域",
    keywords: "plugins modules install package folder enable disable reload uninstall vault プラグイン インストール",
  },
  {
    id: "plugins-storage",
    pageId: "modules",
    subTab: "storage",
    labelEn: "Plugin Storage & AI Context Manifest",
    labelJa: "プラグインデータ・AIコンテキスト",
    pathEn: "Plugins · Storage & Context",
    pathJa: "プラグイン · データとAI情報",
    keywords: "storage orphaned unused data clear export manifest context tokens ストレージ データ",
  },
  {
    id: "shortcuts",
    pageId: "shortcuts",
    subTab: "all",
    labelEn: "Keyboard Shortcuts",
    labelJa: "キーボードショートカット",
    pathEn: "Shortcuts & About · All",
    pathJa: "操作・情報 · すべて",
    keywords: "keyboard shortcuts hotkeys keybindings gestures ショートカット キー",
  },
  {
    id: "about",
    pageId: "shortcuts",
    subTab: "about",
    labelEn: "About & Version",
    labelJa: "バージョン・情報",
    pathEn: "Shortcuts & About · About",
    pathJa: "操作・情報 · 情報",
    keywords: "colophon version about license architecture tauri sqlite バージョン 情報",
  },
  {
    id: "updates",
    pageId: "shortcuts",
    subTab: "about",
    labelEn: "Software Updates & Release Channel",
    labelJa: "自動アップデート・リリースチャンネル",
    pathEn: "Shortcuts & About · About",
    pathJa: "操作・情報 · 情報",
    keywords:
      "update auto upgrade version check download restart prerelease alpha stable channel github signature アップデート 更新 自動更新",
  },
];

export function SettingsView({
  t,
  locale,
  initialPage = "appearance",
  initialSubTab = null,
  onLocaleChange,
  city,
  homeComparisonCity,
  homeCurrencies,
  currency,
  dateFormat,
  onCityChange,
  onHomeComparisonCityChange,
  onHomeCurrenciesChange,
  onCurrencyChange,
  onDateFormatChange,
  bilingual,
  onBilingualChange,
  backgroundTexture,
  onBackgroundTextureChange,
  theme,
  onThemeChange,
  accent,
  onAccentChange,
  fontSize,
  onFontSizeChange,
  jpStyle,
  onJpStyleChange,
  cursorMode,
  onCursorModeChange,
  ffmpegPath,
  onFfmpegPathChange,
  ffprobePath,
  onFfprobePathChange,
  ytDlpPath,
  onYtDlpPathChange,
  waifu2xPath,
  onWaifu2xPathChange,
  aiSettings,
  onUpdateAiSettings,
  rootDir,
  roots,
  onAddRoot,
  onSelectRoot,
  workspaces,
  activeWorkspaceId,
  onSelectWorkspace,
  onRemoveWorkspace,
  onToggleWorkspaceAutoTag,
  onToggleWorkspaceAutoSort,
  onSortWorkspaceNow,
  onChangeWorkspaceMode,
  osIntake,
  onUpdateOsIntakeMode,
  onSweepOsIntakeNow,
  onBack,
  onAddWorkspace,
  onOpenOnboarding,
  onPluginDisabled,
}: SettingsViewProps) {
  const [activePage, setActivePage] = useState<SettingsPageId>(initialPage);
  const [requestedSubTab, setRequestedSubTab] =
    useState<RequestedSubTab | null>(initialSubTab);
  const [searchQuery, setSearchQuery] = useState("");
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const updaterState = useSyncExternalStore(subscribeUpdater, getUpdaterState);
  const modulesSnapshot = useSyncExternalStore(
    subscribeModules,
    getModulesSnapshot
  );

  useEffect(() => {
    setActivePage(initialPage);
  }, [initialPage]);

  useEffect(() => {
    if (initialSubTab) {
      setRequestedSubTab(initialSubTab);
    }
  }, [initialSubTab?.page, initialSubTab?.tab, initialSubTab?.nonce]);

  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0 });
  }, [activePage, requestedSubTab?.nonce]);

  const currentMeta = PAGES.find((p) => p.id === activePage) ?? PAGES[0];
  const titleSub = getSubLabel("settingsTitle", locale, bilingual);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    const dynamicEntries: SettingsSearchEntry[] = getPluginSettingsSections("tools").map(
      ({ module, section }) => ({
        id: `plugin-tools-${module.id}-${section.id}`,
        pageId: "tools",
        subTab: section.id,
        labelEn: `${section.tabLabel} (${module.name})`,
        labelJa: `${section.tabJpLabel ?? section.tabLabel} (${module.name})`,
        pathEn: `Tools & Binaries · ${section.tabLabel}`,
        pathJa: `外部ツール · ${section.tabJpLabel ?? section.tabLabel}`,
        keywords: `${module.id} ${module.name} ${section.id} ${section.tabLabel} ${(section.keywords ?? []).join(" ")}`,
      })
    );
    return [...SETTINGS_SEARCH_INDEX, ...dynamicEntries].filter((entry) => {
      const haystack =
        `${entry.labelEn} ${entry.labelJa} ${entry.pathEn} ${entry.pathJa} ${entry.keywords}`.toLowerCase();
      return tokens.every((tok) => haystack.includes(tok));
    });
  }, [searchQuery, modulesSnapshot]);

  const jumpToSearchResult = (entry: SettingsSearchEntry) => {
    setActivePage(entry.pageId);
    if (entry.subTab) {
      setRequestedSubTab((prev) => ({
        page: entry.pageId,
        tab: entry.subTab!,
        nonce: (prev?.nonce ?? 0) + 1,
      }));
    }
    setSearchQuery("");
  };

  return (
    <div
      className="flex-1 flex min-h-0 overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Left Settings Navigation Rail */}
      <aside
        className="w-[196px] max-md:w-[164px] shrink-0 border-r flex flex-col overflow-hidden select-none transition-[width] duration-150"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--rule)",
        }}
      >
        {/* 46px Top Back Header matching app rhythm */}
        <div
          className="h-[46px] shrink-0 px-3 border-b flex items-center"
          style={{ borderColor: "var(--rule)" }}
        >
          <button
            type="button"
            onClick={onBack}
            className="w-full h-8 px-2 flex items-center gap-2 text-[12px] font-light rounded-[var(--ui-radius,2px)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{ color: "var(--ink-secondary)" }}
          >
            <ArrowLeft className="w-3.5 h-3.5 stroke-[1.35]" />
            <span>{t.settingsBack}</span>
          </button>
        </div>

        {/* Section Title + Quick Settings Search */}
        <div className="px-3 pt-3.5 pb-2 space-y-2.5 shrink-0">
          <div className="px-1 flex items-center gap-2">
            <span
              className="text-[10px] tracking-[0.2em] uppercase"
              style={{ color: "var(--ink-muted)" }}
            >
              {t.settingsTitle}
            </span>
            {bilingual && <ZineKanjiStamp kanji="設" label={titleSub} />}
          </div>

          <div className="relative">
            <Search
              className="w-3.5 h-3.5 stroke-[1.35] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: "var(--ink-faint)" }}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && searchQuery) {
                  e.stopPropagation();
                  setSearchQuery("");
                } else if (e.key === "Enter" && searchResults.length > 0) {
                  e.preventDefault();
                  jumpToSearchResult(searchResults[0]);
                }
              }}
              placeholder={
                locale === "ja" ? "設定を検索…" : "Find a setting…"
              }
              className="w-full h-7 pl-8 pr-7 border text-[11.5px] font-light outline-none transition-colors placeholder:text-[var(--ink-faint)]"
              style={{
                borderColor: searchQuery ? "var(--rule-strong)" : "var(--rule)",
                backgroundColor: "var(--bg-canvas)",
                color: "var(--ink-primary)",
                borderRadius: "var(--ui-radius, 2px)",
              }}
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear settings search"
                onClick={() => setSearchQuery("")}
                className="w-5 h-5 absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ color: "var(--ink-faint)" }}
              >
                <X className="w-3 h-3 stroke-[1.5]" />
              </button>
            )}
          </div>
        </div>

        {/* Page Links or Quick Search Results */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-1 space-y-0.5">
          {searchQuery.trim() ? (
            searchResults.length > 0 ? (
              <div className="space-y-0.5">
                {searchResults.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => jumpToSearchResult(entry)}
                    className="w-full px-2.5 py-2 rounded-[var(--ui-radius,2px)] text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                  >
                    <div
                      className="text-[12px] font-normal truncate"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {locale === "ja" ? entry.labelJa : entry.labelEn}
                    </div>
                    <div
                      className="text-[10px] font-light truncate mt-0.5"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      {locale === "ja" ? entry.pathJa : entry.pathEn}
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div
                className="px-3 py-6 text-center text-[11px] font-light"
                style={{ color: "var(--ink-faint)" }}
              >
                {locale === "ja"
                  ? "一致する設定がありません"
                  : "No matching settings"}
              </div>
            )
          ) : (
            PAGES.map((page) => {
              const active = page.id === activePage;
              const Icon = page.icon;
              const primary = locale === "ja" ? page.labelJa : page.labelEn;
              const secondary = bilingual
                ? locale === "ja"
                  ? page.labelEn
                  : page.labelJa
                : null;

              return (
                <button
                  key={page.id}
                  type="button"
                  onClick={() => setActivePage(page.id)}
                  className="relative w-full px-2.5 py-2 rounded-[var(--ui-radius,2px)] flex items-center gap-2.5 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                  style={{
                    backgroundColor: active ? "var(--bg-active)" : "transparent",
                    color: active ? "var(--ink-primary)" : "var(--ink-muted)",
                  }}
                >
                  {active && (
                    <span
                      className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full"
                      style={{ backgroundColor: "var(--accent)" }}
                    />
                  )}
                  <Icon
                    className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                    style={{
                      color: active ? "var(--accent)" : "var(--ink-faint)",
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <div
                      className="text-[12px] truncate"
                      style={{ fontWeight: active ? 450 : 350 }}
                    >
                      {primary}
                    </div>
                    {secondary && (
                      <div
                        className="font-jp-display text-[9.5px] tracking-[0.1em] font-extralight truncate"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        {secondary}
                      </div>
                    )}
                  </div>
                  <span
                    className="font-mono-tech text-[9px] shrink-0 opacity-60"
                    style={{
                      color: active ? "var(--accent)" : "var(--ink-faint)",
                    }}
                  >
                    {page.index}
                  </span>
                </button>
              );
            })
          )}
        </nav>

        {/* Onboarding Screen Navigation */}
        <div
          className="px-2.5 py-2 border-t shrink-0"
          style={{ borderColor: "var(--rule)" }}
        >
          <button
            type="button"
            onClick={onOpenOnboarding}
            className="w-full px-2.5 py-2 rounded-[var(--ui-radius,2px)] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Compass
                className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                style={{ color: "var(--accent)" }}
              />
              <span className="min-w-0">
                <span
                  className="block text-[12px] font-light truncate"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  {locale === "ja" ? "導入画面" : "Onboarding"}
                </span>
                {bilingual && (
                  <span
                    className="block font-jp-display text-[9.5px] tracking-[0.1em] font-extralight truncate"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {locale === "ja" ? "Onboarding" : "導入画面"}
                  </span>
                )}
              </span>
            </span>
            <ArrowUpRight
              className="w-3.5 h-3.5 stroke-[1.3] shrink-0"
              style={{ color: "var(--ink-faint)" }}
            />
          </button>
        </div>

        {/* Bottom Colophon Footnote */}
        <div
          className="px-4 py-2.5 border-t font-mono-tech text-[9.5px] flex items-center justify-between"
          style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
        >
          <span>ATERVES</span>
          <span className="inline-flex items-center gap-1.5">
            {updaterState.status.phase === "ready" && (
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: "var(--accent)" }}
                title="Update ready to install"
              />
            )}
            <span>v{updaterState.status.currentVersion}</span>
          </span>
        </div>
      </aside>

      {/* Right Content Pane */}
      <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* 46px Page Header Bar */}
        <div
          className="h-[46px] shrink-0 px-6 sm:px-10 border-b flex items-center"
          style={{ borderColor: "var(--rule)" }}
        >
          <div className="max-w-[840px] mx-auto w-full flex items-center justify-between gap-4">
            <div className="flex items-baseline gap-2.5 min-w-0">
              <span
                className="font-mono-tech text-[10px] shrink-0"
                style={{ color: "var(--accent)" }}
              >
                {currentMeta.index}
              </span>
              <h1
                className="aterves-title text-[13px] truncate"
                style={{ color: "var(--ink-primary)" }}
              >
                {locale === "ja" ? currentMeta.labelJa : currentMeta.labelEn}
              </h1>
              {bilingual && (
                <span
                  className="font-jp-display text-[10.5px] tracking-[0.12em] font-extralight truncate"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {locale === "ja" ? currentMeta.labelEn : currentMeta.labelJa}
                </span>
              )}
            </div>

            <span
              className="font-mono-tech text-[9.5px] shrink-0"
              style={{ color: "var(--ink-faint)" }}
            >
              ESC
            </span>
          </div>
        </div>

        {/* Scrollable Page Body */}
        <div
          ref={scrollContainerRef}
          className="flex-1 overflow-y-auto px-4 sm:px-6 md:px-10 py-4 sm:py-5 pb-10"
        >
          <div className="max-w-[840px] mx-auto w-full">
            {activePage === "appearance" && (
              <AppearancePage
                t={t}
                locale={locale}
                requestedSubTab={
                  requestedSubTab?.page === "appearance"
                    ? requestedSubTab
                    : undefined
                }
                onLocaleChange={onLocaleChange}
                city={city}
                homeComparisonCity={homeComparisonCity}
                homeCurrencies={homeCurrencies}
                currency={currency}
                dateFormat={dateFormat}
                onCityChange={onCityChange}
                onHomeComparisonCityChange={onHomeComparisonCityChange}
                onHomeCurrenciesChange={onHomeCurrenciesChange}
                onCurrencyChange={onCurrencyChange}
                onDateFormatChange={onDateFormatChange}
                bilingual={bilingual}
                onBilingualChange={onBilingualChange}
                backgroundTexture={backgroundTexture}
                onBackgroundTextureChange={onBackgroundTextureChange}
                theme={theme}
                onThemeChange={onThemeChange}
                accent={accent}
                onAccentChange={onAccentChange}
                fontSize={fontSize}
                onFontSizeChange={onFontSizeChange}
                jpStyle={jpStyle}
                onJpStyleChange={onJpStyleChange}
                cursorMode={cursorMode}
                onCursorModeChange={onCursorModeChange}
              />
            )}

            {activePage === "workspaces" && (
              <WorkspacesPage
                t={t}
                requestedSubTab={
                  requestedSubTab?.page === "workspaces"
                    ? requestedSubTab
                    : undefined
                }
                rootDir={rootDir}
                roots={roots}
                onAddRoot={onAddRoot}
                onSelectRoot={onSelectRoot}
                workspaces={workspaces}
                activeWorkspaceId={activeWorkspaceId}
                onSelectWorkspace={onSelectWorkspace}
                onAddWorkspace={onAddWorkspace}
                onChangeRoot={onOpenOnboarding}
                onRemoveWorkspace={onRemoveWorkspace}
                onToggleAutoTag={onToggleWorkspaceAutoTag}
                onToggleAutoSort={onToggleWorkspaceAutoSort}
                onSortWorkspaceNow={onSortWorkspaceNow}
                onChangeOrganizationMode={onChangeWorkspaceMode}
                osIntake={osIntake}
                onUpdateOsIntakeMode={onUpdateOsIntakeMode}
                onSweepOsIntakeNow={onSweepOsIntakeNow}
              />
            )}

            {activePage === "tools" && (
              <ToolsPage
                requestedSubTab={
                  requestedSubTab?.page === "tools"
                    ? requestedSubTab
                    : undefined
                }
                ffmpegPath={ffmpegPath}
                onFfmpegPathChange={onFfmpegPathChange}
                ffprobePath={ffprobePath}
                onFfprobePathChange={onFfprobePathChange}
                ytDlpPath={ytDlpPath}
                onYtDlpPathChange={onYtDlpPathChange}
                waifu2xPath={waifu2xPath}
                onWaifu2xPathChange={onWaifu2xPathChange}
              />
            )}

            {activePage === "ai" && (
              <AiPage
                requestedSubTab={
                  requestedSubTab?.page === "ai" ? requestedSubTab : undefined
                }
                aiSettings={aiSettings}
                onUpdateAiSettings={onUpdateAiSettings}
              />
            )}

            {activePage === "modules" && (
              <ModulesPage
                bilingual={bilingual}
                requestedSubTab={
                  requestedSubTab?.page === "modules"
                    ? requestedSubTab
                    : undefined
                }
                onPluginDisabled={onPluginDisabled}
              />
            )}

            {activePage === "shortcuts" && (
              <ShortcutsPage
                requestedSubTab={
                  requestedSubTab?.page === "shortcuts"
                    ? requestedSubTab
                    : undefined
                }
              />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
