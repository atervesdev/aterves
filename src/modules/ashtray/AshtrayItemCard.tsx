import {
  Check,
  ExternalLink,
  Flame,
  FolderOutput,
  LayoutDashboard,
  RotateCcw,
} from "lucide-react";
import type { Dictionary, Locale } from "../../core/i18n";
import type { AshtrayItem, WorkspaceItem } from "../../core/types";
import {
  ImageThumbnailTile,
  VideoThumbnailTile,
} from "../../core/components/ExplorerCommandStrip";
import { FileItemIcon } from "../../core/file-browser";
import {
  ashtrayItemToWorkspaceItem,
  formatDeletedAt,
  toThumbItem,
} from "./ashtrayHelpers";

interface ActionProps {
  t: Dictionary;
  item: AshtrayItem;
  compact?: boolean;
  confirmBurnId: string | null;
  onSetConfirmBurnId: (id: string | null) => void;
  onRetrieve: (id: string) => void;
  onRetrieveToMoodboard: (id: string) => void;
  onRetrieveToWorkspace: (id: string) => void;
  onBurn: (id: string) => void;
  onOpenItem?: (item: WorkspaceItem) => void;
}

export function AshtrayItemActions({
  t,
  item,
  compact = false,
  confirmBurnId,
  onSetConfirmBurnId,
  onRetrieve,
  onRetrieveToMoodboard,
  onRetrieveToWorkspace,
  onBurn,
  onOpenItem,
}: ActionProps) {
  const burning = confirmBurnId === item.id;
  const isMoodboard = item.sourceKind === "moodboard";
  const openable = ashtrayItemToWorkspaceItem(item);

  return (
    <div
      className="flex items-center gap-1 shrink-0 whitespace-nowrap"
      onClick={(e) => e.stopPropagation()}
    >
      {onOpenItem && openable && (
        <button
          onClick={() => onOpenItem(openable)}
          className={
            compact
              ? "w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer"
              : "h-7 px-2 rounded-[2px] flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-active)] transition-colors cursor-pointer"
          }
          style={{ color: "var(--ink-secondary)" }}
          title="Open"
        >
          <ExternalLink className="w-3 h-3 stroke-[1.35]" />
          {!compact && <span>Open</span>}
        </button>
      )}
      {isMoodboard ? (
        <>
          <button
            onClick={() => onRetrieveToMoodboard(item.id)}
            className={
              compact
                ? "w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer"
                : "h-7 px-2 rounded-[2px] flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-active)] transition-colors cursor-pointer"
            }
            style={{ color: "var(--ink-secondary)" }}
            title={t.ashtrayRetrieveMoodboard}
          >
            <LayoutDashboard className="w-3 h-3 stroke-[1.35]" />
            {!compact && <span>{t.ashtrayRetrieveMoodboard}</span>}
          </button>
          <button
            onClick={() => onRetrieveToWorkspace(item.id)}
            className={
              compact
                ? "w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer"
                : "h-7 px-2 rounded-[2px] flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-active)] transition-colors cursor-pointer"
            }
            style={{ color: "var(--ink-secondary)" }}
            title={t.ashtrayRetrieveWorkspace}
          >
            <FolderOutput className="w-3 h-3 stroke-[1.35]" />
            {!compact && <span>{t.ashtrayRetrieveWorkspace}</span>}
          </button>
        </>
      ) : (
        <button
          onClick={() => onRetrieve(item.id)}
          className={
            compact
              ? "w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer"
              : "h-7 px-2 rounded-[2px] flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-active)] transition-colors cursor-pointer"
          }
          style={{ color: "var(--ink-secondary)" }}
          title={t.ashtrayRetrieve}
        >
          <RotateCcw className="w-3 h-3 stroke-[1.35]" />
          {!compact && <span>{t.ashtrayRetrieve}</span>}
        </button>
      )}

      {burning ? (
        <button
          onClick={() => {
            onBurn(item.id);
            onSetConfirmBurnId(null);
          }}
          onBlur={() => onSetConfirmBurnId(null)}
          className="h-6 px-2 rounded-[2px] flex items-center gap-1 text-[10px] font-normal cursor-pointer"
          style={{
            backgroundColor: "var(--accent)",
            color: "var(--accent-ink)",
          }}
        >
          <Flame className="w-2.5 h-2.5 stroke-[1.5]" />
          <span>{t.ashtrayBurn}?</span>
        </button>
      ) : (
        <button
          onClick={() => onSetConfirmBurnId(item.id)}
          className={
            compact
              ? "w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--accent-soft)] cursor-pointer"
              : "h-7 px-2 rounded-[2px] flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--accent-soft)] transition-colors cursor-pointer"
          }
          style={{ color: "var(--accent)" }}
          title={t.ashtrayBurn}
        >
          <Flame className="w-3 h-3 stroke-[1.35]" />
          {!compact && <span>{t.ashtrayBurn}</span>}
        </button>
      )}
    </div>
  );
}

