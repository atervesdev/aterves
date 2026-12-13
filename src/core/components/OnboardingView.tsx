import { FolderOpen, ArrowUpRight } from "lucide-react";
import type { Dictionary, Locale } from "../i18n";
import { ZineKanjiStamp } from "./ZineArt";

interface OnboardingViewProps {
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  hasWorkspaces: boolean;
  onPickFolder: () => void;
  onEnterWorkspace: () => void;
}

export function OnboardingView({
  t,
  locale,
  bilingual,
  hasWorkspaces,
  onPickFolder,
  onEnterWorkspace,
}: OnboardingViewProps) {
  return (
    <main
      className="flex-1 flex items-center justify-center p-10 overflow-auto relative"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Subtle Architectural Street-Zine Corner Crosshair + Slash Backdrop */}
      <svg
        viewBox="0 0 240 160"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="hidden md:block absolute left-8 bottom-8 w-[210px] h-[140px] pointer-events-none"
        style={{ color: "var(--ink-primary)" }}
        aria-hidden="true"
      >
        <path
          d="M16 24 H32 M24 16 V32"
          stroke="currentColor"
          strokeWidth="0.75"
          opacity="0.18"
        />
        <path
          d="M18 96 L122 58 L92 108 L178 76"
          stroke="currentColor"
          strokeWidth="2.8"
          strokeLinecap="square"
          opacity="0.06"
        />
        <path
          d="M24 114 L108 88 L82 126"
          stroke="currentColor"
          strokeWidth="1"
          strokeLinecap="square"
          opacity="0.18"
        />
        <path
          d="M16 142 L116 124 L104 136 L192 120"
          stroke="var(--accent)"
          strokeWidth="1.15"
          strokeLinecap="square"
          opacity="0.55"
        />
      </svg>

      {/* Whisper-quiet vertical Japanese margin detail */}
      <div
        className="hidden md:flex flex-col items-center gap-4 absolute right-8 top-1/2 -translate-y-1/2 pointer-events-none"
        style={{ color: "var(--ink-faint)" }}
      >
        <span
          className="jp-zine-stamp font-jp-display w-5 h-5 flex items-center justify-center text-[10px]"
        >
          跡
        </span>
        <span
          className="w-[1px] h-8"
          style={{ backgroundColor: "var(--rule-strong)" }}
        />
        <span
          className="font-jp-display text-[10px] tracking-[0.42em] font-extralight"
          style={{ writingMode: "vertical-rl" }}
        >
          アトリエ・静寂の作業空間
        </span>
      </div>

      {/* Minimalist Architectural Centerpiece */}
      <section className="w-full max-w-[560px]">
        <div className="flex items-center gap-2.5 mb-8">
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: "var(--accent)" }}
          />
          <span
            className="font-mono-tech text-[10px] tracking-[0.22em]"
            style={{ color: "var(--ink-muted)" }}
          >
            {t.tagline}
          </span>
          {bilingual && <ZineKanjiStamp kanji="始" label="作業空間" showSlash />}
        </div>

        <h1
          className="atelier-display atelier-masthead-title text-[36px] leading-[1.18] mb-3"
          style={{ color: "var(--ink-primary)" }}
        >
          {t.onboardingHeading}
        </h1>

        {bilingual && (
          <p
            className="font-jp-display text-[13px] font-extralight tracking-[0.1em] mb-6"
            style={{ color: "var(--ink-muted)" }}
          >
            {locale === "en"
              ? "監視するフォルダを選択してください。"
              : "Select a folder to watch."}
          </p>
        )}

        <p
          className="text-[13.5px] font-light leading-[1.75] max-w-[480px] mb-10"
          style={{ color: "var(--ink-secondary)" }}
        >
          {t.onboardingSubtitle}
        </p>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-3 mb-12">
          <button
            onClick={onPickFolder}
            className="atelier-btn atelier-btn-primary h-10 px-6 flex items-center gap-2.5 text-[11.5px] font-normal cursor-pointer"
            style={{
              backgroundColor: "var(--ink-primary)",
              color: "var(--bg-canvas)",
            }}
          >
            <FolderOpen className="w-3.5 h-3.5 stroke-[1.4]" />
            {t.onboardingCta}
          </button>

          {hasWorkspaces && (
            <button
              onClick={onEnterWorkspace}
              className="atelier-btn atelier-btn-outline h-10 px-5 flex items-center gap-1.5 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: "var(--rule-strong)",
                color: "var(--ink-secondary)",
              }}
            >
              {t.settingsBack}
              <ArrowUpRight className="w-3.5 h-3.5 stroke-[1.3]" />
            </button>
          )}
        </div>

        {/* Hairline Minimal Footer Specs */}
        <div
          className="pt-5 border-t flex flex-wrap items-center justify-between gap-4 font-mono-tech text-[10px]"
          style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
        >
          <span>{t.onboardingStep1}</span>
          <span>{t.onboardingStep2}</span>
          <span>{t.onboardingStep3}</span>
        </div>
      </section>
    </main>
  );
}
