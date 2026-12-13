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
        {/* Stylized Angular Japanese Street-Tag SVG (abstract "アトリエ" slash motif) */}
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
            style={{ fontFamily: "var(--font-sans)", fontWeight: 300 }}
          >
            跡
          </text>
        </svg>

        {/* Vertical Japanese Spine */}
        <div
          className="flex flex-col items-center gap-2 pb-1 pr-0.5 pointer-events-none"
          style={{ color: "var(--ink-faint)" }}
        >
          <span
            className="text-[9.5px] tracking-[0.34em] font-extralight"
            style={{ writingMode: "vertical-rl" }}
          >
            {bilingual ? jpLabel : "アトリエ"}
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
          <circle cx="110" cy="146" r="5.5" stroke="var(--accent)" strokeWidth="0.6" opacity="0.3" />

          {/* Ghosted oversized watermark kanji */}
          <text
            x="110"
            y="112"
            textAnchor="middle"
            fontSize="54"
            fill="currentColor"
            opacity="0.045"
            style={{ fontFamily: "var(--font-sans)", fontWeight: 200 }}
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
            className="text-[10.5px] font-extralight tracking-[0.12em] mt-1"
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
