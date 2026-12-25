import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Database,
  FolderOpen,
  FolderPlus,
  HardDrive,
} from "lucide-react";
import type { Dictionary, Locale } from "../i18n";
import type { AtervesRootStatus } from "../types";
import type { ThemeMode } from "../theme";
import { Checkbox, Dropdown, Input } from "../ui";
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
  onConfigureRoot: (rootPath: string, migrateLegacy: boolean) => Promise<AtervesRootStatus>;
  onCreateWorkspace: (name: string) => Promise<void>;
  onEnterWorkspace: () => void;
  onFinishSetup: (options: {
    enabledPluginIds: string[];
    openPluginsSettings: boolean;
    walletName: string;
    walletType: string;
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
  onCityChange: (city: CityPreference) => void;
  onComparisonCityChange: (city: CityPreference) => void;
  onCurrencyChange: (currency: CurrencyPreference) => void;
  onHomeCurrenciesChange: (currencies: CurrencyPreference[]) => void;
  onDateFormatChange: (format: "system" | "mdy" | "dmy" | "ymd") => void;
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
}

type OnboardingStep = "root" | "workspace" | "appearance" | "language" | "city" | "currency" | "date-time" | "plugins" | "wallet" | "library" | "vault" | "ai";

const FEATURED_ONBOARDING_PLUGINS = [
  { id: "vault", name: "Vault", tag: "E2EE", desc: "Passwords, TOTP 2FA & encrypted files" },
  { id: "calculator", name: "Calculator", tag: "Alt+C", desc: "Quick floating math & conversions" },
  { id: "focus", name: "Focus Timer", tag: "Alt+P", desc: "Pomodoro & session tracking" },
  { id: "git", name: "Git", tag: "Status Bar", desc: "Branches, commits & diff history" },
  { id: "expenses", name: "Expenses", tag: "Ledger", desc: "Local wallets, budgets & receipts" },
  { id: "tasks", name: "Tasks", tag: "Kanban", desc: "Project boards & checklists" },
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
  onCityChange,
  onComparisonCityChange,
  onCurrencyChange,
  onHomeCurrenciesChange,
  onDateFormatChange,
  theme,
  onThemeChange,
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
    !rootStatus.configured ? "root" : initialStep ?? "workspace"
  );
  const [rootPath, setRootPath] = useState<string>(
    rootStatus.rootDir || rootStatus.configuredHint || ""
  );
  const [candidateInfo, setCandidateInfo] = useState<RootCandidateInfo | null>(null);
  const [migrateLegacy, setMigrateLegacy] = useState<boolean>(true);
  const [wsName, setWsName] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [walletName, setWalletName] = useState("");
  const [walletType, setWalletType] = useState("");
  const [libraryFolder, setLibraryFolder] = useState("");
  const [selectedPlugins, setSelectedPlugins] = useState<string[]>([]);
  const [openPluginsAfter, setOpenPluginsAfter] = useState(false);
  const [openVaultAfter, setOpenVaultAfter] = useState(false);

  const toggleOnboardingPlugin = (id: string) => {
    setSelectedPlugins((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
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
      const shouldMigrate =
        rootStatus.hasLegacyAppdata && !candidateInfo?.hasExistingDb && migrateLegacy;
      await onConfigureRoot(trimmed, shouldMigrate);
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
      setStep("appearance");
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
  const hasExpenses = selectedPlugins.includes("expenses");
  const hasVault = selectedPlugins.includes("vault");
  const setupSteps: OnboardingStep[] = [
    "appearance",
    "language",
    "city",
    "currency",
    "date-time",
    "plugins",
    ...(hasExpenses ? (["wallet"] as const) : []),
    "library",
    ...(hasVault ? (["vault"] as const) : []),
    "ai",
  ];
  const setupStepIndex = setupSteps.indexOf(step);
  const setupCopy: Partial<Record<OnboardingStep, { eyebrow: string; title: string; description: string }>> = {
    appearance: { eyebrow: "01 / LOOK & FEEL", title: "How should Aterves look?", description: "Choose a starting appearance. You can refine colors and typography later." },
    language: { eyebrow: "02 / DISPLAY LANGUAGE", title: "Choose your language.", description: "This controls Aterves’s interface language." },
    city: { eyebrow: "03 / CITY & TIME", title: "Choose your Home cities.", description: "Set the main and secondary clocks side by side." },
    currency: { eyebrow: "04 / CURRENCY", title: "Choose your Home currencies.", description: "The first currency is also the default for new wallets and expenses." },
    "date-time": { eyebrow: "05 / DATE & TIME", title: "Choose how dates appear.", description: "The regional default follows your selected city. Timestamps use its time zone." },
    plugins: { eyebrow: "06 / PLUGINS · OPTIONAL", title: "Pick optional plugins.", description: "All optional plugins start disabled for a clean workspace. Enable the ones you want now, or browse all 16 later in Settings." },
    wallet: { eyebrow: "WALLET · OPTIONAL", title: "Add your first wallet?", description: "Skip this if you’d rather start with an empty ledger." },
    library: { eyebrow: "LIBRARY · OPTIONAL", title: "Create a Library folder?", description: "Documents, Pictures, Audio, and Videos are already included." },
    vault: { eyebrow: "VAULT · OPTIONAL", title: "Set up your Vault now?", description: "Vault setup will open after you finish this guide." },
    ai: { eyebrow: "AI · OPTIONAL", title: "Set up Aterves AI now?", description: "AI settings will open after you finish this guide." },
  };
  const finishSetup = (openAi: boolean) => {
    setBusy(true);
    void onFinishSetup({
      enabledPluginIds: selectedPlugins,
      openPluginsSettings: openPluginsAfter,
      walletName: hasExpenses ? walletName.trim() : "",
      walletType: hasExpenses ? walletType.trim() : "",
      libraryFolder: libraryFolder.trim(),
      openVault: hasVault && openVaultAfter,
      openAi,
    })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false));
  };
  const continueSetup = () => {
    setError(null);
    if (step === "wallet" && Boolean(walletName.trim()) !== Boolean(walletType.trim())) {
      setError("Enter both a wallet name and type, or skip this step.");
      return;
    }
    if (step === "vault") setOpenVaultAfter(true);
    if (step === "ai") { finishSetup(true); return; }
    const nextIndex = setupSteps.indexOf(step) + 1;
    if (nextIndex < setupSteps.length) setStep(setupSteps[nextIndex]);
  };
  const skipSetup = () => {
    setError(null);
    if (step === "plugins") {
      setSelectedPlugins([]);
      setOpenPluginsAfter(false);
    }
    if (step === "wallet") { setWalletName(""); setWalletType(""); }
    if (step === "library") setLibraryFolder("");
    if (step === "vault") { setOpenVaultAfter(false); setStep("ai"); return; }
    if (step === "ai") { finishSetup(false); return; }
    const nextIndex = setupSteps.indexOf(step) + 1;
    if (nextIndex < setupSteps.length) setStep(setupSteps[nextIndex]);
  };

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
            {step === "root" ? "STEP 01 // ATERVES ROOT" : step === "workspace" ? "STEP 02 // FIRST WORKSPACE" : `STEP ${String(setupStepIndex + 3).padStart(2, "0")} // ${setupCopy[step]?.eyebrow ?? "WORKSPACE SETTINGS"}`}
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

            {/* Existing DB detection or Legacy AppData migration */}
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
            ) : rootStatus.hasLegacyAppdata ? (
              <label
                className="mb-5 px-3.5 py-2.5 border rounded-[2px] flex items-center gap-2.5 text-[11.5px] cursor-pointer select-none"
                style={{
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--ink-secondary)",
                }}
              >
                <Checkbox
                  checked={migrateLegacy}
                  onChange={(e) => setMigrateLegacy(e.target.checked)}
                />
                <span>
                  Migrate existing data from %LOCALAPPDATA% (Notes, Moodboards, Ashtray,
                  Preferences) into this root
                </span>
              </label>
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
        ) : (
          <div className="w-full max-w-[520px]">
            <div className="flex gap-1 mb-7" aria-label="Setup progress">
              {setupSteps.map((item, index) => <span key={item} className="h-[2px] flex-1" style={{ backgroundColor: index <= setupStepIndex ? "var(--accent)" : "var(--rule-strong)" }} />)}
            </div>
            <div className="font-mono-tech text-[9px] tracking-[0.18em] mb-2" style={{ color: "var(--accent)" }}>{setupCopy[step]?.eyebrow}</div>
            <h1 className="aterves-display aterves-masthead-title text-[34px] leading-[1.18] mb-3" style={{ color: "var(--ink-primary)" }}>{setupCopy[step]?.title}</h1>
            <p className="text-[13px] font-light leading-[1.7] mb-7" style={{ color: "var(--ink-secondary)" }}>{setupCopy[step]?.description}</p>

            {step === "appearance" && <div className="grid grid-cols-1 gap-2">{([["vesper-basalt", "Vesper Basalt · Brand Default", "Dark basalt gray-brown, pearly ivory & pale green"], ["vesper-pearl", "Vesper Pearl · Brand Light", "Pearly ivory-white, dark basalt & pale sage"], ["obsidian-smoke", "Obsidian Smoke · Classic Dark", "Deep obsidian studio canvas"], ["alabaster-paper", "Alabaster Paper · Classic Light", "Quiet archival paper canvas"], ["system", "System Sync", "Follow OS using Vesper Basalt / Vesper Pearl"]] as const).map(([value, label, detail]) => <OnboardingChoice key={value} label={label} detail={detail} selected={theme === value} onClick={() => onThemeChange(value)} />)}</div>}
            {step === "language" && <div className="grid grid-cols-2 gap-2.5"><OnboardingChoice label="English" detail="EN" selected={locale === "en"} onClick={() => onLocaleChange("en")} /><OnboardingChoice label="日本語" detail="JA" selected={locale === "ja"} onClick={() => onLocaleChange("ja")} /></div>}
            {step === "city" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1.5 text-[10px] font-mono-tech tracking-[0.1em]" style={{ color: "var(--ink-faint)" }}>
                  MAIN CITY
                  <Dropdown variant="field" size="md" value={city} options={REGIONAL_CITIES.map((option) => ({ value: option.id, label: `${option.name} / ${option.country} / ${option.zone}` }))} onChange={(value) => selectPrimaryCity(value as CityPreference)} />
                </label>
                <label className="space-y-1.5 text-[10px] font-mono-tech tracking-[0.1em]" style={{ color: "var(--ink-faint)" }}>
                  SECONDARY CITY
                  <Dropdown<CityPreference> variant="field" size="md" value={comparisonCity} options={REGIONAL_CITIES.filter((option) => option.id !== city).map((option) => ({ value: option.id, label: `${option.name} / ${option.country} / ${option.zone}` }))} onChange={onComparisonCityChange} />
                </label>
              </div>
            )}
            {step === "currency" && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(["MAIN CURRENCY", "SECOND CURRENCY", "THIRD CURRENCY"] as const).map((label, slot) => (
                  <label key={label} className="space-y-1.5 text-[10px] font-mono-tech tracking-[0.1em]" style={{ color: "var(--ink-faint)" }}>
                    {label}
                    <Dropdown<CurrencyPreference> variant="field" size="md" value={orderedHomeCurrencies[slot]} options={REGIONAL_CURRENCIES.map((option) => ({ value: option.code, label: `${option.code} / ${option.name}`, disabled: slot > 0 && orderedHomeCurrencies.some((selected, index) => selected === option.code && index !== slot) }))} onChange={(value) => selectHomeCurrency(slot, value)} />
                  </label>
                ))}
              </div>
            )}
            {step === "date-time" && <div className="grid grid-cols-1 gap-2.5"><OnboardingChoice label="City default" detail="Use the selected city’s regional date format" selected={dateFormat === "system"} onClick={() => onDateFormatChange("system")} /><OnboardingChoice label="Month / day / year" detail="12/31/2026" selected={dateFormat === "mdy"} onClick={() => onDateFormatChange("mdy")} /><OnboardingChoice label="Day / month / year" detail="31/12/2026" selected={dateFormat === "dmy"} onClick={() => onDateFormatChange("dmy")} /><OnboardingChoice label="Year-month-day" detail="2026-12-31" selected={dateFormat === "ymd"} onClick={() => onDateFormatChange("ymd")} /></div>}
            {step === "plugins" && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {FEATURED_ONBOARDING_PLUGINS.map((plugin) => {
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
                <label
                  className="px-3.5 py-2.5 border rounded-[2px] flex items-center gap-2.5 text-[11.5px] cursor-pointer select-none"
                  style={{
                    borderColor: openPluginsAfter ? "var(--accent)" : "var(--rule)",
                    backgroundColor: "var(--bg-surface)",
                    color: "var(--ink-secondary)",
                  }}
                >
                  <Checkbox
                    checked={openPluginsAfter}
                    onChange={(e) => setOpenPluginsAfter(e.target.checked)}
                  />
                  <span>Open Settings → Plugins after setup to browse all 16 optional plugins</span>
                </label>
              </div>
            )}
            {step === "wallet" && (
              <div className="grid grid-cols-1 gap-2.5">
                <Input
                  autoFocus
                  value={walletName}
                  onChange={(e) => setWalletName(e.target.value)}
                  placeholder="Wallet name"
                  className="h-10 bg-surface"
                />
                <Input
                  value={walletType}
                  onChange={(e) => setWalletType(e.target.value)}
                  placeholder="Type (for example, cash or bank)"
                  className="h-10 bg-surface"
                />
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
            {(step === "vault" || step === "ai") && <div className="border rounded-[2px] p-4 text-[12px] leading-[1.7]" style={{ borderColor: "var(--rule)", color: "var(--ink-muted)", backgroundColor: "var(--bg-surface)" }}>{step === "vault" ? "Initialize an encrypted Vault after this guide. You’ll choose its unlock method in the Vault." : "Open AI settings after this guide to choose a provider and configure a model."}</div>}
            {error && <div className="mt-4 font-mono-tech text-[11px]" style={{ color: "var(--accent)" }}>{error}</div>}
            <div className="flex items-center justify-between gap-3 mt-8 pt-4 border-t" style={{ borderColor: "var(--rule)" }}>
              <button type="button" onClick={() => { setError(null); setStep(setupSteps[Math.max(0, setupStepIndex - 1)]); }} className="h-9 px-3 flex items-center gap-1.5 text-[11px] hover:bg-[var(--bg-hover)]" style={{ color: "var(--ink-muted)" }}><ArrowLeft className="w-3.5 h-3.5" />Back</button>
              <div className="flex items-center gap-2">
                {setupStepIndex >= 5 && <button type="button" disabled={busy} onClick={skipSetup} className="h-9 px-4 text-[11px] hover:bg-[var(--bg-hover)] disabled:opacity-50" style={{ color: "var(--ink-muted)" }}>Skip</button>}
                <button type="button" disabled={busy} onClick={continueSetup} className="h-9 px-5 border rounded-[2px] text-[11px] disabled:opacity-50" style={{ borderColor: "var(--ink-primary)", backgroundColor: "var(--ink-primary)", color: "var(--bg-canvas)" }}>{step === "ai" ? "Finish" : "Continue"}</button>
              </div>
            </div>
          </div>
        )}

        {/* Hairline Minimal Footer Specs */}
        <div
          className="pt-5 border-t flex flex-wrap items-center justify-between gap-4 font-mono-tech text-[10px]"
          style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
        >
          <span>01 // PICK ATERVES ROOT</span>
          <span>02 // SHARED LIBRARY</span>
          <span>03 // MANAGED WORKSPACES</span>
        </div>
      </section>
    </main>
  );
}
