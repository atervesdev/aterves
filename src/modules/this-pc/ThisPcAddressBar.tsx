import type { RefObject } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  Monitor,
  PanelRight,
  Pin,
  PinOff,
  RefreshCw,
  Search,
  Terminal,
  X,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type { FileClipboardState } from "../../core/types";
import { openInTerminal, revealInExplorer } from "../explorer/api";
import type { PcDirectorySnapshot } from "./api";

interface ThisPcAddressBarProps {
  t: Dictionary;
  bilingual: boolean;
  currentPath: string | null;
  snapshot: PcDirectorySnapshot | null;
  historyIdx: number;
  historyLength: number;
  editingAddress: boolean;
  addressDraft: string;
  addressInputRef: RefObject<HTMLInputElement | null>;
  query: string;
  showHidden: boolean;
  isCurrentPinned: boolean;
  copiedPath: boolean;
  loading: boolean;
  busy: boolean;
  inspectorOpen: boolean;
  fileClipboard: FileClipboardState | null;
  onGoBack: () => void;
  onGoForward: () => void;
  onGoUp: () => void;
  onNavigateTo: (path: string | null) => void;
  onStartEditAddress: () => void;
  onCancelEditAddress: () => void;
  onAddressDraftChange: (val: string) => void;
  onToggleInspector: () => void;
  onQueryChange: (val: string) => void;
  onToggleShowHidden: () => void;
  onTogglePinCurrent: () => void;
  onCopyCurrentPath: () => void;
  onNewFile: () => void;
  onToggleCreatingFolder: () => void;
  onPaste: () => void;
  onRefresh: () => void;
}