export interface AshtrayItemCardProps extends Omit<ActionProps, "compact"> {
  locale: Locale;
  isSelected: boolean;
  workspaceLabel: string;
  onClick: (e: React.MouseEvent) => void;
  onToggleSelect: () => void;
  variant: "details" | "list" | "small" | "grid";
  detailsGridCols?: string;
  gridConfig?: { minCol: number; previewH: number; iconCls: string };
}

export function AshtrayItemCard({
  t,
  locale,
  item,
  isSelected,
  workspaceLabel,
  onClick,
  onToggleSelect,
  variant,
  detailsGridCols = "",
  gridConfig,
  confirmBurnId,
  onSetConfirmBurnId,
  onRetrieve,
  onRetrieveToMoodboard,
  onRetrieveToWorkspace,
  onBurn,
  onOpenItem,
}: AshtrayItemCardProps) {
  const isMoodboard = item.sourceKind === "moodboard";
  const actionProps = {
    t,
    item,
    confirmBurnId,
    onSetConfirmBurnId,
    onRetrieve,
    onRetrieveToMoodboard,
    onRetrieveToWorkspace,
    onBurn,
    onOpenItem,
  };

  if (variant === "details") {
    return (
      <div
        data-select-item-id={item.id}
        onClick={(e) => {
          e.stopPropagation();
          onClick(e);
        }}
        className={`group grid ${detailsGridCols} items-center gap-3 px-2 h-[42px] rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer`}
        style={{
          backgroundColor: isSelected ? "var(--bg-active)" : undefined,
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSelect();
            }}
            className={`w-3.5 h-3.5 rounded-[2px] border flex items-center justify-center shrink-0 transition-opacity cursor-pointer ${
              isSelected ? "opacity-100" : "opacity-30 group-hover:opacity-85"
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
          <span style={{ color: isMoodboard ? "var(--accent)" : "var(--ink-faint)" }}>
            <FileItemIcon
              category={item.category}
              colorMode="inherit"
              className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
            />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="text-[12.5px] font-light truncate"
                style={{ color: "var(--ink-primary)" }}
              >
                {item.name}
              </span>
              {(isMoodboard || item.sourceKind === "youtube" || item.sourceKind === "note") && (
                <span
                  className="font-mono-tech text-[8.5px] tracking-[0.08em] px-1.5 py-[1px] rounded-[2px] border shrink-0"
                  style={{
                    borderColor: "var(--rule-strong)",
                    color: "var(--accent)",
                    backgroundColor: "var(--bg-elevated)",
                  }}
                >
                  {isMoodboard
                    ? t.ashtrayMoodboardBadge
                    : item.sourceKind === "youtube"
                    ? "YOUTUBE"
                    : "NOTE"}
                </span>
              )}
            </div>
            <div
              className="font-mono-tech text-[9.5px] font-light truncate"
              style={{ color: "var(--ink-faint)" }}
            >
              {item.sourceKind === "youtube"
                ? "YouTube bookmark"
                : item.sourceKind === "note"
                ? "Markdown note"
                : isMoodboard
                ? item.originalRelPath
                : `/${item.originalRelPath}`}
            </div>
          </div>
        </div>

        <span
          className="font-mono-tech text-[10.5px] font-light hidden sm:inline truncate"
          style={{
            color: isMoodboard ? "var(--accent)" : "var(--ink-secondary)",
          }}
          title={workspaceLabel}
        >
          {workspaceLabel}
        </span>

        <span
          className="font-mono-tech text-[10.5px] font-light text-right truncate"
          style={{ color: "var(--ink-muted)" }}
        >
          {item.sizeLabel}
        </span>

        <span
          className="font-mono-tech text-[10px] font-light text-right hidden md:inline truncate"
          style={{ color: "var(--ink-faint)" }}
          title={item.deletedAt}
        >
          {formatDeletedAt(item.deletedAt, locale)}
        </span>

        <div className="flex justify-end">
          <AshtrayItemActions {...actionProps} compact={false} />
        </div>
      </div>
    );
  }

  if (variant === "list") {
    return (
      <div
        data-select-item-id={item.id}
        onClick={(e) => {
          e.stopPropagation();
          onClick(e);
        }}
        className="group flex items-center justify-between gap-3 px-2.5 h-[30px] rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
        style={{
          backgroundColor: isSelected ? "var(--bg-active)" : undefined,
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSelect();
            }}
            className={`w-3.5 h-3.5 rounded-[2px] border flex items-center justify-center shrink-0 transition-opacity cursor-pointer ${
              isSelected ? "opacity-100" : "opacity-30 group-hover:opacity-85"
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
          <span style={{ color: isMoodboard ? "var(--accent)" : "var(--ink-faint)" }}>
            <FileItemIcon
              category={item.category}
              colorMode="inherit"
              className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
            />
          </span>
          <span
            className="text-[12.5px] font-light truncate"
            style={{ color: "var(--ink-primary)" }}
          >
            {item.name}
          </span>
          <span
            className="font-mono-tech text-[9.5px] font-light truncate shrink-0 max-w-[140px]"
            style={{
              color: isMoodboard ? "var(--accent)" : "var(--ink-faint)",
            }}
            title={workspaceLabel}
          >
            {workspaceLabel}
          </span>
          {isMoodboard && (
            <span
              className="font-mono-tech text-[8.5px] px-1 py-[0.5px] rounded-[2px] border shrink-0"
              style={{
                borderColor: "var(--rule)",
                color: "var(--accent)",
              }}
            >
              MB
            </span>
          )}
        </div>
        <div className="opacity-0 group-hover:opacity-100 transition-opacity">
          <AshtrayItemActions {...actionProps} compact />
        </div>
      </div>
    );
  }

  if (variant === "small") {
    return (
      <div
        data-select-item-id={item.id}
        onClick={(e) => {
          e.stopPropagation();
          onClick(e);
        }}
        className="group flex items-center justify-between gap-2 px-2.5 h-[34px] rounded-[2px] border hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
        style={{
          borderColor: isSelected ? "var(--accent)" : "var(--rule)",
          backgroundColor: isSelected ? "var(--bg-active)" : undefined,
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSelect();
            }}
            className={`w-3.5 h-3.5 rounded-[2px] border flex items-center justify-center shrink-0 transition-opacity cursor-pointer ${
              isSelected ? "opacity-100" : "opacity-30 group-hover:opacity-85"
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
          <span style={{ color: isMoodboard ? "var(--accent)" : "var(--ink-faint)" }}>
            <FileItemIcon
              category={item.category}
              colorMode="inherit"
              className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
            />
          </span>
          <span
            className="text-[12px] font-light truncate"
            style={{ color: "var(--ink-primary)" }}
            title={item.name}
          >
            {item.name}
          </span>
        </div>
        <div className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
          <AshtrayItemActions {...actionProps} compact />
        </div>
      </div>
    );
  }

  const cfg = gridConfig ?? { minCol: 124, previewH: 68, iconCls: "w-6 h-6 stroke-[1.2]" };
  return (
    <div
      data-select-item-id={item.id}
      onClick={(e) => {
        e.stopPropagation();
        onClick(e);
      }}
      onDoubleClick={(e) => {
        const target = ashtrayItemToWorkspaceItem(item);
        if (target && onOpenItem) {
          e.stopPropagation();
          onOpenItem(target);
        }
      }}
      className="group rounded-[3px] border flex flex-col overflow-hidden hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
      style={{
        borderColor: isSelected ? "var(--accent)" : "var(--rule)",
        backgroundColor: isSelected ? "var(--bg-active)" : "var(--bg-elevated)",
      }}
    >
      <div
        className="relative flex items-center justify-center overflow-hidden"
        style={{
          height: cfg.previewH,
          backgroundColor: "var(--bg-surface)",
        }}
      >
        {item.category === "image" && item.trashPath ? (
          <ImageThumbnailTile item={toThumbItem(item)} iconCls={cfg.iconCls} />
        ) : item.category === "video" && item.trashPath ? (
          <VideoThumbnailTile item={toThumbItem(item)} iconCls={cfg.iconCls} />
        ) : (
          <>
            <span
              className="absolute top-1.5 left-2 font-mono-tech text-[9px] uppercase"
              style={{ color: "var(--ink-faint)" }}
            >
              {item.ext}
            </span>
            <div style={{ color: isMoodboard ? "var(--accent)" : "var(--ink-muted)" }}>
              <FileItemIcon
                category={item.category}
                colorMode="inherit"
                className={cfg.iconCls}
              />
            </div>
          </>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect();
          }}
          className={`absolute top-1.5 right-1.5 w-4 h-4 rounded-[2px] border flex items-center justify-center transition-opacity cursor-pointer z-10 ${
            isSelected ? "opacity-100" : "opacity-0 group-hover:opacity-90"
          }`}
          style={{
            borderColor: isSelected ? "var(--accent)" : "rgba(255,255,255,0.65)",
            backgroundColor: isSelected ? "var(--accent)" : "rgba(0,0,0,0.45)",
            color: "var(--accent-ink)",
          }}
          aria-label={`Select ${item.name}`}
        >
          {isSelected && <Check className="w-2.5 h-2.5 stroke-[2]" />}
        </button>

        {isMoodboard && (
          <span
            className="absolute top-1.5 right-7 font-mono-tech text-[8.5px] px-1 py-[1px] rounded-[2px] border"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--accent)",
              backgroundColor: "var(--bg-elevated)",
            }}
          >
            MB
          </span>
        )}

        <div
          className="absolute bottom-1.5 right-1.5 opacity-0 group-hover:opacity-100 transition-opacity rounded-[2px] p-0.5 backdrop-blur-sm"
          style={{
            backgroundColor: "color-mix(in srgb, var(--bg-canvas) 85%, transparent)",
          }}
        >
          <AshtrayItemActions {...actionProps} compact />
        </div>
      </div>

      <div className="px-2.5 py-2">
        <div
          className="text-[12px] font-light truncate"
          style={{ color: "var(--ink-primary)" }}
          title={item.name}
        >
          {item.name}
        </div>
        <div className="flex items-center justify-between text-[9.5px] mt-0.5 font-mono-tech">
          <span style={{ color: "var(--ink-muted)" }}>{item.sizeLabel}</span>
          <span
            className="truncate max-w-[116px]"
            style={{ color: "var(--ink-faint)" }}
            title={item.deletedAt}
          >
            {formatDeletedAt(item.deletedAt, locale)}
          </span>
        </div>
      </div>
    </div>
  );
}
