import type { JpStyleMode } from "./theme";

export interface JpStyleMetaEntry {
  id: JpStyleMode;
  labelEn: string;
  labelJa: string;
  titleSample: string;
  jpSample: string;
  kanji: string;
  displayFont: string;
  jpFont: string;
  btnRadius: string;
  btnShadow: string;
  btnBorder: string;
  descEn: string;
  descJa: string;
}

export const JP_STYLE_META: JpStyleMetaEntry[] = [
  {
    id: "tokyo-editorial",
    labelEn: "Tokyo Editorial",
    labelJa: "東京・編集",
    titleSample: "ATERVES",
    jpSample: "アテルヴェス",
    kanji: "編",
    displayFont: '"Space Grotesk", "Zen Kaku Gothic New", sans-serif',
    jpFont: '"Zen Kaku Gothic New", "Noto Sans JP", sans-serif',
    btnRadius: "2px",
    btnShadow: "none",
    btnBorder: "1px solid var(--accent)",
    descEn: "Space Grotesk + Zen Kaku · crisp hairlines",
    descJa: "端正なジオメトリック書体と建築的極細罫線",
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
    btnRadius: "0px",
    btnShadow: "2px 2px 0 var(--ink-primary)",
    btnBorder: "1.5px solid var(--ink-primary)",
    descEn: "Syne + Dela Gothic · 0px cuts & ink shadows",
    descJa: "極太ストリート書体・鋭角カットと版画影",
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
    btnRadius: "1px",
    btnShadow: "none",
    btnBorder: "3px double var(--accent)",
    descEn: "Cormorant + Shippori Mincho · double keisen",
    descJa: "明朝体セリフと二重罫線の文芸誌スタイル",
  },
  {
    id: "cyber-brutal",
    labelEn: "Neo Blueprint",
    labelJa: "電脳・構造",
    titleSample: "[ATERVES]",
    jpSample: "アテルヴェス",
    kanji: "構",
    displayFont: '"DotGothic16", "JetBrains Mono", monospace',
    jpFont: '"DotGothic16", "JetBrains Mono", monospace',
    btnRadius: "0px",
    btnShadow: "none",
    btnBorder: "1px dashed var(--accent)",
    descEn: "DotGothic16 + Mono · dashed blueprint UI",
    descJa: "ドットゴシックと破線グリッドの電脳設計UI",
  },
];
