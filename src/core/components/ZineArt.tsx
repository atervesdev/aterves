import { useEffect, useState } from "react";

function formatQuietClock(now: Date): { date: string; time: string } {
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const hh = String(now.getHours()).padStart(2, "0");
  const min = String(now.getMinutes()).padStart(2, "0");
  return { date: `${mm}.${dd}`, time: `${hh}:${min}` };
}

/**
 * Minimalist Tokyo street-punk / neo-graffiti signature for the left bar anchor.
 * Pure vector using currentColor + var(--accent) so it adapts to all themes/accents.
 */
export function SidebarStreetMark({
  jpLabel,
  bilingual,
}: {
  jpLabel: string;
  bilingual: boolean;
}) {
  const [clock, setClock] = useState(() => formatQuietClock(new Date()));

  useEffect(() => {
    const id = window.setInterval(() => {
      setClock(formatQuietClock(new Date()));
    }, 15_000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="mt-auto pt-6 px-2 pb-1 select-none">
      {/* Graphic Block: Sharp Neo-Graffiti Tag + Vertical Katakana Spine */}
      <div className="relative h-[132px] flex items-end justify-between overflow-hidden">
        {/* Stylized Angular Japanese Street-Tag SVG (abstract "アテルヴェス" slash motif) */}
        <svg
          viewBox="0 0 156 124"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-[138px] h-[112px] pointer-events-none"
          style={{ color: "var(--ink-primary)" }}
          aria-hidden="true"
        >
          {/* Subtle architectural crosshair */}
          <path
            d="M12 18 H26 M19 11 V25"
            stroke="currentColor"
            strokeWidth="0.75"
            opacity="0.18"
          />

          {/* Bold expressive street-tag slash strokes (low opacity sumi wash) */}
          <path
            d="M18 44 L88 26 L58 64 L112 46"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="square"
            strokeLinejoin="miter"
            opacity="0.11"
          />
          <path
            d="M28 84 C44 62, 68 48, 96 36 C82 62, 74 82, 126 68"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity="0.22"
          />
          {/* Sharp katakana-inspired angular tag overlay */}
          <path
            d="M22 66 L76 52 L44 98 M66 74 L124 58 L98 102"
            stroke="currentColor"
            strokeWidth="1.15"
            strokeLinecap="square"
            opacity="0.34"
          />
          {/* Speed flick / spray underline */}
          <path
            d="M16 108 L94 94 L82 104 L138 92"
            stroke="var(--accent)"
            strokeWidth="1.2"
            strokeLinecap="square"
            opacity="0.72"
          />
          {/* Minimalist geometric kanji stamp outline */}
          <rect
            x="114"
            y="18"
            width="16"
            height="16"
            stroke="var(--accent)"
            strokeWidth="0.9"
            opacity="0.65"
          />
          <text
            x="122"
            y="29.5"
            textAnchor="middle"
            fontSize="9"
            fill="var(--accent)"
            opacity="0.82"
            style={{ fontFamily: "var(--font-jp-display)", fontWeight: 300 }}
          >
            宵
          </text>
        </svg>

        {/* Vertical Japanese Spine */}
        <div
          className="flex flex-col items-center gap-2 pb-1 pr-0.5 pointer-events-none"
          style={{ color: "var(--ink-faint)" }}
        >
          <span
            className="font-jp-display text-[9.5px] tracking-[0.34em] font-extralight"
            style={{ writingMode: "vertical-rl" }}
          >
            {bilingual ? jpLabel : "アテルヴェス"}
          </span>
        </div>
      </div>

      {/* Whisper-quiet hairline date & time */}
      <div
        className="mt-2 pt-2.5 border-t flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em]"
        style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
      >
        <span>TYO // {clock.date}</span>
        <span>{clock.time}</span>
      </div>
    </div>
  );
}

/**
 * Shared Japanese zine header stamp + tracked katakana/kanji sub-label.
 * Echoes the exact geometric kanji seal (`宵`) and angular slash grammar
 * from `SidebarStreetMark` across pane headers, TitleBar, Inspector & Settings.
 */
export function ZineKanjiStamp({
  kanji,
  label,
  showSlash = false,
  className = "",
}: {
  kanji: string;
  label?: string | null;
  showSlash?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 select-none shrink-0 ${className}`}
    >
      {showSlash && (
        <span
          className="jp-zine-slash inline-block w-3 h-[1px]"
          style={{ backgroundColor: "var(--accent)", opacity: 0.65 }}
          aria-hidden="true"
        />
      )}
      <span className="jp-zine-stamp font-jp-display inline-flex items-center justify-center w-[17px] h-[17px] text-[9.5px] leading-none shrink-0">
        {kanji}
      </span>
      {label && (
        <span
          className="font-jp-display text-[10px] tracking-[0.16em] font-light truncate"
          style={{ color: "var(--ink-faint)" }}
        >
          {label}
        </span>
      )}
    </span>
  );
}

export type ZineEmptyVariant =
  | "explorer"
  | "notes"
  | "moodboard"
  | "youtube"
  | "downloads"
  | "ashtray";

const EMPTY_META: Record<
  ZineEmptyVariant,
  { kanji: string; spine: string; index: string }
> = {
  explorer: { kanji: "探", spine: "探索・空室", index: "DIR // 00" },
  notes: { kanji: "記", spine: "記録・余白", index: "LOG // 00" },
  moodboard: { kanji: "画", spine: "画廊・白紙", index: "BRD // 00" },
  youtube: { kanji: "映", spine: "映像・静画", index: "VID // 00" },
  downloads: { kanji: "受", spine: "受信・待機", index: "DL // 00" },
  ashtray: { kanji: "灰", spine: "灰皿・残煙", index: "ASH // 00" },
};

/**
 * Cohesive street-zine empty-state artwork shared across all Aterves panes.
 * Uses the same architectural crosshair, sumi-wash angular slash strokes,
 * speed-flick accent underline, boxed kanji seal, and vertical Japanese spine
 * as `SidebarStreetMark` so the entire app speaks one unmistakable visual language.
 */
export function ZineEmptyArt({
  variant,
  title,
  hint,
  bilingual = true,
  compact = false,
}: {
  variant: ZineEmptyVariant;
  title?: string;
  hint?: string;
  bilingual?: boolean;
  compact?: boolean;
}) {
  const meta = EMPTY_META[variant];

  return (
    <div className="flex flex-col items-center justify-center text-center select-none">
      <div
        className={`relative flex items-end justify-center gap-3 ${
          compact ? "mb-3" : "mb-4"
        }`}
      >
        {/* Main Street-Zine Vector Composition */}
        <svg
          viewBox="0 0 184 128"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={compact ? "w-[144px] h-[100px]" : "w-[176px] h-[122px]"}
          style={{ color: "var(--ink-primary)" }}
          aria-hidden="true"
        >
          {/* Architectural crosshair (signature SidebarStreetMark detail) */}
          <path
            d="M14 20 H28 M21 13 V27"
            stroke="currentColor"
            strokeWidth="0.75"
            opacity="0.2"
          />

          {/* Ghosted oversized watermark kanji */}
          <text
            x="88"
            y="84"
            textAnchor="middle"
            fontSize="60"
            fill="currentColor"
            opacity="0.048"
            style={{ fontFamily: "var(--font-jp-display)", fontWeight: 300 }}
          >
            {meta.kanji}
          </text>

          {/* Variant-specific architectural / street-zine strokes */}
          {variant === "explorer" && (
            <>
              <path
                d="M26 46 L112 24 L82 68 L142 48"
                stroke="currentColor"
                strokeWidth="2.8"
                strokeLinecap="square"
                opacity="0.08"
              />
              <rect
                x="44"
                y="40"
                width="74"
                height="48"
                stroke="currentColor"
                strokeWidth="0.75"
                strokeDasharray="3 3"
                opacity="0.22"
              />
              <path
                d="M34 74 L94 56 L68 96"
                stroke="currentColor"
                strokeWidth="1.05"
                strokeLinecap="square"
                opacity="0.28"
              />
              <path
                d="M24 108 L108 94 L96 104 L158 92"
                stroke="var(--accent)"
                strokeWidth="1.15"
                strokeLinecap="square"
                opacity="0.72"
              />
            </>
          )}

          {variant === "notes" && (
            <>
              <path
                d="M34 44 H134 M34 60 H116 M34 76 H96"
                stroke="currentColor"
                strokeWidth="0.75"
                opacity="0.18"
              />
              <path
                d="M28 84 L126 36"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="square"
                opacity="0.09"
              />
              <path
                d="M42 88 C68 68, 96 58, 138 42"
                stroke="currentColor"
                strokeWidth="1.1"
                strokeLinecap="round"
                opacity="0.3"
              />
              <path
                d="M26 106 L110 92 L98 102 L156 90"
                stroke="var(--accent)"
                strokeWidth="1.15"
                strokeLinecap="square"
                opacity="0.72"
              />
            </>
          )}

          {variant === "moodboard" && (
            <>
              <rect
                x="34"
                y="34"
                width="54"
                height="40"
                stroke="currentColor"
                strokeWidth="0.85"
                opacity="0.24"
              />
              <rect
                x="78"
                y="50"
                width="58"
                height="42"
                stroke="currentColor"
                strokeWidth="0.85"
                opacity="0.18"
              />
              <path
                d="M22 90 L146 38"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="square"
                opacity="0.08"
              />
              <path
                d="M28 108 L112 94 L100 104 L158 92"
                stroke="var(--accent)"
                strokeWidth="1.15"
                strokeLinecap="square"
                opacity="0.72"
              />
            </>
          )}

          {variant === "youtube" && (
            <>
              <rect
                x="34"
                y="38"
                width="104"
                height="56"
                stroke="currentColor"
                strokeWidth="0.8"
                opacity="0.22"
              />
              <path
                d="M78 56 L98 66 L78 76 Z"
                stroke="currentColor"
                strokeWidth="0.95"
                opacity="0.32"
              />
              <path
                d="M22 82 L148 44"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="square"
                opacity="0.08"
              />
              <path
                d="M26 108 L112 94 L100 104 L156 92"
                stroke="var(--accent)"
                strokeWidth="1.15"
                strokeLinecap="square"
                opacity="0.72"
              />
            </>
          )}

          {variant === "downloads" && (
            <>
              <path
                d="M24 84 L148 42"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="square"
                opacity="0.08"
              />
              <path
                d="M44 68 V88 H132 V68"
                stroke="currentColor"
                strokeWidth="0.9"
                opacity="0.26"
              />
              <path
                d="M88 30 V72 M74 58 L88 72 L102 58"
                stroke="currentColor"
                strokeWidth="1.05"
                strokeLinecap="square"
                opacity="0.34"
              />
              <path
                d="M26 108 L112 94 L100 104 L156 92"
                stroke="var(--accent)"
                strokeWidth="1.15"
                strokeLinecap="square"
                opacity="0.72"
              />
            </>
          )}

          {variant === "ashtray" && (
            <>
              <line
                x1="28"
                y1="98"
                x2="152"
                y2="98"
                stroke="currentColor"
                strokeWidth="0.75"
                opacity="0.2"
              />
              <path
                d="M90 88 C90 70, 76 66, 80 48 C84 34, 102 30, 96 16"
                stroke="currentColor"
                strokeWidth="1"
                strokeLinecap="round"
                opacity="0.28"
              />
              <path
                d="M94 88 C102 74, 110 66, 104 52 C98 40, 82 38, 86 24"
                stroke="currentColor"
                strokeWidth="0.65"
                strokeLinecap="round"
                opacity="0.14"
              />
              <path
                d="M36 82 L144 48"
                stroke="currentColor"
                strokeWidth="0.9"
                opacity="0.22"
              />
              <path
                d="M48 90 L124 66"
                stroke="currentColor"
                strokeWidth="2.4"
                opacity="0.08"
              />
              <circle cx="90" cy="90" r="2" fill="var(--accent)" opacity="0.88" />
              <circle
                cx="90"
                cy="90"
                r="5"
                stroke="var(--accent)"
                strokeWidth="0.6"
                opacity="0.3"
              />
            </>
          )}

          {/* Minimalist geometric kanji stamp outline (matching SidebarStreetMark) */}
          <rect
            x="146"
            y="18"
            width="17"
            height="17"
            stroke="var(--accent)"
            strokeWidth="0.9"
            opacity="0.65"
          />
          <text
            x="154.5"
            y="30"
            textAnchor="middle"
            fontSize="9.5"
            fill="var(--accent)"
            opacity="0.85"
            style={{ fontFamily: "var(--font-jp-display)", fontWeight: 300 }}
          >
            {meta.kanji}
          </text>
        </svg>

        {/* Vertical Japanese Spine */}
        {bilingual && (
          <span
            className="font-jp-display text-[9.5px] tracking-[0.34em] font-extralight pb-2"
            style={{ writingMode: "vertical-rl", color: "var(--ink-faint)" }}
          >
            {meta.spine}
          </span>
        )}
      </div>

      <div
        className="font-mono-tech text-[9.5px] tracking-[0.18em] mb-1.5"
        style={{ color: "var(--ink-faint)" }}
      >
        {meta.index}
      </div>

      {title && (
        <p
          className="text-[12.5px] font-light tracking-[0.04em] max-w-[420px]"
          style={{ color: "var(--ink-secondary)" }}
        >
          {title}
        </p>
      )}

      {hint && (
        <p
          className="font-mono-tech text-[10px] tracking-[0.06em] max-w-[440px] mt-1.5"
          style={{ color: "var(--ink-faint)" }}
        >
          {hint}
        </p>
      )}
    </div>
  );
}

/**
 * Whisper-quiet ambient street-zine watermark anchored behind populated canvases
 * (Explorer, Notes, Moodboard, YouTube, Ashtray) so the Japanese typographic
 * atmosphere stays present even when workspaces are full of files.
 */
export function ZineAmbientWatermark({
  kanji,
  spine,
  bilingual = true,
}: {
  kanji: string;
  spine: string;
  bilingual?: boolean;
}) {
  return (
    <div
      className="pointer-events-none select-none absolute right-5 bottom-4 z-0 flex items-end gap-2.5 overflow-hidden"
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 120 88"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-[104px] h-[76px]"
        style={{ color: "var(--ink-primary)" }}
      >
        <path
          d="M12 18 H24 M18 12 V24"
          stroke="currentColor"
          strokeWidth="0.7"
          opacity="0.16"
        />
        <text
          x="64"
          y="64"
          textAnchor="middle"
          fontSize="54"
          fill="currentColor"
          opacity="0.04"
          style={{ fontFamily: "var(--font-jp-display)", fontWeight: 400 }}
        >
          {kanji}
        </text>
        <path
          d="M16 78 L78 68 L70 75 L112 67"
          stroke="var(--accent)"
          strokeWidth="1"
          strokeLinecap="square"
          opacity="0.32"
        />
      </svg>

      {bilingual && (
        <span
          className="font-jp-display text-[9px] tracking-[0.34em] font-extralight pb-1.5"
          style={{
            writingMode: "vertical-rl",
            color: "var(--ink-faint)",
            opacity: 0.45,
          }}
        >
          {spine}
        </span>
      )}
    </div>
  );
}

/**
 * Quiet editorial cover art shown in the Dossier when no file is selected.
 */
export function DossierEmptyArt({
  workspaceName,
  jpLabel,
  itemCount,
  memo,
  onChangeMemo,
}: {
  workspaceName: string;
  jpLabel: string;
  itemCount: number;
  memo: string;
  onChangeMemo: (value: string) => void;
}) {
  const [editingMemo, setEditingMemo] = useState(false);

  return (
    <div className="flex-1 flex flex-col justify-between p-6 select-none">
      {/* Top Quiet Edition Line */}
      <div
        className="flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.16em]"
        style={{ color: "var(--ink-faint)" }}
      >
        <span>ARCHIVE</span>
        <span>{String(itemCount).padStart(2, "0")}</span>
      </div>

      {/* Center Minimalist Smoke / Brush Graphic */}
      <div className="my-auto py-8 flex flex-col items-center">
        <svg
          viewBox="0 0 220 190"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-[200px] h-[170px]"
          style={{ color: "var(--ink-primary)" }}
          aria-hidden="true"
        >
          {/* Thin architectural frame line */}
          <line
            x1="28"
            y1="158"
            x2="192"
            y2="158"
            stroke="currentColor"
            strokeWidth="0.7"
            opacity="0.16"
          />

          {/* Rising smoke wisp (continuous fine single stroke) */}
          <path
            d="M110 144 C110 120, 92 114, 96 92 C100 70, 126 66, 120 44 C116 30, 102 24, 106 14"
            stroke="currentColor"
            strokeWidth="1"
            strokeLinecap="round"
            opacity="0.28"
          />
          <path
            d="M114 144 C122 124, 134 114, 126 94 C118 76, 94 74, 98 52 C100 38, 112 30, 112 20"
            stroke="currentColor"
            strokeWidth="0.65"
            strokeLinecap="round"
            opacity="0.15"
          />

          {/* Crisp angular street-tag cross slash */}
          <path
            d="M44 116 L176 74"
            stroke="currentColor"
            strokeWidth="0.85"
            opacity="0.22"
          />
          <path
            d="M62 128 L148 100"
            stroke="currentColor"
            strokeWidth="2.4"
            opacity="0.08"
          />

          {/* Single lit ember point at base of smoke */}
          <circle cx="110" cy="146" r="2.2" fill="var(--accent)" opacity="0.9" />
          <circle
            cx="110"
            cy="146"
            r="5.5"
            stroke="var(--accent)"
            strokeWidth="0.6"
            opacity="0.3"
          />

          {/* Ghosted oversized watermark kanji */}
          <text
            x="110"
            y="112"
            textAnchor="middle"
            fontSize="54"
            fill="currentColor"
            opacity="0.045"
            style={{ fontFamily: "var(--font-jp-display)", fontWeight: 200 }}
          >
            間
          </text>
        </svg>

        <div className="text-center mt-2">
          <div
            className="text-[12px] tracking-[0.14em] font-light uppercase"
            style={{ color: "var(--ink-secondary)" }}
          >
            {workspaceName.replace(/_/g, " ")}
          </div>
          <div
            className="font-jp-display text-[10.5px] font-extralight tracking-[0.14em] mt-1"
            style={{ color: "var(--ink-faint)" }}
          >
            {jpLabel}
          </div>
        </div>
      </div>

      {/* Bottom Workspace Mood Note (click to edit) */}
      <div className="pt-4 border-t" style={{ borderColor: "var(--rule)" }}>
        {editingMemo ? (
          <textarea
            autoFocus
            value={memo}
            onChange={(e) => onChangeMemo(e.target.value)}
            onBlur={() => setEditingMemo(false)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setEditingMemo(false);
            }}
            rows={2}
            className="w-full bg-transparent text-[11.5px] font-light leading-relaxed outline-none resize-none"
            style={{ color: "var(--ink-primary)" }}
          />
        ) : (
          <button
            onClick={() => setEditingMemo(true)}
            className="w-full text-left text-[11.5px] font-light leading-relaxed hover:opacity-80 transition-opacity cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            title="Click to edit workspace note"
          >
            {memo || "—"}
          </button>
        )}
      </div>
    </div>
  );
}
