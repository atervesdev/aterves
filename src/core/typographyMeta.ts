import type { TypographyMode } from "./theme";

export interface TypographyMetaEntry {
  id: TypographyMode;
  labelEn: string;
  labelJa: string;
  titleSample: string;
  jpSample: string;
  kanji: string;
  displayFont: string;
  jpFont: string;
  descEn: string;
  descJa: string;
}

export const TYPOGRAPHY_META: TypographyMetaEntry[] = [
  {
    id: "tokyo-editorial",
    labelEn: "Tokyo Editorial",
    labelJa: "東京・編集",
    titleSample: "ATERVES",
    jpSample: "アテルヴェス",
    kanji: "編",
    displayFont: '"Space Grotesk", "Zen Kaku Gothic New", sans-serif',
    jpFont: '"Zen Kaku Gothic New", "Noto Sans JP", sans-serif',
    descEn: "Inter + Space Grotesk · clean geometric editorial sans",
    descJa: "端正なジオメトリック・ゴシックの編集書体",
  },
  {
    id: "shibuya-street",
    labelEn: "Shibuya Street",
    labelJa: "渋谷・街角",
    titleSample: "ATERVES",
    jpSample: "アテルヴェス",
    kanji: "宵",
    displayFont: '"Syne", "Dela Gothic One", sans-serif',
    jpFont: '"Dela Gothic One", "Zen Kaku Gothic New", sans-serif',
    descEn: "Syne + Dela Gothic · bold display poster typography",
    descJa: "存在感のある極太ディスプレイとモダンゴシック",
  },
  {
    id: "kyoto-mincho",
    labelEn: "Kyoto Mincho",
    labelJa: "京都・明朝",
    titleSample: "Aterves",
    jpSample: "アテルヴェス",
    kanji: "間",
    displayFont: '"Cormorant Garamond", "Shippori Mincho", serif',
    jpFont: '"Shippori Mincho", "Yu Mincho", serif',
    descEn: "Cormorant Garamond + Shippori Mincho · literary serif",
    descJa: "品のある明朝体とセリフの文芸誌タイポグラフィ",
  },
  {
    id: "cyber-brutal",
    labelEn: "Neo Blueprint",
    labelJa: "電脳・構造",
    titleSample: "ATERVES",
    jpSample: "アテルヴェス",
    kanji: "構",
    displayFont: '"DotGothic16", "JetBrains Mono", monospace',
    jpFont: '"DotGothic16", "JetBrains Mono", monospace',
    descEn: "DotGothic16 + JetBrains Mono · technical monospace",
    descJa: "ドットゴシックと等幅フォントの技術系書体",
  },
];
