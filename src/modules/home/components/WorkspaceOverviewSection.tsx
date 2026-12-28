import { ArrowUpRight, FolderOpen, RefreshCw } from "lucide-react";
import type { Dictionary, Locale } from "../../../core/i18n";
import { ZineKanjiStamp } from "../../../core/components/ZineArt";
import { formatSyncTime, type EditorialGreeting } from "../homeHelpers";

interface HomeMastheadRailProps {
  t: Dictionary;
  bilingual: boolean;
  issueNumber: string;
  heroDateEn: string;
  workspaceName: string;
  itemCount: number;
  tempUnit: "C" | "F";
  isSyncing: boolean;
  lastSyncedUnix: number;
  onOpenExplorer: () => void;
  onToggleTempUnit: () => void;
  onRefreshAll: () => void;
}

export function HomeMastheadRail({
  t,
  bilingual,
  issueNumber,
  heroDateEn,
  workspaceName,
  itemCount,
  tempUnit,
  isSyncing,
  lastSyncedUnix,
  onOpenExplorer,
  onToggleTempUnit,
  onRefreshAll,
}: HomeMastheadRailProps) {
  return (
    <div
      className="shrink-0 h-[38px] px-5 sm:px-7 border-b flex items-center justify-between gap-3 relative z-20"
      style={{
        borderColor: "var(--rule)",
        backgroundColor: "var(--bg-canvas)",
      }}
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className="inline-flex items-center gap-2 shrink-0">
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: "var(--accent)" }}
          />
          <span
            className="font-mono-tech text-[10px] tracking-[0.22em]"
            style={{ color: "var(--ink-secondary)" }}
          >
            ATERVES // NO.{issueNumber}
          </span>
        </span>
        {bilingual && <ZineKanjiStamp kanji="概" label="静寂の概観" showSlash />}
        <span
          className="hidden md:inline font-mono-tech text-[9.5px] tracking-[0.16em] truncate"
          style={{ color: "var(--ink-faint)" }}
        >
          {heroDateEn}
        </span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onOpenExplorer}
          className="aterves-control h-[24px] px-2.5 border flex items-center gap-2 hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
          style={{
            borderColor: "var(--rule-strong)",
            color: "var(--ink-secondary)",
          }}
          title={`${t.homeOpenWorkspace}: ${workspaceName}`}
        >
          <FolderOpen
            className="w-3 h-3 stroke-[1.35] shrink-0"
            style={{ color: "var(--accent)" }}
          />
          <span className="text-[11px] font-light truncate max-w-[140px]">
            {workspaceName.toLowerCase()}
          </span>
          <span
            className="font-mono-tech text-[9.5px]"
            style={{ color: "var(--ink-faint)" }}
          >
            /{String(itemCount).padStart(2, "0")}
          </span>
          <ArrowUpRight
            className="w-3 h-3 stroke-[1.3]"
            style={{ color: "var(--ink-faint)" }}
          />
        </button>

        <button
          type="button"
          onClick={onToggleTempUnit}
          className="aterves-control h-[24px] px-2 border font-mono-tech text-[9.5px] tracking-[0.08em] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
          style={{
            borderColor: "var(--rule)",
            color: "var(--ink-muted)",
          }}
          title="Toggle °C / °F"
        >
          °{tempUnit}
        </button>

        <button
          type="button"
          onClick={onRefreshAll}
          disabled={isSyncing}
          className="aterves-control h-[24px] px-2 border flex items-center gap-1.5 font-mono-tech text-[9.5px] tracking-[0.12em] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer disabled:opacity-50"
          style={{
            borderColor: "var(--rule)",
            color: "var(--ink-muted)",
          }}
          title="Sync weather & FX rates"
        >
          <RefreshCw
            className={`w-3 h-3 stroke-[1.35] ${isSyncing ? "animate-spin" : ""}`}
          />
          <span className="hidden sm:inline">
            {lastSyncedUnix ? formatSyncTime(lastSyncedUnix) : "SYNC"}
          </span>
        </button>
      </div>
    </div>
  );
}

interface WorkspaceOverviewSectionProps {
  locale: Locale;
  bilingual: boolean;
  greeting: EditorialGreeting;
  workspaceName: string;
  workspaceJpLabel: string;
}

