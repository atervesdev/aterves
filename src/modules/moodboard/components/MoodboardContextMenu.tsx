import type { Dictionary } from "../../../core/i18n";
import type { MoodboardItem } from "../../../core/types";
import { parseItemMeta } from "../types";
import type { CanvasContextMenuState } from "../canvasHelpers";

function ContextMenuItem({
  label,
  shortcut,
  accent = false,
  disabled = false,
  onClick,
}: {
  label: string;
  shortcut?: string;
  accent?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`w-full px-3 py-1.5 flex items-center justify-between text-left text-[12px] font-light transition-colors duration-75 ${
        disabled
          ? "opacity-35 cursor-not-allowed"
          : "hover:bg-[var(--bg-hover)] cursor-pointer"
      }`}
      style={{ color: accent ? "var(--accent)" : "var(--ink-primary)" }}
    >
      <span className="truncate">{label}</span>
      {shortcut && (
        <span
          className="font-mono-tech text-[9.5px] ml-2 shrink-0"
          style={{ color: "var(--ink-faint)" }}
        >
          {shortcut}
        </span>
      )}
    </button>
  );
}

interface MoodboardContextMenuProps {
  t: Dictionary;
  contextMenu: CanvasContextMenuState;
  selectedItems: MoodboardItem[];
  hasClipboardItems: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onClose: () => void;
  onDuplicate: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onBringFront: () => void;
  onSendBack: () => void;
  onToggleLock: () => void;
  onDelete: () => void;
  onAddText: (worldX: number, worldY: number) => void;
  onAddNote: (worldX: number, worldY: number) => void;
  onSelectAll: () => void;
  onResetView: () => void;
  onUndo: () => void;
  onRedo: () => void;
}

export function MoodboardContextMenu({
  t,
  contextMenu,
  selectedItems,
  hasClipboardItems,
  canUndo,
  canRedo,
  onClose,
  onDuplicate,
  onCopy,
  onPaste,
  onBringFront,
  onSendBack,
  onToggleLock,
  onDelete,
  onAddText,
  onAddNote,
  onSelectAll,
  onResetView,
  onUndo,
  onRedo,
}: MoodboardContextMenuProps) {
  return (
    <div
      data-mb-ui="true"
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-50 w-[204px] border rounded-[3px] py-1.5 backdrop-blur-xl shadow-xl"
      style={{
        left: contextMenu.x,
        top: contextMenu.y,
        backgroundColor: "var(--bg-glass)",
        borderColor: "var(--rule-strong)",
      }}
    >
      {contextMenu.itemId ? (
        <>
          <ContextMenuItem label={t.moodboardDuplicate} shortcut="ctrl+d" onClick={() => { onClose(); onDuplicate(); }} />
          <ContextMenuItem label={t.ctxCopy} shortcut="ctrl+c" onClick={() => { onClose(); onCopy(); }} />
          <div className="my-1 mx-2 border-t" style={{ borderColor: "var(--rule)" }} />
          <ContextMenuItem label={t.moodboardBringFront} shortcut="]" onClick={() => { onClose(); onBringFront(); }} />
          <ContextMenuItem label={t.moodboardSendBack} shortcut="[" onClick={() => { onClose(); onSendBack(); }} />
          <ContextMenuItem
            label={selectedItems.every((it) => Boolean(parseItemMeta(it.metaJson).locked)) ? t.moodboardUnlock : t.moodboardLock}
            shortcut="ctrl+l"
            onClick={() => { onClose(); onToggleLock(); }}
          />
          <div className="my-1 mx-2 border-t" style={{ borderColor: "var(--rule)" }} />
          <ContextMenuItem label={t.moodboardDeleteItems} shortcut="del" accent onClick={() => { onClose(); onDelete(); }} />
        </>
      ) : (
        <>
          <ContextMenuItem label={t.moodboardAddText} shortcut="t" onClick={() => { const { worldX, worldY } = contextMenu; onClose(); onAddText(worldX, worldY); }} />
          <ContextMenuItem label={t.moodboardAddNote} shortcut="n" onClick={() => { const { worldX, worldY } = contextMenu; onClose(); onAddNote(worldX, worldY); }} />
          {hasClipboardItems && (
            <ContextMenuItem label={t.ctxPaste} shortcut="ctrl+v" onClick={() => { onClose(); onPaste(); }} />
          )}
          <div className="my-1 mx-2 border-t" style={{ borderColor: "var(--rule)" }} />
          <ContextMenuItem label={t.moodboardSelectAll} shortcut="ctrl+a" onClick={() => { onClose(); onSelectAll(); }} />
          <ContextMenuItem label={t.moodboardResetView} shortcut="shift+1" onClick={() => { onClose(); onResetView(); }} />
          <div className="my-1 mx-2 border-t" style={{ borderColor: "var(--rule)" }} />
          <ContextMenuItem label={t.moodboardUndo} shortcut="ctrl+z" disabled={!canUndo} onClick={() => { onClose(); onUndo(); }} />
          <ContextMenuItem label={t.moodboardRedo} shortcut="ctrl+y" disabled={!canRedo} onClick={() => { onClose(); onRedo(); }} />
        </>
      )}
    </div>
  );
}