export function ThisPcAddressBar({
  t,
  bilingual,
  currentPath,
  snapshot,
  historyIdx,
  historyLength,
  editingAddress,
  addressDraft,
  addressInputRef,
  query,
  showHidden,
  isCurrentPinned,
  copiedPath,
  loading,
  busy,
  inspectorOpen,
  fileClipboard,
  onGoBack,
  onGoForward,
  onGoUp,
  onNavigateTo,
  onStartEditAddress,
  onCancelEditAddress,
  onAddressDraftChange,
  onToggleInspector,
  onQueryChange,
  onToggleShowHidden,
  onTogglePinCurrent,
  onCopyCurrentPath,
  onNewFile,
  onToggleCreatingFolder,
  onPaste,
  onRefresh,
}: ThisPcAddressBarProps) {
  return (
    <div
      className="shrink-0 px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2.5"
      style={{
        borderColor: "var(--rule)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      {/* Left: Nav buttons + Breadcrumbs / Editable Address Bar */}
      <div className="flex items-center gap-1.5 min-w-0 flex-1">
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onGoBack}
            disabled={historyIdx <= 0}
            className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer"
            style={{ color: "var(--ink-secondary)" }}
            title="Back (Alt+Left)"
          >
            <ArrowLeft className="w-3.5 h-3.5 stroke-[1.35]" />
          </button>
          <button
            type="button"
            onClick={onGoForward}
            disabled={historyIdx >= historyLength - 1}
            className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer"
            style={{ color: "var(--ink-secondary)" }}
            title="Forward (Alt+Right)"
          >
            <ArrowRight className="w-3.5 h-3.5 stroke-[1.35]" />
          </button>
          <button
            type="button"
            onClick={onGoUp}
            disabled={!currentPath}
            className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer"
            style={{ color: "var(--ink-secondary)" }}
            title="Up (Backspace)"
          >
            <ArrowUp className="w-3.5 h-3.5 stroke-[1.35]" />
          </button>
        </div>

        <div
          className="flex-1 min-w-[200px] h-7 px-2 border rounded-[2px] flex items-center gap-1 overflow-hidden"
          style={{
            borderColor: editingAddress ? "var(--accent)" : "var(--rule)",
            backgroundColor: "var(--bg-canvas)",
          }}
        >
          {editingAddress ? (
            <form
              className="flex-1 flex items-center gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                const val = addressDraft.trim();
                onCancelEditAddress();
                onNavigateTo(val || null);
              }}
            >
              <input
                ref={addressInputRef}
                type="text"
                value={addressDraft}
                onChange={(e) => onAddressDraftChange(e.target.value)}
                onBlur={onCancelEditAddress}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    onCancelEditAddress();
                  }
                }}
                placeholder="Type a Windows path (e.g. D:\Projects) or leave blank for This PC..."
                className="flex-1 bg-transparent outline-none font-mono-tech text-[11px]"
                style={{ color: "var(--ink-primary)" }}
                autoFocus
              />
            </form>
          ) : (
            <div
              className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto no-scrollbar cursor-text"
              onClick={(e) => {
                if (e.target === e.currentTarget) onStartEditAddress();
              }}
              title="Click empty space or press Ctrl+L to type a path"
            >
              <button
                type="button"
                onClick={() => onNavigateTo(null)}
                className="px-1.5 h-5 rounded-[2px] flex items-center gap-1.5 shrink-0 hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  color: !currentPath ? "var(--accent)" : "var(--ink-secondary)",
                }}
              >
                <Monitor className="w-3 h-3 stroke-[1.4]" />
                <span className="text-[11px] font-normal">This PC</span>
                {bilingual && !currentPath && (
                  <span
                    className="font-jp-display text-[9.5px] font-extralight"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    PC・ドライブ
                  </span>
                )}
              </button>

              {snapshot?.breadcrumbs.map((crumb, idx) => {
                const isLast = idx === snapshot.breadcrumbs.length - 1;
                return (
                  <div key={crumb.path} className="flex items-center gap-0.5 shrink-0">
                    <ChevronRight
                      className="w-3 h-3 stroke-[1.3]"
                      style={{ color: "var(--ink-faint)" }}
                    />
                    <button
                      type="button"
                      onClick={() => onNavigateTo(crumb.path)}
                      className="px-1.5 h-5 rounded-[2px] text-[11px] hover:bg-[var(--bg-hover)] cursor-pointer truncate max-w-[180px]"
                      style={{
                        color: isLast ? "var(--ink-primary)" : "var(--ink-muted)",
                        fontWeight: isLast ? 500 : 300,
                      }}
                    >
                      {crumb.label}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right: Filter + View + Folder Actions */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onToggleInspector}
          className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          style={{
            backgroundColor: inspectorOpen ? "var(--bg-active)" : "transparent",
            color: inspectorOpen ? "var(--ink-primary)" : "var(--ink-muted)",
          }}
          title={t.inspectorTitle}
          aria-label={t.inspectorTitle}
        >
          <PanelRight className="w-3.5 h-3.5 stroke-[1.35]" />
        </button>

        {currentPath && (
          <>
            <div
              className="h-7 px-2 border rounded-[2px] flex items-center gap-1.5 w-[160px]"
              style={{
                borderColor: "var(--rule)",
                backgroundColor: "var(--bg-canvas)",
              }}
            >
              <Search className="w-3 h-3 stroke-[1.35] shrink-0" style={{ color: "var(--ink-faint)" }} />
              <input
                type="text"
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
                placeholder="Filter..."
                className="flex-1 min-w-0 bg-transparent outline-none text-[11px]"
                style={{ color: "var(--ink-primary)" }}
              />
              {query && (
                <button
                  type="button"
                  onClick={() => onQueryChange("")}
                  className="cursor-pointer"
                  style={{ color: "var(--ink-faint)" }}
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onToggleShowHidden}
              className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[10.5px] font-mono-tech hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: showHidden ? "var(--accent)" : "var(--rule)",
                color: showHidden ? "var(--accent)" : "var(--ink-muted)",
                backgroundColor: showHidden ? "var(--accent-soft)" : "transparent",
              }}
              title={
                showHidden
                  ? "Hide hidden/system files"
                  : `Show hidden/system files (${snapshot?.hiddenCount ?? 0})`
              }
            >
              {showHidden ? (
                <Eye className="w-3 h-3 stroke-[1.35]" />
              ) : (
                <EyeOff className="w-3 h-3 stroke-[1.35]" />
              )}
              <span>{snapshot?.hiddenCount ?? 0}</span>
            </button>

            <button
              type="button"
              onClick={onTogglePinCurrent}
              className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: isCurrentPinned ? "var(--accent)" : "var(--rule)",
                color: isCurrentPinned ? "var(--accent)" : "var(--ink-secondary)",
                backgroundColor: isCurrentPinned ? "var(--accent-soft)" : "transparent",
              }}
              title={isCurrentPinned ? "Unpin folder" : "Pin folder to This PC"}
            >
              {isCurrentPinned ? (
                <PinOff className="w-3.5 h-3.5 stroke-[1.35]" />
              ) : (
                <Pin className="w-3.5 h-3.5 stroke-[1.35]" />
              )}
            </button>

            <button
              type="button"
              onClick={onCopyCurrentPath}
              className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: "var(--rule)",
                color: copiedPath ? "var(--accent)" : "var(--ink-secondary)",
              }}
              title={`Copy path (Ctrl+Shift+C): ${currentPath}`}
            >
              {copiedPath ? (
                <Check className="w-3.5 h-3.5 stroke-[1.4]" />
              ) : (
                <Copy className="w-3.5 h-3.5 stroke-[1.35]" />
              )}
            </button>

            <button
              type="button"
              onClick={onNewFile}
              className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
              title="New file (Ctrl+N)"
            >
              <FilePlus2 className="w-3.5 h-3.5 stroke-[1.35]" />
            </button>

            <button
              type="button"
              onClick={onToggleCreatingFolder}
              className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
              title="New folder (Ctrl+Shift+N)"
            >
              <FolderPlus className="w-3.5 h-3.5 stroke-[1.35]" />
            </button>

            {fileClipboard && fileClipboard.items.length > 0 && (
              <button
                type="button"
                onClick={onPaste}
                disabled={busy}
                className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[10.5px] font-mono-tech hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: "var(--accent)",
                  color: "var(--accent)",
                  backgroundColor: "var(--accent-soft)",
                }}
                title={`Paste ${fileClipboard.items.length} ${fileClipboard.mode === "cut" ? "cut" : "copied"} item(s) (Ctrl+V)`}
              >
                <ClipboardPaste className="w-3 h-3 stroke-[1.4]" />
                <span>PASTE ({fileClipboard.items.length})</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void openInTerminal(currentPath)}
              className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
              title="Open in Terminal"
            >
              <Terminal className="w-3.5 h-3.5 stroke-[1.35]" />
            </button>

            <button
              type="button"
              onClick={() => void revealInExplorer(currentPath)}
              className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
              title="Open in Windows Explorer"
            >
              <FolderOpen className="w-3.5 h-3.5 stroke-[1.35]" />
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onRefresh}
          className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
          title="Refresh"
        >
          <RefreshCw className={`w-3.5 h-3.5 stroke-[1.35] ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>
    </div>
  );
}
