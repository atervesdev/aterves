import type { FormEvent } from "react";
import { ArrowLeft, ArrowUpRight, FolderPlus } from "lucide-react";
import type { Dictionary, Locale } from "../../i18n";
import { Input } from "../../ui";

interface WorkspaceStepProps {
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  hasWorkspaces: boolean;
  wsName: string;
  activeRootClean: string;
  busy: boolean;
  error: string | null;
  onWsNameChange: (value: string) => void;
  onSubmit: (e: FormEvent) => void;
  onChangeRoot: () => void;
  onEnterWorkspace: () => void;
}

export function WorkspaceStep({
  t,
  locale,
  bilingual,
  hasWorkspaces,
  wsName,
  activeRootClean,
  busy,
  error,
  onWsNameChange,
  onSubmit,
  onChangeRoot,
  onEnterWorkspace,
}: WorkspaceStepProps) {
  return (
    <form onSubmit={onSubmit}>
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
          onChange={(e) => onWsNameChange(e.target.value)}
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
          onClick={onChangeRoot}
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
  );
}
