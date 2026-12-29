import {
  Check,
  Copy,
  ExternalLink,
  Flame,
  FolderInput,
  FolderOpen,
} from "lucide-react";
import type { DownloadItem } from "../../core/types";
import { FileItemIcon } from "../../core/file-browser";
import { openWithDefault, revealInExplorer } from "../explorer/api";

export interface DownloadsRowProps {
  item: DownloadItem;
  isBusy: boolean;
  isSelected: boolean;
  targetLabel: string;
  onClick: (e: React.MouseEvent) => void;
  onToggleSelect: () => void;
  onMove: () => void;
  onCopy: () => void;
  onFlickToAshtray: () => void;
}

export function DownloadsRow({
  item,
  isBusy,
  isSelected,
  targetLabel,
  onClick,
  onToggleSelect,
  onMove,
  onCopy,
  onFlickToAshtray,
}: DownloadsRowProps) {
  return (
    <div
      data-select-item-id={item.path}
      onClick={onClick}
      onDoubleClick={() => void openWithDefault(item.path)}
      className="group px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
      style={{
        borderColor: "var(--rule)",
        backgroundColor: isSelected ? "var(--bg-active)" : undefined,
        opacity: isBusy ? 0.55 : 1,
      }}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect();
          }}
          className={`w-4 h-4 rounded-[2px] border flex items-center justify-center shrink-0 transition-opacity cursor-pointer ${
            isSelected ? "opacity-100" : "opacity-35 group-hover:opacity-90"
          }`}
          style={{
            borderColor: isSelected ? "var(--accent)" : "var(--rule-strong)",
            backgroundColor: isSelected ? "var(--accent)" : "transparent",
            color: "var(--accent-ink)",
          }}
          aria-label={`Select ${item.name}`}
        >
          {isSelected && <Check className="w-2.5 h-2.5 stroke-[2]" />}
        </button>

        <FileItemIcon category={item.category} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="text-[12.5px] font-normal truncate"
              style={{ color: "var(--ink-primary)" }}
              title={item.name}
            >
              {item.name}
            </span>
            <span
              className="font-mono-tech text-[9px] px-1.5 py-[1px] rounded-[2px] shrink-0"
              style={{
                backgroundColor: "var(--bg-elevated)",
                color: "var(--ink-faint)",
              }}
            >
              {item.ext}
            </span>
          </div>
          <div
            className="font-mono-tech text-[10px] mt-0.5 flex items-center gap-2"
            style={{ color: "var(--ink-faint)" }}
          >
            <span>{item.sizeLabel}</span>
            <span>·</span>
            <span>{item.modified}</span>
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div
        className="flex items-center gap-1 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          disabled={isBusy}
          onClick={onMove}
          className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
          style={{
            borderColor: "var(--rule-strong)",
            color: "var(--ink-primary)",
          }}
          title={`Move into ${targetLabel}`}
        >
          <FolderInput className="w-3 h-3 stroke-[1.35]" />
          <span>Move</span>
        </button>

        <button
          type="button"
          disabled={isBusy}
          onClick={onCopy}
          className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
          style={{ color: "var(--ink-muted)" }}
          title={`Copy into ${targetLabel}`}
        >
          <Copy className="w-3.5 h-3.5 stroke-[1.3]" />
        </button>

        <button
          type="button"
          disabled={isBusy}
          onClick={() => void openWithDefault(item.path)}
          className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
          style={{ color: "var(--ink-muted)" }}
          title="Open with default app"
        >
          <ExternalLink className="w-3.5 h-3.5 stroke-[1.3]" />
        </button>

        <button
          type="button"
          disabled={isBusy}
          onClick={() => void revealInExplorer(item.path)}
          className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
          style={{ color: "var(--ink-muted)" }}
          title="Reveal in Windows Explorer"
        >
          <FolderOpen className="w-3.5 h-3.5 stroke-[1.3]" />
        </button>

        <button
          type="button"
          disabled={isBusy}
          onClick={onFlickToAshtray}
          className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
          style={{ color: "var(--ink-muted)" }}
          title="Flick to Ashtray"
        >
          <Flame className="w-3.5 h-3.5 stroke-[1.3]" />
        </button>
      </div>
    </div>
  );
}