export function WorkspaceOverviewSection({
  locale,
  bilingual,
  greeting,
  workspaceName,
  workspaceJpLabel,
}: WorkspaceOverviewSectionProps) {
  return (
    <section
      className="relative px-7 sm:px-10 lg:px-12 pt-8 sm:pt-10 pb-7 border-b overflow-hidden flex-1 flex flex-col justify-center min-h-[210px]"
      style={{ borderColor: "var(--rule)" }}
    >
      {/* Large Ghosted Kanji Watermark + Street-Zine Slash Composition */}
      <svg
        viewBox="0 0 680 240"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="pointer-events-none select-none absolute inset-0 w-full h-full z-0"
        preserveAspectRatio="xMaxYMid slice"
        style={{ color: "var(--ink-primary)" }}
        aria-hidden="true"
      >
        <path
          d="M24 30 H44 M34 20 V40"
          stroke="currentColor"
          strokeWidth="0.75"
          opacity="0.18"
        />
        <path
          d="M626 196 H646 M636 186 V206"
          stroke="currentColor"
          strokeWidth="0.75"
          opacity="0.15"
        />
        <text
          x="560"
          y="188"
          textAnchor="middle"
          fontSize="176"
          fill="currentColor"
          opacity="0.036"
          style={{ fontFamily: "var(--font-jp-display)", fontWeight: 200 }}
        >
          {greeting.kanji}
        </text>
        <path
          d="M270 170 L465 56 L402 162 L615 74"
          stroke="currentColor"
          strokeWidth="4.2"
          strokeLinecap="square"
          opacity="0.048"
        />
        <path
          d="M310 184 L488 94 L442 188"
          stroke="currentColor"
          strokeWidth="1.05"
          strokeLinecap="square"
          opacity="0.14"
        />
        <path
          d="M524 198 C524 162, 502 152, 508 122 C514 94, 546 86, 538 56 C532 36, 514 28, 520 14"
          stroke="currentColor"
          strokeWidth="0.9"
          strokeLinecap="round"
          opacity="0.18"
        />
        <circle cx="524" cy="200" r="2.2" fill="var(--accent)" opacity="0.85" />
        <circle
          cx="524"
          cy="200"
          r="6"
          stroke="var(--accent)"
          strokeWidth="0.65"
          opacity="0.28"
        />
        <path
          d="M344 214 L528 192 L506 206 L646 184"
          stroke="var(--accent)"
          strokeWidth="1.25"
          strokeLinecap="square"
          opacity="0.62"
        />
      </svg>

      {/* Foreground Typographic Statement */}
      <div className="relative z-10 max-w-[680px]">
        <div className="flex items-center gap-2.5 mb-3">
          <span
            className="font-mono-tech text-[10px] tracking-[0.24em]"
            style={{ color: "var(--accent)" }}
          >
            {greeting.subEn}
          </span>
          {bilingual && (
            <>
              <span
                className="inline-block w-5 h-[1px]"
                style={{ backgroundColor: "var(--rule-strong)" }}
              />
              <span
                className="font-jp-display text-[11px] font-extralight tracking-[0.22em]"
                style={{ color: "var(--ink-muted)" }}
              >
                {greeting.ja}
              </span>
            </>
          )}
        </div>

        <h1
          className="aterves-display aterves-masthead-title leading-[0.98]"
          style={{
            fontSize: "clamp(38px, 4.6vw, 66px)",
            color: "var(--ink-primary)",
          }}
        >
          {locale === "ja" ? greeting.ja.split("・")[0] : greeting.en}
        </h1>

        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          <span
            className="font-mono-tech text-[10.5px] tracking-[0.16em] inline-flex items-center gap-2"
            style={{ color: "var(--ink-secondary)" }}
          >
            <span>JAKARTA</span>
            <span
              className="inline-block w-6 h-[1px]"
              style={{ backgroundColor: "var(--accent)", opacity: 0.7 }}
            />
            <span style={{ color: "var(--accent)" }}>+02H</span>
            <span
              className="inline-block w-6 h-[1px]"
              style={{ backgroundColor: "var(--accent)", opacity: 0.7 }}
            />
            <span>TOKYO</span>
          </span>

          {workspaceJpLabel && bilingual && (
            <span
              className="font-jp-display text-[10.5px] font-extralight tracking-[0.18em]"
              style={{ color: "var(--ink-faint)" }}
            >
              {workspaceName.toUpperCase()} · {workspaceJpLabel}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
