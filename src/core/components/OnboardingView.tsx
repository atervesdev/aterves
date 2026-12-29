import { useEffect, useState, type FormEvent } from "react";
import {
  normalizeCurrencyWatchlist,
  type CityPreference,
  type CurrencyPreference,
} from "../regional";
import {
  inspectAtervesRootCandidate,
  pickAtervesRootDialog,
  type RootCandidateInfo,
} from "../../modules/workspaces/api";
import { ZineKanjiStamp } from "./ZineArt";
import {
  normalizeSelectedRootPath,
  OnboardingBackdrop,
  SETUP_COPY,
  SETUP_STEPS,
  type AfterFinishAction,
  type OnboardingStep,
  type OnboardingViewProps,
} from "./onboarding/OnboardingPrimitives";
import { ReadyChoiceStep } from "./onboarding/PluginsLibraryFinishSteps";
import { RootStep } from "./onboarding/RootStep";
import { SetupWizard } from "./onboarding/SetupWizard";
import { WorkspaceStep } from "./onboarding/WorkspaceStep";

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
  typography,
  onTypographyChange,
  backgroundTexture,
  onBackgroundTextureChange,
}: OnboardingViewProps) {
  const orderedHomeCurrencies = normalizeCurrencyWatchlist([
    currency,
    ...homeCurrencies.filter((code) => code !== currency),
  ]);

  const selectHomeCurrency = (
    slot: number,
    nextCurrency: CurrencyPreference
  ) => {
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
    !rootStatus.configured
      ? "root"
      : initialStep ?? (hasWorkspaces ? "choice" : "workspace")
  );
  const [rootPath, setRootPath] = useState<string>(
    rootStatus.rootDir || rootStatus.configuredHint || ""
  );
  const [candidateInfo, setCandidateInfo] = useState<RootCandidateInfo | null>(
    null
  );
  const [wsName, setWsName] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [libraryFolder, setLibraryFolder] = useState("");
  const [selectedPlugins, setSelectedPlugins] = useState<string[]>([]);
  const [afterFinish, setAfterFinish] = useState<AfterFinishAction>("none");

  const toggleOnboardingPlugin = (id: string) => {
    setSelectedPlugins((prev) => {
      const next = prev.includes(id)
        ? prev.filter((item) => item !== id)
        : [...prev, id];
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

    let hasExistingDb = false;
    try {
      const info = await inspectAtervesRootCandidate(clean);
      hasExistingDb = info.hasExistingDb;
    } catch {
      // Fallback to appending \Aterves
    }

    setRootPath(normalizeSelectedRootPath(clean, hasExistingDb));
  };

  const handleSaveRoot = async (e?: FormEvent) => {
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

  const handleCreateWorkspace = async (e: FormEvent) => {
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

  const activeRootClean = (
    rootStatus.rootDir ||
    rootPath ||
    "D:\\Aterves"
  ).replace(/[\\/]+$/, "");

  const hasVault = selectedPlugins.includes("vault");
  const setupStepIndex = SETUP_STEPS.indexOf(step);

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
    if (step === "finish") {
      finishSetup();
      return;
    }
    const nextIndex = SETUP_STEPS.indexOf(step) + 1;
    if (nextIndex < SETUP_STEPS.length) setStep(SETUP_STEPS[nextIndex]);
  };

  return (
    <main
      className="flex-1 flex items-center justify-center p-10 overflow-auto relative"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      <OnboardingBackdrop />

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
              : `STEP ${String(setupStepIndex + 3).padStart(2, "0")} // ${
                  SETUP_COPY[step]?.eyebrow ?? "WORKSPACE SETTINGS"
                }`}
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
          <RootStep
            t={t}
            locale={locale}
            bilingual={bilingual}
            rootStatus={rootStatus}
            hasWorkspaces={hasWorkspaces}
            rootPath={rootPath}
            activeRootClean={activeRootClean}
            candidateInfo={candidateInfo}
            busy={busy}
            error={error}
            onRootPathChange={(value) => {
              setRootPath(value);
              setError(null);
            }}
            onBrowseRoot={() => void handleBrowseRoot()}
            onSubmit={(e) => void handleSaveRoot(e)}
            onEnterWorkspace={onEnterWorkspace}
          />
        ) : step === "workspace" ? (
          <WorkspaceStep
            t={t}
            locale={locale}
            bilingual={bilingual}
            hasWorkspaces={hasWorkspaces}
            wsName={wsName}
            activeRootClean={activeRootClean}
            busy={busy}
            error={error}
            onWsNameChange={(value) => {
              setWsName(value);
              setError(null);
            }}
            onSubmit={(e) => void handleCreateWorkspace(e)}
            onChangeRoot={() => {
              setError(null);
              setStep("root");
            }}
            onEnterWorkspace={onEnterWorkspace}
          />
        ) : step === "choice" ? (
          <ReadyChoiceStep
            locale={locale}
            bilingual={bilingual}
            onConfigureNow={() => {
              setError(null);
              setStep("theme");
            }}
            onConfigureLater={onEnterWorkspace}
          />
        ) : (
          <SetupWizard
            step={step}
            setupStepIndex={setupStepIndex}
            locale={locale}
            bilingual={bilingual}
            theme={theme}
            backgroundTexture={backgroundTexture}
            typography={typography}
            city={city}
            comparisonCity={comparisonCity}
            orderedHomeCurrencies={orderedHomeCurrencies}
            dateFormat={dateFormat}
            selectedPlugins={selectedPlugins}
            libraryFolder={libraryFolder}
            hasVault={hasVault}
            afterFinish={afterFinish}
            busy={busy}
            error={error}
            onThemeChange={onThemeChange}
            onBackgroundTextureChange={onBackgroundTextureChange}
            onTypographyChange={onTypographyChange}
            onLocaleChange={onLocaleChange}
            onBilingualChange={onBilingualChange}
            onSelectPrimaryCity={selectPrimaryCity}
            onComparisonCityChange={onComparisonCityChange}
            onSelectHomeCurrency={selectHomeCurrency}
            onDateFormatChange={onDateFormatChange}
            onTogglePlugin={toggleOnboardingPlugin}
            onLibraryFolderChange={setLibraryFolder}
            onAfterFinishChange={setAfterFinish}
            onBack={() => {
              setError(null);
              setStep(
                setupStepIndex > 0 ? SETUP_STEPS[setupStepIndex - 1] : "choice"
              );
            }}
            onContinue={continueSetup}
          />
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
