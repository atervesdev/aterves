import type { FormEvent } from "react";
import { ArrowUpRight, Check, Database, FolderOpen, HardDrive } from "lucide-react";
import type { Dictionary, Locale } from "../../i18n";
import type { AtervesRootStatus } from "../../types";
import type { RootCandidateInfo } from "../../../modules/workspaces/api";

interface RootStepProps {
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  rootStatus: AtervesRootStatus;
  hasWorkspaces: boolean;
  rootPath: string;
  activeRootClean: string;
  candidateInfo: RootCandidateInfo | null;
  busy: boolean;
  error: string | null;
  onRootPathChange: (value: string) => void;
  onBrowseRoot: () => void;
  onSubmit: (e?: FormEvent) => void;
  onEnterWorkspace: () => void;
}

export function RootStep({
  t,
  locale,
  bilingual,
  rootStatus,
  hasWorkspaces,
  rootPath,
  activeRootClean,
  candidateInfo,
  busy,
  error,
  onRootPathChange,
  onBrowseRoot,
  onSubmit,
  onEnterWorkspace,
}: RootStepProps) {
  return (
    <form onSubmit={onSubmit}>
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
            onChange={(e) => onRootPathChange(e.target.value)}
            placeholder="e.g. D:\Aterves"
            className="flex-1 min-w-0 bg-transparent outline-none font-mono-tech text-[12px]"
            style={{ color: "var(--ink-primary)" }}
          />
        </div>
        <button
          type="button"
          onClick={onBrowseRoot}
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
        <div className="pl-3">
          ├── .aterves\ &nbsp;(aterves.db, moodboards, ashtray)
        </div>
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
  );
}
