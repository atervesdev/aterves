import type { Locale } from "../../../i18n";
import type { SettingsPageMeta } from "./settingsNavigation";

interface SettingsPageHeaderProps {
  currentMeta: SettingsPageMeta;
  locale: Locale;
  bilingual: boolean;
}

export function SettingsPageHeader({
  currentMeta,
  locale,
  bilingual,
}: SettingsPageHeaderProps) {
  return (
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
  );
}
