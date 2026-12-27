import {
  Check,
  ClipboardPaste,
  Copy,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  Inbox,
  RefreshCw,
  SlidersHorizontal,
  Terminal,
  Trash2,
} from "lucide-react";
import type { Dictionary } from "../../i18n";
import type { LibrarySidebarActions } from "../ExplorerShellHeader";

interface LibraryActionsPanelProps {
  t: Dictionary;
  libraryActions: LibrarySidebarActions;
}

export function LibraryActionsPanel({
  t,
  libraryActions,
}: LibraryActionsPanelProps) {
  return (
    <div className="flex-1 flex flex-col p-5 gap-3 select-none">
      <div
        className="font-mono-tech text-[10px] tracking-[0.14em] uppercase"
        style={{ color: "var(--ink-faint)" }}
      >
        {libraryActions.bucketLabel}
      </div>

      {libraryActions.hasOsIntake && libraryActions.onSweepOsIntake && (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={libraryActions.onSweepOsIntake}
            className="flex-1 h-8 px-3 rounded-[2px] border flex items-center gap-2 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              borderColor:
                libraryActions.osIntakePendingCount > 0
                  ? "var(--accent)"
                  : "var(--rule-strong)",
              color:
                libraryActions.osIntakePendingCount > 0
                  ? "var(--accent)"
                  : "var(--ink-primary)",
              backgroundColor:
                libraryActions.osIntakePendingCount > 0
                  ? "var(--accent-soft)"
                  : "var(--bg-elevated)",
            }}
          >
            <Inbox className="w-3.5 h-3.5 stroke-[1.35] shrink-0" />
            <span className="truncate">
              OS Intake
              {libraryActions.osIntakePendingCount > 0
                ? ` (${libraryActions.osIntakePendingCount})`
                : ""}
            </span>
          </button>
          {libraryActions.onOpenIntakeSettings && (
            <button
              type="button"
              onClick={libraryActions.onOpenIntakeSettings}
              className="w-8 h-8 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
              style={{
                borderColor: "var(--rule-strong)",
                color: "var(--ink-secondary)",
              }}
              title="Configure System Drive → Library Intake rules"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 stroke-[1.3]" />
            </button>
          )}
        </div>
      )}

      {libraryActions.fileClipboardCount > 0 && libraryActions.onPaste && (
        <button
          type="button"
          disabled={libraryActions.busy}
          onClick={libraryActions.onPaste}
          className="w-full h-8 px-3 rounded-[2px] border flex items-center gap-2 text-[11px] font-mono-tech hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
          style={{
            borderColor: "var(--accent)",
            color: "var(--accent)",
            backgroundColor: "var(--accent-soft)",
          }}
        >
          <ClipboardPaste className="w-3.5 h-3.5 stroke-[1.4] shrink-0" />
          <span>PASTE ({libraryActions.fileClipboardCount})</span>
        </button>
      )}

      <div className="space-y-1.5">
        <button
          type="button"
          onClick={libraryActions.onNewFile}
          className="w-full h-8 px-3 rounded-[2px] border flex items-center gap-2 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-elevated)",
            color: "var(--ink-primary)",
          }}
        >
          <FilePlus2 className="w-3.5 h-3.5 stroke-[1.35] shrink-0" />
          <span>New File</span>
        </button>
        <button
          type="button"
          onClick={libraryActions.onNewFolder}
          className="w-full h-8 px-3 rounded-[2px] border flex items-center gap-2 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-elevated)",
            color: "var(--ink-primary)",
          }}
        >
          <FolderPlus className="w-3.5 h-3.5 stroke-[1.35] shrink-0" />
          <span>New Folder</span>
        </button>
        <button
          type="button"
          onClick={libraryActions.onRefresh}
          disabled={libraryActions.refreshing}
          className="w-full h-8 px-3 rounded-[2px] border flex items-center gap-2 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-elevated)",
            color: "var(--ink-primary)",
          }}
        >
          <RefreshCw
            className={`w-3.5 h-3.5 stroke-[1.35] shrink-0 ${
              libraryActions.refreshing ? "animate-spin" : ""
            }`}
          />
          <span>Refresh</span>
        </button>
      </div>

      {libraryActions.currentDir && (
        <div
          className="pt-2 border-t space-y-1.5"
          style={{ borderColor: "var(--rule)" }}
        >
          <button
            type="button"
            onClick={libraryActions.onCopyPath}
            className="w-full h-8 px-3 rounded-[2px] border flex items-center gap-2 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              borderColor: "var(--rule)",
              color: libraryActions.copiedPath
                ? "var(--accent)"
                : "var(--ink-secondary)",
            }}
          >
            {libraryActions.copiedPath ? (
              <Check className="w-3.5 h-3.5 stroke-[1.4] shrink-0" />
            ) : (
              <Copy className="w-3.5 h-3.5 stroke-[1.35] shrink-0" />
            )}
            <span>{libraryActions.copiedPath ? t.copied : t.copyPath}</span>
          </button>
          <button
            type="button"
            onClick={libraryActions.onOpenTerminal}
            className="w-full h-8 px-3 rounded-[2px] border flex items-center gap-2 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              borderColor: "var(--rule)",
              color: "var(--ink-secondary)",
            }}
          >
            <Terminal className="w-3.5 h-3.5 stroke-[1.35] shrink-0" />
            <span>Open in Terminal</span>
          </button>
          <button
            type="button"
            onClick={libraryActions.onRevealInExplorer}
            className="w-full h-8 px-3 rounded-[2px] border flex items-center gap-2 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              borderColor: "var(--rule)",
              color: "var(--ink-secondary)",
            }}
          >
            <FolderOpen className="w-3.5 h-3.5 stroke-[1.35] shrink-0" />
            <span>Open in Explorer</span>
          </button>
        </div>
      )}

      {libraryActions.isCustomLibrary &&
        libraryActions.onRemoveCustomLibrary && (
          <div className="pt-2 border-t" style={{ borderColor: "var(--rule)" }}>
            <button
              type="button"
              onClick={libraryActions.onRemoveCustomLibrary}
              className="w-full h-8 px-3 rounded-[2px] border flex items-center gap-2 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: "var(--rule-strong)",
                color: "var(--ink-muted)",
              }}
            >
              <Trash2 className="w-3.5 h-3.5 stroke-[1.35] shrink-0" />
              <span>Remove Library</span>
            </button>
          </div>
        )}
    </div>
  );
}
