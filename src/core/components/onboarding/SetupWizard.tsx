import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import type { Locale } from "../../i18n";
import type { CityPreference, CurrencyPreference } from "../../regional";
import type { ThemeMode, TypographyMode } from "../../theme";
import {
  getOnboardingPrimaryLabel,
  SETUP_COPY,
  SETUP_STEPS,
  type AfterFinishAction,
  type OnboardingStep,
} from "./OnboardingPrimitives";
import {
  FinishStep,
  LibraryStep,
  PluginsStep,
} from "./PluginsLibraryFinishSteps";
import {
  CityStep,
  CurrencyStep,
  DateTimeStep,
  LanguageStep,
} from "./RegionalSteps";
import { StyleStep, ThemeStep } from "./ThemeStyleSteps";

interface SetupWizardProps {
  step: OnboardingStep;
  setupStepIndex: number;
  locale: Locale;
  bilingual: boolean;
  theme: ThemeMode;
  backgroundTexture: boolean;
  typography: TypographyMode;
  city: CityPreference;
  comparisonCity: CityPreference;
  orderedHomeCurrencies: CurrencyPreference[];
  dateFormat: "system" | "mdy" | "dmy" | "ymd";
  selectedPlugins: string[];
  libraryFolder: string;
  hasVault: boolean;
  afterFinish: AfterFinishAction;
  busy: boolean;
  error: string | null;
  onThemeChange: (theme: ThemeMode) => void;
  onBackgroundTextureChange: (enabled: boolean) => void;
  onTypographyChange: (typography: TypographyMode) => void;
  onLocaleChange: (locale: Locale) => void;
  onBilingualChange: (bilingual: boolean) => void;
  onSelectPrimaryCity: (city: CityPreference) => void;
  onComparisonCityChange: (city: CityPreference) => void;
  onSelectHomeCurrency: (slot: number, currency: CurrencyPreference) => void;
  onDateFormatChange: (format: "system" | "mdy" | "dmy" | "ymd") => void;
  onTogglePlugin: (id: string) => void;
  onLibraryFolderChange: (value: string) => void;
  onAfterFinishChange: (action: AfterFinishAction) => void;
  onBack: () => void;
  onContinue: () => void;
}

export function SetupWizard({
  step,
  setupStepIndex,
  locale,
  bilingual,
  theme,
  backgroundTexture,
  typography,
  city,
  comparisonCity,
  orderedHomeCurrencies,
  dateFormat,
  selectedPlugins,
  libraryFolder,
  hasVault,
  afterFinish,
  busy,
  error,
  onThemeChange,
  onBackgroundTextureChange,
  onTypographyChange,
  onLocaleChange,
  onBilingualChange,
  onSelectPrimaryCity,
  onComparisonCityChange,
  onSelectHomeCurrency,
  onDateFormatChange,
  onTogglePlugin,
  onLibraryFolderChange,
  onAfterFinishChange,
  onBack,
  onContinue,
}: SetupWizardProps) {
  const primaryActionLabel = getOnboardingPrimaryLabel(
    step,
    selectedPlugins,
    libraryFolder
  );

  return (
    <div className="w-full max-w-[520px]">
      <div className="flex gap-1 mb-7" aria-label="Setup progress">
        {SETUP_STEPS.map((item, index) => (
          <span
            key={item}
            className="h-[2px] flex-1"
            style={{
              backgroundColor:
                index <= setupStepIndex
                  ? "var(--accent)"
                  : "var(--rule-strong)",
            }}
          />
        ))}
      </div>
      <div
        className="font-mono-tech text-[9px] tracking-[0.18em] mb-2"
        style={{ color: "var(--accent)" }}
      >
        {SETUP_COPY[step]?.eyebrow}
      </div>
      <h1
        className="aterves-display aterves-masthead-title text-[34px] leading-[1.18] mb-3"
        style={{ color: "var(--ink-primary)" }}
      >
        {SETUP_COPY[step]?.title}
      </h1>
      <p
        className="text-[13px] font-light leading-[1.7] mb-7"
        style={{ color: "var(--ink-secondary)" }}
      >
        {SETUP_COPY[step]?.description}
      </p>

      {step === "theme" && (
        <ThemeStep
          locale={locale}
          theme={theme}
          backgroundTexture={backgroundTexture}
          onThemeChange={onThemeChange}
          onBackgroundTextureChange={onBackgroundTextureChange}
        />
      )}
      {step === "style" && (
        <StyleStep
          locale={locale}
          typography={typography}
          onTypographyChange={onTypographyChange}
        />
      )}
      {step === "language" && (
        <LanguageStep
          locale={locale}
          bilingual={bilingual}
          onLocaleChange={onLocaleChange}
          onBilingualChange={onBilingualChange}
        />
      )}
      {step === "city" && (
        <CityStep
          locale={locale}
          city={city}
          comparisonCity={comparisonCity}
          onSelectPrimaryCity={onSelectPrimaryCity}
          onComparisonCityChange={onComparisonCityChange}
        />
      )}
      {step === "currency" && (
        <CurrencyStep
          locale={locale}
          orderedHomeCurrencies={orderedHomeCurrencies}
          onSelectHomeCurrency={onSelectHomeCurrency}
        />
      )}
      {step === "date-time" && (
        <DateTimeStep
          dateFormat={dateFormat}
          onDateFormatChange={onDateFormatChange}
        />
      )}
      {step === "plugins" && (
        <PluginsStep
          selectedPlugins={selectedPlugins}
          onTogglePlugin={onTogglePlugin}
        />
      )}
      {step === "library" && (
        <LibraryStep
          libraryFolder={libraryFolder}
          onChange={onLibraryFolderChange}
        />
      )}
      {step === "finish" && (
        <FinishStep
          hasVault={hasVault}
          afterFinish={afterFinish}
          onChangeAfterFinish={onAfterFinishChange}
        />
      )}

      {error && (
        <div
          className="mt-4 font-mono-tech text-[11px]"
          style={{ color: "var(--accent)" }}
        >
          {error}
        </div>
      )}

      <div className="flex items-center justify-between gap-3 mt-8">
        <button
          type="button"
          disabled={busy}
          onClick={onBack}
          className="aterves-btn aterves-btn-outline h-10 px-4 rounded-[2px] border flex items-center gap-2 text-[11.5px] font-light transition-colors hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-45"
          style={{
            borderColor: "var(--rule-strong)",
            color: "var(--ink-secondary)",
          }}
        >
          <ArrowLeft className="w-3.5 h-3.5 stroke-[1.45]" />
          <span>Back</span>
        </button>
        <div className="flex items-center gap-2.5 ml-auto">
          <button
            type="button"
            disabled={busy}
            onClick={onContinue}
            className="aterves-btn aterves-btn-primary h-10 px-6 flex items-center gap-2 text-[11.5px] font-normal transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-45"
            style={{
              backgroundColor: "var(--ink-primary)",
              color: "var(--bg-canvas)",
            }}
          >
            <span>{primaryActionLabel}</span>
            {step === "finish" ? (
              <Check className="w-3.5 h-3.5 stroke-[1.6]" />
            ) : (
              <ArrowRight className="w-3.5 h-3.5 stroke-[1.6]" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
