import { FolderOpen, ArrowUpRight } from "lucide-react";
import type { Dictionary, Locale } from "../i18n";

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
      {/* Whisper-quiet vertical Japanese margin detail */}
      <div
        className="hidden md:flex flex-col items-center gap-4 absolute right-8 top-1/2 -translate-y-1/2 pointer-events-none"
        style={{ color: "var(--ink-faint)" }}
      >
        <span
          className="text-[10px] tracking-[0.42em] font-extralight"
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
        </div>

        <h1
          className="text-[36px] leading-[1.18] font-extralight tracking-[-0.025em] mb-3"
          style={{ color: "var(--ink-primary)" }}
        >
          {t.onboardingHeading}
        </h1>

        {bilingual && (
          <p
            className="text-[13px] font-extralight tracking-[0.04em] mb-6"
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
            className="h-10 px-6 flex items-center gap-2.5 text-[11.5px] tracking-[0.12em] font-normal rounded-[2px] transition-opacity duration-150 hover:opacity-88 cursor-pointer"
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
              className="h-10 px-5 flex items-center gap-1.5 text-[11.5px] tracking-[0.1em] font-light rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors duration-150 cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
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
