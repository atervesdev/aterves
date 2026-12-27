import type { Dictionary, Locale } from "../../i18n";
import type { AtervesRootStatus } from "../../types";
import type { JpStyleMode, ThemeMode } from "../../theme";
import type { CityPreference, CurrencyPreference } from "../../regional";

export interface OnboardingViewProps {
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  rootStatus: AtervesRootStatus;
  initialStep?: "root" | "workspace";
  hasWorkspaces: boolean;
  onConfigureRoot: (rootPath: string) => Promise<AtervesRootStatus>;
  onCreateWorkspace: (name: string) => Promise<void>;
  onEnterWorkspace: () => void;
  onFinishSetup: (options: {
    enabledPluginIds: string[];
    installCatalogPluginIds?: string[];
    openPluginsSettings: boolean;
    libraryFolder: string;
    openVault: boolean;
    openAi: boolean;
  }) => Promise<void>;
  city: CityPreference;
  comparisonCity: CityPreference;
  homeCurrencies: CurrencyPreference[];
  currency: CurrencyPreference;
  dateFormat: "system" | "mdy" | "dmy" | "ymd";
  onLocaleChange: (locale: Locale) => void;
  onBilingualChange: (bilingual: boolean) => void;
  onCityChange: (city: CityPreference) => void;
  onComparisonCityChange: (city: CityPreference) => void;
  onCurrencyChange: (currency: CurrencyPreference) => void;
  onHomeCurrenciesChange: (currencies: CurrencyPreference[]) => void;
  onDateFormatChange: (format: "system" | "mdy" | "dmy" | "ymd") => void;
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
  jpStyle: JpStyleMode;
  onJpStyleChange: (style: JpStyleMode) => void;
  backgroundTexture: boolean;
  onBackgroundTextureChange: (enabled: boolean) => void;
}

export type OnboardingStep =
  | "root"
  | "workspace"
  | "choice"
  | "theme"
  | "style"
  | "language"
  | "city"
  | "currency"
  | "date-time"
  | "plugins"
  | "library"
  | "finish";

export type AfterFinishAction = "none" | "plugins" | "vault" | "ai";

export const SETUP_STEPS: OnboardingStep[] = [
  "theme",
  "style",
  "language",
  "city",
  "currency",
  "date-time",
  "plugins",
  "library",
  "finish",
];

export const SETUP_COPY: Partial<
  Record<OnboardingStep, { eyebrow: string; title: string; description: string }>
> = {
  theme: {
    eyebrow: "01 / THEME",
    title: "How should Aterves look?",
    description:
      "Choose a starting theme and surface texture. You can refine colors later.",
  },
  style: {
    eyebrow: "02 / UI STYLE & TYPOGRAPHY",
    title: "Choose your style & typography.",
    description: "Set the fonts, border motifs, and button feel across Aterves.",
  },
  language: {
    eyebrow: "03 / DISPLAY LANGUAGE",
    title: "Choose your language.",
    description: "This controls Aterves’s interface language.",
  },
  city: {
    eyebrow: "04 / CITY & TIME",
    title: "Choose your Home cities.",
    description: "Set the main and secondary clocks side by side.",
  },
  currency: {
    eyebrow: "05 / CURRENCY",
    title: "Choose your Home currencies.",
    description:
      "Your primary currency is used across Home FX and compatible plugins.",
  },
  "date-time": {
    eyebrow: "06 / DATE & TIME",
    title: "Choose how dates appear.",
    description:
      "The regional default follows your selected city. Timestamps use its time zone.",
  },
  plugins: {
    eyebrow: "07 / BUILT-IN PLUGINS · OPTIONAL",
    title: "Enable built-in plugins?",
    description:
      "Both are optional and stay disabled unless you turn them on.",
  },
  library: {
    eyebrow: "LIBRARY · OPTIONAL",
    title: "Create a Library folder?",
    description: "Documents, Pictures, Audio, and Videos are already included.",
  },
  finish: {
    eyebrow: "FINISH",
    title: "You’re all set.",
    description: "Start in your workspace, or jump straight into one of these.",
  },
};

export const BUILTIN_ONBOARDING_PLUGINS = [
  {
    id: "vault",
    name: "Vault",
    tag: "Built-in · E2EE",
    desc: "Passwords, TOTP 2FA & encrypted files",
  },
  {
    id: "vpn",
    name: "VPN",
    tag: "Built-in · WireGuard",
    desc: "Local WireGuard tunnels & exit IP monitor",
  },
] as const;

export function normalizeSelectedRootPath(
  selected: string,
  hasExistingDb: boolean
): string {
  const clean = selected.trim().replace(/[\\/]+$/, "");
  const lastSeg = clean.split(/[\\/]/).pop()?.toLowerCase() ?? "";
  if (lastSeg === "aterves" || hasExistingDb) {
    return clean;
  }
  return `${clean}\\Aterves`;
}

export function getOnboardingPrimaryLabel(
  step: OnboardingStep,
  selectedPlugins: string[],
  libraryFolder: string
): string {
  if (step === "finish") return "Finish";
  const isEmptyOptional =
    (step === "plugins" && selectedPlugins.length === 0) ||
    (step === "library" && !libraryFolder.trim());
  return isEmptyOptional ? "Skip" : "Continue";
}

export function OnboardingChoice({
  label,
  detail,
  selected,
  onClick,
}: {
  label: string;
  detail?: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group w-full min-h-[76px] p-4 border rounded-[2px] text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
      style={{
        borderColor: selected ? "var(--accent)" : "var(--rule-strong)",
        backgroundColor: selected ? "var(--accent-soft)" : "var(--bg-surface)",
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <span
          className="text-[14px] font-light"
          style={{ color: "var(--ink-primary)" }}
        >
          {label}
        </span>
        <span
          className="w-4 h-4 rounded-full border flex items-center justify-center"
          style={{
            borderColor: selected ? "var(--accent)" : "var(--rule-strong)",
          }}
        >
          {selected && (
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: "var(--accent)" }}
            />
          )}
        </span>
      </div>
      {detail && (
        <div
          className="mt-1.5 text-[10px] font-mono-tech"
          style={{ color: "var(--ink-muted)" }}
        >
          {detail}
        </div>
      )}
    </button>
  );
}

export function OnboardingBackdrop() {
  return (
    <>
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
        <span className="jp-zine-stamp font-jp-display w-5 h-5 flex items-center justify-center text-[10px]">
          宵
        </span>
        <span
          className="w-[1px] h-8"
          style={{ backgroundColor: "var(--rule-strong)" }}
        />
        <span
          className="font-jp-display text-[10px] tracking-[0.42em] font-extralight"
          style={{ writingMode: "vertical-rl" }}
        >
          アテルヴェス・静寂の作業空間
        </span>
      </div>
    </>
  );
}
