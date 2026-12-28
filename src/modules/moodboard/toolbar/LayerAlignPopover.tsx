import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  ArrowDownToLine,
  ArrowUpToLine,
  Copy,
  Lock,
  RotateCcw,
  RotateCw,
  Trash2,
  Unlock,
} from "lucide-react";
import type { Dictionary } from "../../../core/i18n";
import type { MoodboardItem } from "../../../core/types";
import type { AlignMode } from "../geometry";
import type { MoodboardItemMeta } from "../types";
import { DockButton, DockDivider, NoteColorSwatches } from "./ToolbarPrimitives";

export interface SelectionCommonActionsProps {
  t: Dictionary;
  isSingleItem: boolean;
  singleRotDeg: number;
  anyRotated: boolean;
  allLocked: boolean;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onBringToFront: () => void;
  onSendToBack: () => void;
  onToggleLockSelected: () => void;
  onRotateSelectedBy: (deltaDeg: number) => void;
  onResetRotationSelected: () => void;
}

export function SelectionCommonActions({
  t,
  isSingleItem,
  singleRotDeg,
  anyRotated,
  allLocked,
  onDuplicateSelected,
  onDeleteSelected,
  onBringToFront,
  onSendToBack,
  onToggleLockSelected,
  onRotateSelectedBy,
  onResetRotationSelected,
}: SelectionCommonActionsProps) {
  return (
    <>
      <DockDivider />
      <DockButton title="Rotate -90°" onClick={() => onRotateSelectedBy(-90)}>
        <RotateCcw className="w-4 h-4 stroke-[1.55]" />
      </DockButton>
      <DockButton title="Rotate +90°" onClick={() => onRotateSelectedBy(90)}>
        <RotateCw className="w-4 h-4 stroke-[1.55]" />
      </DockButton>
      {anyRotated && (
        <DockButton
          title="Reset rotation to 0°"
          onClick={onResetRotationSelected}
        >
          <span className="font-mono-tech text-[11px] px-0.5">
            {isSingleItem ? `${singleRotDeg}°` : "0°"}
          </span>
        </DockButton>
      )}
      <DockDivider />
      <DockButton
        title={`${t.moodboardDuplicate} (Ctrl+D)`}
        onClick={onDuplicateSelected}
      >
        <Copy className="w-4 h-4 stroke-[1.55]" />
      </DockButton>
      <DockButton
        title={`${t.moodboardBringFront} (])`}
        onClick={onBringToFront}
      >
        <ArrowUpToLine className="w-4 h-4 stroke-[1.55]" />
      </DockButton>
      <DockButton title={`${t.moodboardSendBack} ([)`} onClick={onSendToBack}>
        <ArrowDownToLine className="w-4 h-4 stroke-[1.55]" />
      </DockButton>
      <DockButton
        active={allLocked}
        title={`${allLocked ? t.moodboardUnlock : t.moodboardLock} (Ctrl+L)`}
        onClick={onToggleLockSelected}
      >
        {allLocked ? (
          <Lock className="w-4 h-4 stroke-[1.6]" />
        ) : (
          <Unlock className="w-4 h-4 stroke-[1.55]" />
        )}
      </DockButton>
      <DockButton
        danger
        title={`${t.moodboardDeleteItems} (Del)`}
        onClick={onDeleteSelected}
      >
        <Trash2 className="w-4 h-4 stroke-[1.55]" />
      </DockButton>
    </>
  );
}

interface LayerAlignPopoverProps extends SelectionCommonActionsProps {
  selectedItems: MoodboardItem[];
  onPatchSelectedMeta: (patch: Partial<MoodboardItemMeta>) => void;
  onAlignSelected: (mode: AlignMode) => void;
}

export function LayerAlignPopover({
  selectedItems,
  onPatchSelectedMeta,
  onAlignSelected,
  ...commonProps
}: LayerAlignPopoverProps) {
  const allNotes = selectedItems.every((i) => i.kind === "note");

  return (
    <>
      <span
        className="font-mono-tech text-[11px] px-2 font-medium"
        style={{ color: "var(--accent)" }}
      >
        {selectedItems.length} {commonProps.t.moodboardSelectedCount}
      </span>
      {allNotes && (
        <>
          <DockDivider />
          <NoteColorSwatches
            compact
            onSelect={(id) => onPatchSelectedMeta({ noteColor: id })}
          />
        </>
      )}
      <DockDivider />
      <div className="flex items-center gap-0.5">
        <DockButton title="Align Left" onClick={() => onAlignSelected("left")}>
          <AlignStartVertical className="w-4 h-4 stroke-[1.55]" />
        </DockButton>
        <DockButton
          title="Align Center X"
          onClick={() => onAlignSelected("centerX")}
        >
          <AlignCenterVertical className="w-4 h-4 stroke-[1.55]" />
        </DockButton>
        <DockButton
          title="Align Right"
          onClick={() => onAlignSelected("right")}
        >
          <AlignEndVertical className="w-4 h-4 stroke-[1.55]" />
        </DockButton>
        <DockButton title="Align Top" onClick={() => onAlignSelected("top")}>
          <AlignStartHorizontal className="w-4 h-4 stroke-[1.55]" />
        </DockButton>
        <DockButton
          title="Align Middle Y"
          onClick={() => onAlignSelected("centerY")}
        >
          <AlignCenterHorizontal className="w-4 h-4 stroke-[1.55]" />
        </DockButton>
        <DockButton
          title="Align Bottom"
          onClick={() => onAlignSelected("bottom")}
        >
          <AlignEndHorizontal className="w-4 h-4 stroke-[1.55]" />
        </DockButton>
        {selectedItems.length >= 3 && (
          <>
            <DockButton
              title="Distribute Horizontally"
              onClick={() => onAlignSelected("distributeH")}
            >
              <AlignHorizontalDistributeCenter className="w-4 h-4 stroke-[1.55]" />
            </DockButton>
            <DockButton
              title="Distribute Vertically"
              onClick={() => onAlignSelected("distributeV")}
            >
              <AlignVerticalDistributeCenter className="w-4 h-4 stroke-[1.55]" />
            </DockButton>
          </>
        )}
      </div>
      <SelectionCommonActions {...commonProps} />
    </>
  );
}
