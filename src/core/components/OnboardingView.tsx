import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Database,
  FolderOpen,
  FolderPlus,
  HardDrive,
} from "lucide-react";
import type { Dictionary, Locale } from "../i18n";
import type { AtervesRootStatus } from "../types";
import { THEME_CATALOG, type JpStyleMode, type ThemeMode } from "../theme";
import { JP_STYLE_META } from "../jpStyleMeta";
import { Dropdown, Input } from "../ui";
import { normalizeCurrencyWatchlist, REGIONAL_CITIES, REGIONAL_CURRENCIES, type CityPreference, type CurrencyPreference } from "../regional";
import {
  inspectAtervesRootCandidate,
  pickAtervesRootDialog,
  type RootCandidateInfo,
} from "../../modules/workspaces/api";
import { ZineKanjiStamp } from "./ZineArt";

interface OnboardingViewProps {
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

type OnboardingStep = "root" | "workspace" | "choice" | "theme" | "style" | "language" | "city" | "currency" | "date-time" | "plugins" | "library" | "finish";

const BUILTIN_ONBOARDING_PLUGINS = [
  { id: "vault", name: "Vault", tag: "Built-in · E2EE", desc: "Passwords, TOTP 2FA & encrypted files" },
  { id: "vpn", name: "VPN", tag: "Built-in · WireGuard", desc: "Local WireGuard tunnels & exit IP monitor" },
] as const;

function OnboardingChoice({ label, detail, selected, onClick }: { label: string; detail?: string; selected: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="group w-full min-h-[76px] p-4 border rounded-[2px] text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer" style={{ borderColor: selected ? "var(--accent)" : "var(--rule-strong)", backgroundColor: selected ? "var(--accent-soft)" : "var(--bg-surface)" }}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[14px] font-light" style={{ color: "var(--ink-primary)" }}>{label}</span>
        <span className="w-4 h-4 rounded-full border flex items-center justify-center" style={{ borderColor: selected ? "var(--accent)" : "var(--rule-strong)" }}>{selected && <span className="w-2 h-2 rounded-full" style={{ backgroundColor: "var(--accent)" }} />}</span>
      </div>
      {detail && <div className="mt-1.5 text-[10px] font-mono-tech" style={{ color: "var(--ink-muted)" }}>{detail}</div>}
    </button>
  );
}

export function OnboardingView({
  t,
  locale,
  bilingual,
  rootStatus,
  initialStep,
  hasWorkspaces,
  onConfigureRoot,
  onCreateWorkspace,
  onEnterWorkspace,
  onFinishSetup,
  city,
  comparisonCity,
  homeCurrencies,
  currency,
  dateFormat,
  onLocaleChange,
  onBilingualChange,
  onCityChange,
  onComparisonCityChange,
  onCurrencyChange,
  onHomeCurrenciesChange,
  onDateFormatChange,
  theme,
  onThemeChange,
  jpStyle,
  onJpStyleChange,
  backgroundTexture,
  onBackgroundTextureChange,
}: OnboardingViewProps) {
  const orderedHomeCurrencies = normalizeCurrencyWatchlist([currency, ...homeCurrencies.filter((code) => code !== currency)]);
  const selectHomeCurrency = (slot: number, nextCurrency: CurrencyPreference) => {
    if (slot === 0) {
      onCurrencyChange(nextCurrency);
      return;
    }
    const next = [...orderedHomeCurrencies];
    const previousSlot = next.indexOf(nextCurrency);
    const displaced = next[slot];
    next[slot] = nextCurrency;
    if (previousSlot >= 0) next[previousSlot] = displaced;
    onHomeCurrenciesChange(next);
  };
  const selectPrimaryCity = (nextCity: CityPreference) => {
    if (nextCity === comparisonCity) onComparisonCityChange(city);
    onCityChange(nextCity);
  };
  const [step, setStep] = useState<OnboardingStep>(
    !rootStatus.configured ? "root" : initialStep ?? (hasWorkspaces ? "choice" : "workspace")
  );
  const [rootPath, setRootPath] = useState<string>(
    rootStatus.rootDir || rootStatus.configuredHint || ""
  );
  const [candidateInfo, setCandidateInfo] = useState<RootCandidateInfo | null>(null);
  const [wsName, setWsName] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [libraryFolder, setLibraryFolder] = useState("");
  const [selectedPlugins, setSelectedPlugins] = useState<string[]>([]);
  const [afterFinish, setAfterFinish] = useState<"none" | "plugins" | "vault" | "ai">("none");

  const toggleOnboardingPlugin = (id: string) => {
    setSelectedPlugins((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      if (id === "vault" && !next.includes("vault") && afterFinish === "vault") {
        setAfterFinish("none");
      }
      return next;
    });
  };

  useEffect(() => {
    if (!rootStatus.configured) {
      setStep("root");
    } else if (initialStep) {
      setStep(initialStep);
    }
    if (rootStatus.rootDir && !rootPath) {
      setRootPath(rootStatus.rootDir);
    }
  }, [rootStatus.configured, rootStatus.rootDir, initialStep, rootPath]);

  useEffect(() => {
    const trimmed = rootPath.trim();
    if (!trimmed) {
      setCandidateInfo(null);
      return;
    }
    let cancelled = false;
    void inspectAtervesRootCandidate(trimmed)
      .then((info) => {
        if (!cancelled) setCandidateInfo(info);
      })
      .catch(() => {
        if (!cancelled) setCandidateInfo(null);
      });
    return () => {
      cancelled = true;
    };
  }, [rootPath]);

  const handleBrowseRoot = async () => {
    setError(null);
    const selected = await pickAtervesRootDialog();
    if (!selected) return;

    const clean = selected.trim().replace(/[\\/]+$/, "");
    const lastSeg = clean.split(/[\\/]/).pop()?.toLowerCase() ?? "";

    // If the user picked an existing Aterves root (already has .aterves/aterves.db)
    // or a folder already named "Aterves", keep it as-is.
    // Otherwise (e.g. picking D:\ or D:\Data), auto-append \Aterves so they never
    // have to manually create the Aterves folder first.
    if (lastSeg === "aterves") {
      setRootPath(clean);
      return;
    }

    try {
      const info = await inspectAtervesRootCandidate(clean);
      if (info.hasExistingDb) {
        setRootPath(clean);
        return;
      }
    } catch {
      // Fallback to appending \Aterves
    }

    setRootPath(`${clean}\\Aterves`);
  };

  const handleSaveRoot = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = rootPath.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onConfigureRoot(trimmed);
      setStep("workspace");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = wsName.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onCreateWorkspace(trimmed);
      setWsName("");
      setStep("choice");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const activeRootClean = (rootStatus.rootDir || rootPath || "D:\\Aterves").replace(
    /[\\/]+$/,
    ""
  );

  const hasVault = selectedPlugins.includes("vault");
  const setupSteps: OnboardingStep[] = [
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
  const setupStepIndex = setupSteps.indexOf(step);
  const setupCopy: Partial<Record<OnboardingStep, { eyebrow: string; title: string; description: string }>> = {
    theme: { eyebrow: "01 / THEME", title: "How should Aterves look?", description: "Choose a starting theme and surface texture. You can refine colors later." },
    style: { eyebrow: "02 / UI STYLE & TYPOGRAPHY", title: "Choose your style & typography.", description: "Set the fonts, border motifs, and button feel across Aterves." },
    language: { eyebrow: "03 / DISPLAY LANGUAGE", title: "Choose your language.", description: "This controls Aterves’s interface language." },
    city: { eyebrow: "04 / CITY & TIME", title: "Choose your Home cities.", description: "Set the main and secondary clocks side by side." },
    currency: { eyebrow: "05 / CURRENCY", title: "Choose your Home currencies.", description: "Your primary currency is used across Home FX and compatible plugins." },
    "date-time": { eyebrow: "06 / DATE & TIME", title: "Choose how dates appear.", description: "The regional default follows your selected city. Timestamps use its time zone." },
    plugins: { eyebrow: "07 / BUILT-IN PLUGINS · OPTIONAL", title: "Enable built-in plugins?", description: "Both are optional and stay disabled unless you turn them on." },
    library: { eyebrow: "LIBRARY · OPTIONAL", title: "Create a Library folder?", description: "Documents, Pictures, Audio, and Videos are already included." },
    finish: { eyebrow: "FINISH", title: "You’re all set.", description: "Start in your workspace, or jump straight into one of these." },
  };
  const finishSetup = () => {
    setBusy(true);
    void onFinishSetup({
      enabledPluginIds: selectedPlugins,
      openPluginsSettings: afterFinish === "plugins",
      libraryFolder: libraryFolder.trim(),
      openVault: hasVault && afterFinish === "vault",
      openAi: afterFinish === "ai",
    })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false));
  };
  const continueSetup = () => {
    setError(null);
    if (step === "finish") { finishSetup(); return; }
    const nextIndex = setupSteps.indexOf(step) + 1;
    if (nextIndex < setupSteps.length) setStep(setupSteps[nextIndex]);
  };
  const isStepEmptyOptional =
    (step === "plugins" && selectedPlugins.length === 0) ||
    (step === "library" && !libraryFolder.trim());
  const primaryActionLabel =
    step === "finish" ? "Finish" : isStepEmptyOptional ? "Skip" : "Continue";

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

