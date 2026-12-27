import {
  Blocks,
  FolderOpen,
  Keyboard,
  Palette,
  Sparkles,
  Wrench,
} from "lucide-react";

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

export interface SettingsPageMeta {
  id: SettingsPageId;
  index: string;
  labelEn: string;
  labelJa: string;
  icon: typeof Palette;
}

export const SETTINGS_PAGES: SettingsPageMeta[] = [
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

export interface SettingsSearchEntry {
  id: string;
  pageId: SettingsPageId;
  subTab?: string;
  labelEn: string;
  labelJa: string;
  pathEn: string;
  pathJa: string;
  keywords: string;
}

export const SETTINGS_SEARCH_INDEX: SettingsSearchEntry[] = [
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
    keywords:
      "language locale english japanese bilingual kanji labels 言語 日本語 英語 バイリンガル",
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
    keywords:
      "backup export import restore zip json sqlite metadata バックアップ エクスポート インポート 復元",
  },
  {
    id: "tools-binaries",
    pageId: "tools",
    subTab: "binaries",
    labelEn: "Media Binaries (ffmpeg, yt-dlp, waifu2x)",
    labelJa: "メディア外部ツール",
    pathEn: "Tools & Binaries · Media Binaries",
    pathJa: "外部ツール · メディアバイナリ",
    keywords:
      "ffmpeg ffprobe yt-dlp ytdlp youtube waifu2x vulkan upscale video audio path winget executable",
  },
  {
    id: "ai-connection",
    pageId: "ai",
    subTab: "connection",
    labelEn: "AI Provider, Endpoint & Model",
    labelJa: "AI プロバイダー・接続・モデル",
    pathEn: "AI & Models · Connection",
    pathJa: "AI・モデル · 接続",
    keywords:
      "ai llm ollama openai openrouter lm studio vllm endpoint base url api key model protocol 接続 モデル",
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
    keywords:
      "plugins modules install package folder enable disable reload uninstall vault プラグイン インストール",
  },
  {
    id: "plugins-storage",
    pageId: "modules",
    subTab: "storage",
    labelEn: "Plugin Storage & AI Context Manifest",
    labelJa: "プラグインデータ・AIコンテキスト",
    pathEn: "Plugins · Storage & Context",
    pathJa: "プラグイン · データとAI情報",
    keywords:
      "storage orphaned unused data clear export manifest context tokens ストレージ データ",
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

export interface PluginToolsSectionSummary {
  module: { id: string; name: string };
  section: {
    id: string;
    tabLabel: string;
    tabJpLabel?: string;
    keywords?: string[];
  };
}

export function buildDynamicToolsSearchEntries(
  sections: PluginToolsSectionSummary[]
): SettingsSearchEntry[] {
  return sections.map(({ module, section }) => ({
    id: `plugin-tools-${module.id}-${section.id}`,
    pageId: "tools",
    subTab: section.id,
    labelEn: `${section.tabLabel} (${module.name})`,
    labelJa: `${section.tabJpLabel ?? section.tabLabel} (${module.name})`,
    pathEn: `Tools & Binaries · ${section.tabLabel}`,
    pathJa: `外部ツール · ${section.tabJpLabel ?? section.tabLabel}`,
    keywords: `${module.id} ${module.name} ${section.id} ${section.tabLabel} ${(
      section.keywords ?? []
    ).join(" ")}`,
  }));
}

export function searchSettingsIndex(
  query: string,
  dynamicEntries: SettingsSearchEntry[] = []
): SettingsSearchEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const tokens = q.split(/\s+/).filter(Boolean);
  return [...SETTINGS_SEARCH_INDEX, ...dynamicEntries].filter((entry) => {
    const haystack =
      `${entry.labelEn} ${entry.labelJa} ${entry.pathEn} ${entry.pathJa} ${entry.keywords}`.toLowerCase();
    return tokens.every((tok) => haystack.includes(tok));
  });
}
