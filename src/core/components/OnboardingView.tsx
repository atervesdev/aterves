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
import type { AtelierRootStatus } from "../types";
import {
  inspectAtelierRootCandidate,
  pickAtelierRootDialog,
  type RootCandidateInfo,
} from "../../modules/workspaces/api";
import { ZineKanjiStamp } from "./ZineArt";

interface OnboardingViewProps {
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  rootStatus: AtelierRootStatus;
  initialStep?: "root" | "workspace";
  hasWorkspaces: boolean;
  onConfigureRoot: (rootPath: string, migrateLegacy: boolean) => Promise<AtelierRootStatus>;
  onCreateWorkspace: (name: string) => Promise<void>;
  onEnterWorkspace: () => void;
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
}: OnboardingViewProps) {
  const [step, setStep] = useState<"root" | "workspace">(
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
    void inspectAtelierRootCandidate(trimmed)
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
    const selected = await pickAtelierRootDialog();
    if (!selected) return;

    const clean = selected.trim().replace(/[\\/]+$/, "");
    const lastSeg = clean.split(/[\\/]/).pop()?.toLowerCase() ?? "";

    // If the user picked an existing Atelier root (already has .atelier/atelier.db)
    // or a folder already named "Atelier", keep it as-is.
    // Otherwise (e.g. picking D:\ or D:\Data), auto-append \Atelier so they never
    // have to manually create the Atelier folder first.
    if (lastSeg === "atelier") {
      setRootPath(clean);
      return;
    }

    try {
      const info = await inspectAtelierRootCandidate(clean);
      if (info.hasExistingDb) {
        setRootPath(clean);
        return;
      }
    } catch {
      // Fallback to appending \Atelier
    }

    setRootPath(`${clean}\\Atelier`);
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
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const activeRootClean = (rootStatus.rootDir || rootPath || "D:\\Atelier").replace(
    /[\\/]+$/,
    ""
  );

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
            {step === "root" ? "STEP 01 // ATELIER ROOT" : "STEP 02 // FIRST WORKSPACE"}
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
              className="atelier-display atelier-masthead-title text-[34px] leading-[1.18] mb-3"
              style={{ color: "var(--ink-primary)" }}
            >
              {locale === "ja"
                ? "アトリエの保管フォルダを選択"
                : "Choose your Atelier home."}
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
              All Atelier data, your shared Library (Documents, Pictures, Audio, Videos),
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
                  placeholder="e.g. D:\Atelier"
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
              <div className="pl-3">├── .atelier\ &nbsp;(atelier.db, moodboards, ashtray)</div>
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
                  Existing Atelier root detected — your database, notes, moodboards &amp;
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
                <input
                  type="checkbox"
                  checked={migrateLegacy}
                  onChange={(e) => setMigrateLegacy(e.target.checked)}
                  className="accent-[var(--accent)]"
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
                className="atelier-btn atelier-btn-primary h-10 px-6 flex items-center gap-2 text-[11.5px] font-normal cursor-pointer disabled:opacity-45"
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
                    ? "Link Atelier Root"
                    : "Use This Folder"}
                </span>
              </button>

              {rootStatus.configured && hasWorkspaces && (
                <button
                  type="button"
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
          </form>
        ) : (
          <form onSubmit={(e) => void handleCreateWorkspace(e)}>
            <h1
              className="atelier-display atelier-masthead-title text-[34px] leading-[1.18] mb-3"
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
                  : "Enter a name — it is created inside your Atelier root."}
              </p>
            )}

            <p
              className="text-[13px] font-light leading-[1.7] max-w-[500px] mb-6"
              style={{ color: "var(--ink-secondary)" }}
            >
              No folder picker needed — workspaces are always created inside your Atelier
              Root so everything stays portable and organized.
            </p>

            <div className="mb-3">
              <input
                type="text"
                autoFocus
                value={wsName}
                onChange={(e) => {
                  setWsName(e.target.value);
                  setError(null);
                }}
                placeholder="e.g. studio, design, dump"
                className="w-full h-10 px-3.5 rounded-[2px] border text-[13px] font-light outline-none focus:border-[var(--accent)]"
                style={{
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--ink-primary)",
                }}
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
                className="atelier-btn atelier-btn-primary h-10 px-6 flex items-center gap-2 text-[11.5px] font-normal cursor-pointer disabled:opacity-45"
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
          </form>
        )}

        {/* Hairline Minimal Footer Specs */}
        <div
          className="pt-5 border-t flex flex-wrap items-center justify-between gap-4 font-mono-tech text-[10px]"
          style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
        >
          <span>01 // PICK ATELIER ROOT</span>
          <span>02 // SHARED LIBRARY</span>
          <span>03 // MANAGED WORKSPACES</span>
        </div>
      </section>
    </main>
  );
}
