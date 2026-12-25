import type { ReactNode } from "react";
import { ArrowUp, Check, Copy, PanelRight, Search, X } from "lucide-react";
import { ZineKanjiStamp } from "./ZineArt";

export interface LibrarySidebarActions {
  bucketLabel: string;
  currentDir: string;
  copiedPath: boolean;
  refreshing: boolean;
  busy: boolean;
  fileClipboardCount: number;
  fileClipboardMode?: "copy" | "cut";
  osIntakePendingCount: number;
  hasOsIntake: boolean;
  isCustomLibrary: boolean;
  onSweepOsIntake?: () => void;
  onOpenIntakeSettings?: () => void;
  onPaste?: () => void;
  onNewFile: () => void;
  onNewFolder: () => void;
  onCopyPath: () => void;
  onOpenTerminal: () => void;
  onRevealInExplorer: () => void;
  onRefresh: () => void;
  onRemoveCustomLibrary?: () => void;
}

interface ExplorerShellHeaderProps {
  canNavigateUp: boolean;
  onNavigateUp: () => void;
  onCopyPath: () => void;
  copiedPath: boolean;
  copyPathTitle: string;
  copyPathLabel: string;
  copiedLabel: string;
  selectedCount?: number;
  selectedCountLabel?: string;
  query: string;
  onQueryChange: (value: string) => void;
  searchPlaceholder: string;
  rightExtra?: ReactNode;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  inspectorTitle: string;
}

export function ExplorerShellHeader({
  canNavigateUp,
  onNavigateUp,
  onCopyPath,
  copiedPath,
  copyPathTitle,
  copyPathLabel,
  copiedLabel,
  selectedCount = 0,
  selectedCountLabel = "selected",
  query,
  onQueryChange,
  searchPlaceholder,
  rightExtra,
  inspectorOpen,
  onToggleInspector,
  inspectorTitle,
}: ExplorerShellHeaderProps) {
  return (
    <div
      className="h-[46px] shrink-0 border-b px-4 grid grid-cols-[1fr_minmax(240px,460px)_1fr] items-center gap-3"
      style={{ borderColor: "var(--rule)" }}
    >
      <div className="flex items-center gap-1 min-w-0">
        {canNavigateUp && (
          <button
            type="button"
            onClick={onNavigateUp}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer shrink-0"
            style={{ color: "var(--ink-secondary)" }}
            title="Parent folder"
          >
            <ArrowUp className="w-3.5 h-3.5 stroke-[1.35]" />
          </button>
        )}
        <button
          type="button"
          onClick={onCopyPath}
          className="h-[28px] px-2.5 flex items-center gap-1.5 text-[11.5px] font-light rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer shrink-0"
          style={{
            color: copiedPath ? "var(--accent)" : "var(--ink-muted)",
          }}
          title={copyPathTitle}
        >
          {copiedPath ? (
            <Check className="w-3.5 h-3.5 stroke-[1.4]" />
          ) : (
            <Copy className="w-3.5 h-3.5 stroke-[1.3]" />
          )}
          <span>{copiedPath ? copiedLabel : copyPathLabel}</span>
        </button>
        {selectedCount > 1 && (
          <span
            className="ml-1.5 px-2 py-0.5 rounded-[2px] font-mono-tech text-[10px] tracking-[0.06em] shrink-0"
            style={{
              backgroundColor: "var(--accent-soft)",
              color: "var(--accent)",
            }}
          >
            {selectedCount} {selectedCountLabel}
          </span>
        )}
      </div>

      {/* Center Search */}
      <div
        className="aterves-input flex items-center gap-2.5 px-3 h-[30px] w-full border border-transparent"
        style={{ backgroundColor: "var(--bg-surface)" }}
      >
        <Search
          className="w-3.5 h-3.5 stroke-[1.3] shrink-0"
          style={{ color: "var(--ink-muted)" }}
        />
        <input
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={searchPlaceholder}
          className="w-full bg-transparent outline-none text-[12px] font-light placeholder:text-[var(--ink-faint)]"
          style={{ color: "var(--ink-primary)" }}
        />
        {query && (
          <button
            type="button"
            onClick={() => onQueryChange("")}
            className="w-4 h-4 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
            style={{ color: "var(--ink-faint)" }}
            aria-label="Clear search"
          >
            <X className="w-3 h-3 stroke-[1.4]" />
          </button>
        )}
      </div>

      {/* Right: Optional status/badges + Inspector Toggle */}
      <div className="flex items-center justify-end gap-1.5">
        {rightExtra}
        <button
          type="button"
          onClick={onToggleInspector}
          className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          style={{
            backgroundColor: inspectorOpen
              ? "var(--bg-active)"
              : "transparent",
            color: inspectorOpen
              ? "var(--ink-primary)"
              : "var(--ink-muted)",
          }}
          title={inspectorTitle}
          aria-label={inspectorTitle}
        >
          <PanelRight className="w-3.5 h-3.5 stroke-[1.35]" />
        </button>
      </div>
    </div>
  );
}

interface ExplorerMastheadProps {
  title: string;
  titleIcon?: ReactNode;
  bilingual: boolean;
  kanji: string;
  kanjiLabel: string;
  subtitle: ReactNode;
  itemCount: number;
  itemsCountLabel: string;
}

export function ExplorerMasthead({
  title,
  titleIcon,
  bilingual,
  kanji,
  kanjiLabel,
  subtitle,
  itemCount,
  itemsCountLabel,
}: ExplorerMastheadProps) {
  return (
    <div
      className="shrink-0 px-5 py-3 border-b flex items-end justify-between gap-4 select-none"
      style={{ borderColor: "var(--rule)" }}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {titleIcon}
          <h1
            className="aterves-display aterves-masthead-title text-[20px] leading-none truncate"
            style={{ color: "var(--ink-primary)" }}
          >
            {title}
          </h1>
          {bilingual && (
            <ZineKanjiStamp kanji={kanji} label={kanjiLabel} showSlash />
          )}
        </div>
        <div className="flex items-center gap-2 mt-1.5 min-w-0">
          <span
            className="jp-zine-slash inline-block w-7 h-[1.5px] shrink-0"
            style={{ backgroundColor: "var(--accent)", opacity: 0.78 }}
            aria-hidden="true"
          />
          <div
            className="font-mono-tech text-[9.5px] tracking-[0.14em] truncate flex items-center gap-1.5 min-w-0"
            style={{ color: "var(--ink-faint)" }}
          >
            {subtitle}
          </div>
        </div>
      </div>

      <div className="flex items-baseline gap-3 shrink-0 font-mono-tech text-[10px] tracking-[0.14em]">
        <span style={{ color: "var(--ink-muted)" }}>
          <span style={{ color: "var(--accent)" }}>
            {String(itemCount).padStart(2, "0")}
          </span>{" "}
          {itemsCountLabel}
        </span>
      </div>
    </div>
  );
}