      {/* Minimalist Architectural Centerpiece */}
      <section className="w-full max-w-[580px]">
        <div className="flex items-center gap-2.5 mb-7">
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: "var(--accent)" }}
          />
          <span
            className="font-mono-tech text-[10px] tracking-[0.22em]"
            style={{ color: "var(--ink-muted)" }}
          >
            {step === "root"
              ? "STEP 01 // ATERVES ROOT"
              : step === "workspace"
              ? "STEP 02 // FIRST WORKSPACE"
              : step === "choice"
              ? "READY // OPTIONAL SETUP"
              : `STEP ${String(setupStepIndex + 3).padStart(2, "0")} // ${setupCopy[step]?.eyebrow ?? "WORKSPACE SETTINGS"}`}
          </span>
          {bilingual && (
            <ZineKanjiStamp
              kanji={step === "root" ? "礎" : "始"}
              label={step === "root" ? "保管先" : "作業空間"}
              showSlash
            />
          )}
        </div>

        {step === "root" ? (
          <form onSubmit={(e) => void handleSaveRoot(e)}>
            <h1
              className="aterves-display aterves-masthead-title text-[34px] leading-[1.18] mb-3"
              style={{ color: "var(--ink-primary)" }}
            >
              {locale === "ja"
                ? "アテルヴェスの保管フォルダを選択"
                : "Choose your Aterves home."}
            </h1>

            {bilingual && (
              <p
                className="font-jp-display text-[13px] font-extralight tracking-[0.1em] mb-5"
                style={{ color: "var(--ink-muted)" }}
              >
                {locale === "en"
                  ? "すべてのワークスペース・共有書庫・データベースの保存先。"
                  : "Home for all Workspaces, Shared Library, and Database."}
              </p>
            )}

            <p
              className="text-[13px] font-light leading-[1.7] max-w-[520px] mb-6"
              style={{ color: "var(--ink-secondary)" }}
            >
              All Aterves data, your shared Library (Documents, Pictures, Audio, Videos),
              and every Workspace will stay neatly inside this single folder — easy to
              back up, move, or sync.
            </p>

            {rootStatus.missingOnDisk && rootStatus.configuredHint && (
              <div
                className="mb-4 px-3.5 py-2.5 border rounded-[2px] font-mono-tech text-[11px]"
                style={{
                  borderColor: "var(--accent)",
                  backgroundColor: "var(--accent-soft)",
                  color: "var(--accent)",
                }}
              >
                Previous root not found on disk: {rootStatus.configuredHint}. Re-link or
                pick a folder below.
              </div>
            )}

            {/* Path picker */}
            <div className="flex items-center gap-2 mb-4">
              <div
                className="flex-1 min-w-0 h-10 px-3 border rounded-[2px] flex items-center gap-2"
                style={{
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-surface)",
                }}
              >
                <HardDrive
                  className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                  style={{ color: "var(--ink-faint)" }}
                />
                <input
                  type="text"
                  value={rootPath}
                  onChange={(e) => {
                    setRootPath(e.target.value);
                    setError(null);
                  }}
                  placeholder="e.g. D:\Aterves"
                  className="flex-1 min-w-0 bg-transparent outline-none font-mono-tech text-[12px]"
                  style={{ color: "var(--ink-primary)" }}
                />
              </div>
              <button
                type="button"
                onClick={() => void handleBrowseRoot()}
                className="h-10 px-4 rounded-[2px] border flex items-center gap-2 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                style={{
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--ink-primary)",
                }}
              >
                <FolderOpen className="w-3.5 h-3.5 stroke-[1.35]" />
                <span>Browse</span>
              </button>
            </div>

            {/* Layout preview */}
            <div
              className="mb-4 p-3.5 border rounded-[2px] font-mono-tech text-[10.5px] leading-[1.7]"
              style={{
                borderColor: "var(--rule)",
                backgroundColor: "var(--bg-surface)",
                color: "var(--ink-muted)",
              }}
            >
              <div style={{ color: "var(--ink-primary)" }}>{activeRootClean}\</div>
              <div className="pl-3">├── .aterves\ &nbsp;(aterves.db, moodboards, ashtray)</div>
              <div className="pl-3">
                ├── Library\ &nbsp;&nbsp;(Documents, Pictures, Audio, Videos)
              </div>
              <div className="pl-3">└── Workspaces\</div>
            </div>

            {/* Existing DB detection */}
            {candidateInfo?.hasExistingDb ? (
              <div
                className="mb-5 px-3.5 py-2.5 border rounded-[2px] flex items-center gap-2.5 text-[11.5px]"
                style={{
                  borderColor: "var(--accent)",
                  backgroundColor: "var(--accent-soft)",
                  color: "var(--accent)",
                }}
              >
                <Database className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Existing Aterves root detected — your database, notes, moodboards &amp;
                  workspaces will be re-linked intact.
                </span>
              </div>
            ) : null}

            {error && (
              <div
                className="mb-4 font-mono-tech text-[11px]"
                style={{ color: "var(--accent)" }}
              >
                {error}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 mb-10">
              <button
                type="submit"
                disabled={!rootPath.trim() || busy}
                className="aterves-btn aterves-btn-primary h-10 px-6 flex items-center gap-2 text-[11.5px] font-normal cursor-pointer disabled:opacity-45"
                style={{
                  backgroundColor: "var(--ink-primary)",
                  color: "var(--bg-canvas)",
                }}
              >
                <Check className="w-3.5 h-3.5 stroke-[1.6]" />
                <span>
                  {busy
                    ? "Initializing..."
                    : candidateInfo?.hasExistingDb
                    ? "Link Aterves Root"
                    : "Use This Folder"}
                </span>
              </button>

              {rootStatus.configured && hasWorkspaces && (
                <button
                  type="button"
                  onClick={onEnterWorkspace}
                  className="aterves-btn aterves-btn-outline h-10 px-5 flex items-center gap-1.5 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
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
          </form>
        ) : step === "workspace" ? (
          <form onSubmit={(e) => void handleCreateWorkspace(e)}>
            <h1
              className="aterves-display aterves-masthead-title text-[34px] leading-[1.18] mb-3"
              style={{ color: "var(--ink-primary)" }}
            >
              {locale === "ja"
                ? "最初のワークスペースを作成"
                : "Create a workspace."}
            </h1>

            {bilingual && (
              <p
                className="font-jp-display text-[13px] font-extralight tracking-[0.1em] mb-5"
                style={{ color: "var(--ink-muted)" }}
              >
                {locale === "en"
                  ? "名前を入力するだけで自動的に作成されます。"
                  : "Enter a name — it is created inside your Aterves root."}
              </p>
            )}

            <p
              className="text-[13px] font-light leading-[1.7] max-w-[500px] mb-6"
              style={{ color: "var(--ink-secondary)" }}
            >
              No folder picker needed — workspaces are always created inside your Aterves
              Root so everything stays portable and organized.
            </p>

            <div className="mb-3">
              <Input
                type="text"
                autoFocus
                value={wsName}
                onChange={(e) => {
                  setWsName(e.target.value);
                  setError(null);
                }}
                placeholder="e.g. studio, design, dump"
                className="h-10 px-3.5 bg-surface"
              />
            </div>

            <div
              className="mb-5 px-3 py-2 border rounded-[2px] font-mono-tech text-[10.5px] truncate"
              style={{
                borderColor: "var(--rule)",
                backgroundColor: "var(--bg-surface)",
                color: "var(--ink-faint)",
              }}
            >
              {activeRootClean}\Workspaces\{wsName.trim() || "<workspace_name>"}
            </div>

            {error && (
              <div
                className="mb-4 font-mono-tech text-[11px]"
                style={{ color: "var(--accent)" }}
              >
                {error}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 mb-10">
              <button
                type="submit"
                disabled={!wsName.trim() || busy}
                className="aterves-btn aterves-btn-primary h-10 px-6 flex items-center gap-2 text-[11.5px] font-normal cursor-pointer disabled:opacity-45"
                style={{
                  backgroundColor: "var(--ink-primary)",
                  color: "var(--bg-canvas)",
                }}
              >
                <FolderPlus className="w-3.5 h-3.5 stroke-[1.45]" />
                <span>{busy ? "Creating..." : "Create Workspace"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep("root");
                }}
                className="h-10 px-4 rounded-[2px] border flex items-center gap-1.5 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-secondary)",
                }}
              >
                <ArrowLeft className="w-3.5 h-3.5 stroke-[1.35]" />
                <span>Change Root</span>
              </button>

              {hasWorkspaces && (
                <button
                  type="button"
                  onClick={onEnterWorkspace}
                  className="aterves-btn aterves-btn-outline h-10 px-5 flex items-center gap-1.5 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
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
          </form>
        ) : step === "choice" ? (
          <div className="w-full max-w-[520px]">
            <h1
              className="aterves-display aterves-masthead-title text-[34px] leading-[1.18] mb-3"
              style={{ color: "var(--ink-primary)" }}
            >
              {locale === "ja"
                ? "ワークスペースの準備が整いました。"
                : "Your workspace is ready."}
            </h1>

            {bilingual && (
              <p
                className="font-jp-display text-[13px] font-extralight tracking-[0.1em] mb-5"
                style={{ color: "var(--ink-muted)" }}
              >
                {locale === "en"
                  ? "今すぐ始めることも、先に表示やプラグインを設定することもできます。"
                  : "Start right away, or customize appearance and plugins first."}
              </p>
            )}

            <p
              className="text-[13px] font-light leading-[1.7] max-w-[500px] mb-8"
              style={{ color: "var(--ink-secondary)" }}
            >
              {locale === "ja"
                ? "初期設定のまま使い始めるか、外観・言語・都市・通貨・プラグインを今すぐ調整できます。あとから設定画面でいつでも変更できます。"
                : "Start right away with Aterves defaults, or spend a moment customizing look & feel, language, cities, currencies, and optional plugins. Everything can be changed later in Settings."}
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep("theme");
                }}
                className="aterves-btn aterves-btn-primary h-10 px-6 flex items-center gap-2 text-[11.5px] font-normal transition-opacity hover:opacity-90 cursor-pointer"
                style={{
                  backgroundColor: "var(--ink-primary)",
                  color: "var(--bg-canvas)",
                }}
              >
                <span>{locale === "ja" ? "今すぐ設定する" : "Configure now"}</span>
                <ArrowRight className="w-3.5 h-3.5 stroke-[1.6]" />
              </button>

              <button
                type="button"
                onClick={onEnterWorkspace}
                className="aterves-btn aterves-btn-outline h-10 px-5 rounded-[2px] border flex items-center gap-1.5 text-[11.5px] font-light transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-secondary)",
                }}
              >
                <span>{locale === "ja" ? "あとで設定する" : "Configure later"}</span>
                <ArrowUpRight className="w-3.5 h-3.5 stroke-[1.35]" />
              </button>
            </div>
          </div>
        ) : (
          <div className="w-full max-w-[520px]">
            <div className="flex gap-1 mb-7" aria-label="Setup progress">
              {setupSteps.map((item, index) => <span key={item} className="h-[2px] flex-1" style={{ backgroundColor: index <= setupStepIndex ? "var(--accent)" : "var(--rule-strong)" }} />)}
            </div>
            <div className="font-mono-tech text-[9px] tracking-[0.18em] mb-2" style={{ color: "var(--accent)" }}>{setupCopy[step]?.eyebrow}</div>
            <h1 className="aterves-display aterves-masthead-title text-[34px] leading-[1.18] mb-3" style={{ color: "var(--ink-primary)" }}>{setupCopy[step]?.title}</h1>
            <p className="text-[13px] font-light leading-[1.7] mb-7" style={{ color: "var(--ink-secondary)" }}>{setupCopy[step]?.description}</p>

            {step === "theme" && (
              <div className="grid grid-cols-1 gap-2">
                {THEME_CATALOG.map((opt) => {
                  const selected = theme === opt.id;
                  const badge =
                    opt.id === "vesper-basalt"
                      ? locale === "ja"
                        ? "標準"
                        : "Brand Default"
                      : opt.id === "vesper-pearl"
                      ? locale === "ja"
                        ? "ブランド明"
                        : "Brand Light"
                      : opt.id === "obsidian-smoke"
                      ? locale === "ja"
                        ? "クラシック暗"
                        : "Classic Dark"
                      : opt.id === "alabaster-paper"
                      ? locale === "ja"
                        ? "クラシック明"
                        : "Classic Light"
                      : null;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onThemeChange(opt.id)}
                      className="group w-full min-h-[76px] p-3 border rounded-[2px] text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer flex items-center gap-3.5"
                      style={{
                        borderColor: selected ? "var(--accent)" : "var(--rule-strong)",
                        backgroundColor: selected ? "var(--accent-soft)" : "var(--bg-surface)",
                      }}
                    >
                      <div
                        className="w-[74px] h-[48px] shrink-0 rounded-[2px] border flex flex-col justify-between p-1.5 overflow-hidden"
                        style={{
                          background: opt.canvas,
                          borderColor: "var(--rule-strong)",
                        }}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className="w-7 h-1.5 rounded-[1px]"
                            style={{ backgroundColor: opt.ink }}
                          />
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: opt.accent }}
                          />
                        </div>
                        <div className="flex items-center gap-1">
                          <span
                            className="h-2.5 flex-1 rounded-[1px] border"
                            style={{
                              backgroundColor: opt.surface,
                              borderColor: "rgba(128,128,128,0.22)",
                            }}
                          />
                          <span
                            className="w-4 h-2.5 rounded-[1px]"
                            style={{ backgroundColor: opt.accent }}
                          />
                        </div>
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className="text-[14px] font-light"
                            style={{ color: "var(--ink-primary)" }}
                          >
                            {locale === "ja" ? opt.labelJa : opt.labelEn}
                          </span>
                          {badge && (
                            <span
                              className="font-mono-tech text-[9px] uppercase tracking-[0.08em] px-1.5 py-[1px] rounded-[2px]"
                              style={{
                                backgroundColor: "var(--bg-canvas)",
                                color: selected ? "var(--accent)" : "var(--ink-faint)",
                              }}
                            >
                              {badge}
                            </span>
                          )}
                        </div>
                        <div
                          className="mt-1 text-[10px] font-mono-tech truncate"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          {locale === "ja" ? opt.noteJa : opt.noteEn}
                        </div>
                      </div>

                      <span
                        className="w-4 h-4 rounded-full border flex items-center justify-center shrink-0"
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
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => onBackgroundTextureChange(!backgroundTexture)}
                  className="w-full mt-2 p-3.5 border rounded-[2px] flex items-center justify-between gap-4 text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{
                    borderColor: backgroundTexture ? "var(--accent)" : "var(--rule-strong)",
                    backgroundColor: backgroundTexture ? "var(--accent-soft)" : "var(--bg-surface)",
                  }}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="text-[13.5px] font-light"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {locale === "ja"
                          ? "背景テクスチャ・粒子オーバーレイ"
                          : "Background Texture & Grain"}
                      </span>
                      <span
                        className="font-mono-tech text-[9px] uppercase tracking-[0.1em] px-1.5 py-[1px] rounded-[2px]"
                        style={{
                          backgroundColor: "var(--bg-canvas)",
                          color: backgroundTexture ? "var(--accent)" : "var(--ink-faint)",
                        }}
                      >
                        {backgroundTexture ? "ON" : "OFF"}
                      </span>
                    </div>
                    <div
                      className="mt-1 text-[11px] font-light"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {locale === "ja"
                        ? "画面全体に微細なフィルム・紙質の粒子テクスチャを表示します。"
                        : "Show subtle analog paper/film grain overlay across the workspace."}
                    </div>
                  </div>
                  <span
                    className="w-9 h-5 rounded-full p-0.5 flex items-center transition-colors shrink-0"
                    style={{
                      backgroundColor: backgroundTexture ? "var(--accent)" : "var(--rule-strong)",
                      justifyContent: backgroundTexture ? "flex-end" : "flex-start",
                    }}
                  >
                    <span
                      className="w-4 h-4 rounded-full"
                      style={{ backgroundColor: "var(--bg-canvas)" }}
                    />
                  </span>
                </button>
              </div>
            )}
            {step === "style" && (
              <div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {JP_STYLE_META.map((opt) => {
                      const active = jpStyle === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onJpStyleChange(opt.id)}
                          className="p-2.5 border text-left transition-colors cursor-pointer space-y-1.5 hover:bg-[var(--bg-hover)]"
                          style={{
                            borderRadius: "var(--ui-card-radius, 2px)",
                            backgroundColor: active
                              ? "var(--accent-soft)"
                              : "var(--bg-surface)",
                            borderColor: active ? "var(--accent)" : "var(--rule-strong)",
                          }}
                        >
                          <div
                            className="h-10 px-2.5 border flex items-center justify-between gap-2 overflow-hidden"
                            style={{
                              backgroundColor: "var(--bg-canvas)",
                              borderColor: "var(--rule)",
                              borderRadius: opt.btnRadius,
                            }}
                          >
                            <div className="min-w-0">
                              <div
                                className="text-[13px] leading-tight truncate"
                                style={{
                                  fontFamily: opt.displayFont,
                                  fontWeight: opt.id === "shibuya-street" ? 700 : 500,
                                  fontStyle:
                                    opt.id === "kyoto-mincho" ? "italic" : "normal",
                                  letterSpacing:
                                    opt.id === "cyber-brutal" ? "0.08em" : "0.04em",
                                  color: "var(--ink-primary)",
                                }}
                              >
                                {opt.titleSample}
                              </div>
                              <div
                                className="text-[9.5px] tracking-[0.12em] mt-0.5 truncate"
                                style={{
                                  fontFamily: opt.jpFont,
                                  color: "var(--ink-muted)",
                                }}
                              >
                                {opt.jpSample}
                              </div>
                            </div>
                            <span
                              className="px-1.5 py-0.5 text-[9.5px] shrink-0"
                              style={{
                                fontFamily: opt.displayFont,
                                backgroundColor: active
                                  ? "var(--accent)"
                                  : "var(--bg-elevated)",
                                color: active
                                  ? "var(--accent-ink)"
                                  : "var(--ink-primary)",
                                borderRadius: opt.btnRadius,
                                border: opt.btnBorder,
                                boxShadow: opt.btnShadow,
                              }}
                            >
                              {opt.kanji}
                            </span>
                          </div>
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className="text-[12px] truncate"
                                style={{
                                  fontFamily: opt.displayFont,
                                  color: active
                                    ? "var(--ink-primary)"
                                    : "var(--ink-secondary)",
                                  fontWeight: active ? 600 : 400,
                                }}
                              >
                                {locale === "ja" ? opt.labelJa : opt.labelEn}
                              </span>
                              {active && (
                                <Check
                                  className="w-3.5 h-3.5 stroke-[2] shrink-0"
                                  style={{ color: "var(--accent)" }}
                                />
                              )}
                            </div>
                            <div
                              className="text-[10px] font-light mt-0.5 truncate"
                              style={{ color: "var(--ink-muted)" }}
                            >
                              {locale === "ja" ? opt.descJa : opt.descEn}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
              </div>
            )}
            {step === "language" && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <OnboardingChoice
                    label="English"
                    detail="EN · Primary English interface"
                    selected={locale === "en"}
                    onClick={() => onLocaleChange("en")}
                  />
                  <OnboardingChoice
                    label="日本語"
                    detail="JA · 日本語メインUI"
                    selected={locale === "ja"}
                    onClick={() => onLocaleChange("ja")}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => onBilingualChange(!bilingual)}
                  className="w-full p-3.5 border rounded-[2px] flex items-center justify-between gap-4 text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{
                    borderColor: bilingual ? "var(--accent)" : "var(--rule-strong)",
                    backgroundColor: bilingual ? "var(--accent-soft)" : "var(--bg-surface)",
                  }}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[13.5px] font-light" style={{ color: "var(--ink-primary)" }}>
                        {locale === "ja" ? "日英併記モード" : "Bilingual labels"}
                      </span>
                      <span
                        className="font-mono-tech text-[9px] uppercase tracking-[0.1em] px-1.5 py-[1px] rounded-[2px]"
                        style={{
                          backgroundColor: "var(--bg-canvas)",
                          color: bilingual ? "var(--accent)" : "var(--ink-faint)",
                        }}
                      >
                        {bilingual ? "EN/JP ON" : "SINGLE"}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] font-light" style={{ color: "var(--ink-muted)" }}>
                      {locale === "ja"
                        ? "見出しやナビゲーションに英語と日本語を併記します。"
                        : "Show subtle Japanese subtitles alongside English labels (and vice versa)."}
                    </div>
                  </div>
                  <span
                    className="w-9 h-5 rounded-full p-0.5 flex items-center transition-colors shrink-0"
                    style={{
                      backgroundColor: bilingual ? "var(--accent)" : "var(--rule-strong)",
                      justifyContent: bilingual ? "flex-end" : "flex-start",
                    }}
                  >
                    <span
                      className="w-4 h-4 rounded-full"
                      style={{ backgroundColor: "var(--bg-canvas)" }}
                    />
                  </span>
                </button>

                <div
                  className="p-3.5 border rounded-[2px] space-y-2.5"
                  style={{
                    borderColor: "var(--rule)",
                    backgroundColor: "var(--bg-surface)",
                  }}
                >
                  <div
                    className="font-mono-tech text-[9px] tracking-[0.16em]"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {locale === "ja" ? "プレビュー" : "LIVE EXAMPLE"}
                  </div>
                  <div className="flex items-baseline gap-2.5">
                    <span
                      className="aterves-display text-[15px] tracking-[0.1em]"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {locale === "ja" ? "設定" : "SETTINGS"}
                    </span>
                    {bilingual && (
                      <span
                        className="font-jp-display text-[11px] font-extralight tracking-[0.12em]"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {locale === "ja" ? "SETTINGS" : "設定"}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {(
                      [
                        { en: "Workspaces", ja: "ワークスペース" },
                        { en: "Library", ja: "書庫" },
                        { en: "Focus Timer", ja: "集中タイマー" },
                      ] as const
                    ).map((item) => (
                      <span
                        key={item.en}
                        className="px-2.5 py-1 rounded-[2px] border text-[11px] flex items-center gap-1.5"
                        style={{
                          borderColor: "var(--rule)",
                          backgroundColor: "var(--bg-canvas)",
                          color: "var(--ink-secondary)",
                        }}
                      >
                        <span>{locale === "ja" ? item.ja : item.en}</span>
                        {bilingual && (
                          <span
                            className="text-[10px]"
                            style={{ color: "var(--ink-faint)" }}
                          >
                            {locale === "ja" ? item.en : item.ja}
                          </span>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}
            {step === "city" && (
              <div className="grid grid-cols-1 gap-3.5">
                {(
                  [
                    {
                      key: "main",
                      label: locale === "ja" ? "メイン都市" : "MAIN CITY",
                      value: city,
                      options: REGIONAL_CITIES,
                      onChange: (value: CityPreference) => selectPrimaryCity(value),
                    },
                    {
                      key: "secondary",
                      label: locale === "ja" ? "比較都市" : "SECONDARY CITY",
                      value: comparisonCity,
                      options: REGIONAL_CITIES.filter((option) => option.id !== city),
                      onChange: onComparisonCityChange,
                    },
                  ] as const
                ).map((slot) => {
                  const current = REGIONAL_CITIES.find((c) => c.id === slot.value);
                  return (
                    <div
                      key={slot.key}
                      className="p-3.5 border rounded-[2px] space-y-2"
                      style={{
                        borderColor: "var(--rule)",
                        backgroundColor: "var(--bg-surface)",
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="text-[10px] font-mono-tech tracking-[0.14em]"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {slot.label}
                        </span>
                        {current && (
                          <span
                            className="text-[10.5px] font-mono-tech flex items-center gap-1.5"
                            style={{ color: "var(--ink-muted)" }}
                          >
                            <span
                              className="font-jp-display text-[10px] px-1 border rounded-[1px]"
                              style={{
                                borderColor: "var(--rule-strong)",
                                color: "var(--ink-secondary)",
                              }}
                            >
                              {current.mark}
                            </span>
                            <span>{current.zone}</span>
                          </span>
                        )}
                      </div>
                      <Dropdown<CityPreference>
                        variant="field"
                        size="md"
                        className="w-full"
                        value={slot.value}
                        options={slot.options.map((option) => ({
                          value: option.id,
                          label: `${option.name} — ${option.country} (${option.zone})`,
                        }))}
                        onChange={slot.onChange}
                      />
                    </div>
                  );
                })}
              </div>
            )}
            {step === "currency" && (
              <div className="grid grid-cols-1 gap-3">
                {(
                  [
                    {
                      label: locale === "ja" ? "メイン通貨（既定）" : "MAIN CURRENCY · DEFAULT",
                      slot: 0,
                    },
                    {
                      label: locale === "ja" ? "第2通貨" : "SECOND CURRENCY",
                      slot: 1,
                    },
                    {
                      label: locale === "ja" ? "第3通貨" : "THIRD CURRENCY",
                      slot: 2,
                    },
                  ] as const
                ).map(({ label, slot }) => {
                  const selectedCode = orderedHomeCurrencies[slot];
                  const current = REGIONAL_CURRENCIES.find((c) => c.code === selectedCode);
                  return (
                    <div
                      key={slot}
                      className="p-3.5 border rounded-[2px] space-y-2"
                      style={{
                        borderColor: "var(--rule)",
                        backgroundColor: "var(--bg-surface)",
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="text-[10px] font-mono-tech tracking-[0.14em]"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {label}
                        </span>
                        {current && (
                          <span
                            className="text-[11px] font-mono-tech"
                            style={{ color: slot === 0 ? "var(--accent)" : "var(--ink-muted)" }}
                          >
                            {current.symbol} · {current.code}
                          </span>
                        )}
                      </div>
                      <Dropdown<CurrencyPreference>
                        variant="field"
                        size="md"
                        className="w-full"
                        value={selectedCode}
                        options={REGIONAL_CURRENCIES.map((option) => ({
                          value: option.code,
                          label: `${option.code} — ${option.name} (${option.symbol})`,
                          disabled:
                            slot > 0 &&
                            orderedHomeCurrencies.some(
                              (selected, index) => selected === option.code && index !== slot
                            ),
                        }))}
                        onChange={(value) => selectHomeCurrency(slot, value)}
                      />
                    </div>
                  );
                })}
              </div>
            )}
            {step === "date-time" && <div className="grid grid-cols-1 gap-2.5"><OnboardingChoice label="City default" detail="Use the selected city’s regional date format" selected={dateFormat === "system"} onClick={() => onDateFormatChange("system")} /><OnboardingChoice label="Month / day / year" detail="12/31/2026" selected={dateFormat === "mdy"} onClick={() => onDateFormatChange("mdy")} /><OnboardingChoice label="Day / month / year" detail="31/12/2026" selected={dateFormat === "dmy"} onClick={() => onDateFormatChange("dmy")} /><OnboardingChoice label="Year-month-day" detail="2026-12-31" selected={dateFormat === "ymd"} onClick={() => onDateFormatChange("ymd")} /></div>}
            {step === "plugins" && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {BUILTIN_ONBOARDING_PLUGINS.map((plugin) => {
                    const selected = selectedPlugins.includes(plugin.id);
                    return (
                      <button
                        key={plugin.id}
                        type="button"
                        onClick={() => toggleOnboardingPlugin(plugin.id)}
                        className="group w-full p-3.5 border rounded-[2px] text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{
                          borderColor: selected ? "var(--accent)" : "var(--rule-strong)",
                          backgroundColor: selected ? "var(--accent-soft)" : "var(--bg-surface)",
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[13.5px] font-light truncate" style={{ color: "var(--ink-primary)" }}>
                              {plugin.name}
                            </span>
                            <span
                              className="font-mono-tech text-[9px] uppercase px-1.5 py-[1px] rounded-[2px] shrink-0"
                              style={{
                                backgroundColor: "var(--bg-base)",
                                color: selected ? "var(--accent)" : "var(--ink-faint)",
                              }}
                            >
                              {plugin.tag}
                            </span>
                          </div>
                          <span
                            className="w-4 h-4 rounded-[2px] border flex items-center justify-center shrink-0"
                            style={{
                              borderColor: selected ? "var(--accent)" : "var(--rule-strong)",
                              backgroundColor: selected ? "var(--accent)" : "transparent",
                              color: "var(--accent-ink, #fff)",
                            }}
                          >
                            {selected && <Check className="w-2.5 h-2.5 stroke-[2.2]" />}
                          </span>
                        </div>
                        <div className="mt-1.5 text-[11px] font-light leading-snug" style={{ color: "var(--ink-muted)" }}>
                          {plugin.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <p
                  className="text-[11px] font-light"
                  style={{ color: "var(--ink-faint)" }}
                >
                  More plugins are available anytime in{" "}
                  <span className="font-mono-tech text-[10px]" style={{ color: "var(--ink-muted)" }}>
                    Settings → Plugins → Catalog
                  </span>
                  .
                </p>
              </div>
            )}
            {step === "library" && (
              <Input
                autoFocus
                value={libraryFolder}
                onChange={(e) => setLibraryFolder(e.target.value)}
                placeholder="New Library folder name"
                className="h-10 bg-surface"
              />
            )}
            {step === "finish" && (
              <div className="grid grid-cols-1 gap-2.5">
                <OnboardingChoice
                  label="Open workspace"
                  detail="Start using Aterves right away"
                  selected={afterFinish === "none"}
                  onClick={() => setAfterFinish("none")}
                />
                <OnboardingChoice
                  label="Browse plugin catalog"
                  detail="Open Settings → Plugins to install official plugins from atervesdev/plugins"
                  selected={afterFinish === "plugins"}
                  onClick={() => setAfterFinish("plugins")}
                />
                {hasVault && (
                  <OnboardingChoice
                    label="Set up Vault"
                    detail="Initialize an encrypted Vault and choose its unlock method"
                    selected={afterFinish === "vault"}
                    onClick={() => setAfterFinish("vault")}
                  />
                )}
                <OnboardingChoice
                  label="Set up Aterves AI"
                  detail="Open AI settings to choose a provider and configure a model"
                  selected={afterFinish === "ai"}
                  onClick={() => setAfterFinish("ai")}
                />
              </div>
            )}
            {error && <div className="mt-4 font-mono-tech text-[11px]" style={{ color: "var(--accent)" }}>{error}</div>}
            <div className="flex items-center justify-between gap-3 mt-8">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setError(null);
                  setStep(setupStepIndex > 0 ? setupSteps[setupStepIndex - 1] : "choice");
                }}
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
                  onClick={continueSetup}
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
        )}

        {/* Hairline Minimal Footer Specs (only on root & workspace steps) */}
        {(step === "root" || step === "workspace") && (
          <div
            className="pt-5 border-t flex flex-wrap items-center justify-between gap-4 font-mono-tech text-[10px]"
            style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
          >
            <span>01 // PICK ATERVES ROOT</span>
            <span>02 // SHARED LIBRARY</span>
            <span>03 // MANAGED WORKSPACES</span>
          </div>
        )}
      </section>
    </main>
  );
}
