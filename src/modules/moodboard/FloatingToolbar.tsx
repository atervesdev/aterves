import type { ReactNode } from "react";
import { FloatingBottomDock } from "../../core/components/FloatingBottomDock";
import type { Dictionary } from "../../core/i18n";
import type { MoodboardItem } from "../../core/types";
import type { AlignMode } from "./geometry";
import {
  LayerAlignPopover,
  type SelectionCommonActionsProps,
} from "./toolbar/LayerAlignPopover";
import { renderToolStyleBar, StylePopover } from "./toolbar/StylePopover";
import { ToolSelectorGroup } from "./toolbar/ToolSelectorGroup";
import {
  parseItemMeta,
  type MoodboardItemMeta,
  type MoodboardTool,
  type ShapeKind,
} from "./types";

export type { AlignMode };

interface FloatingToolbarProps {
  t: Dictionary;
  tool: MoodboardTool;
  onSelectTool: (tool: MoodboardTool) => void;
  // Tool settings
  penColor: string;
  onPenColorChange: (color: string) => void;
  penSize: number;
  onPenSizeChange: (size: number) => void;
  markerColor: string;
  onMarkerColorChange: (color: string) => void;
  markerSize: number;
  onMarkerSizeChange: (size: number) => void;
  noteColor: string;
  onNoteColorChange: (colorId: string) => void;
  textColor: string;
  onTextColorChange: (color: string) => void;
  textSize: number;
  onTextSizeChange: (size: number) => void;
  shapeKind: ShapeKind;
  onShapeKindChange: (kind: ShapeKind) => void;
  shapeColor: string;
  onShapeColorChange: (color: string) => void;
  shapeFilled: boolean;
  onShapeFilledChange: (filled: boolean) => void;
  shapeStrokeWidth: number;
  onShapeStrokeWidthChange: (size: number) => void;
  // Selection
  selectedItems: MoodboardItem[];
  onPatchSelectedMeta: (patch: Partial<MoodboardItemMeta>) => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onBringToFront: () => void;
  onSendToBack: () => void;
  onToggleLockSelected: () => void;
  onRotateSelectedBy: (deltaDeg: number) => void;
  onResetRotationSelected: () => void;
  onAlignSelected: (mode: AlignMode) => void;
  // History & canvas toggles
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
  onUndo: () => void;
  onRedo: () => void;
  snapToGrid: boolean;
  onToggleSnapToGrid: () => void;
  onUpload: () => void;
}

export function FloatingToolbar({
  t,
  tool,
  onSelectTool,
  penColor,
  onPenColorChange,
  penSize,
  onPenSizeChange,
  markerColor,
  onMarkerColorChange,
  markerSize,
  onMarkerSizeChange,
  noteColor,
  onNoteColorChange,
  textColor,
  onTextColorChange,
  textSize,
  onTextSizeChange,
  shapeKind,
  onShapeKindChange,
  shapeColor,
  onShapeColorChange,
  shapeFilled,
  onShapeFilledChange,
  shapeStrokeWidth,
  onShapeStrokeWidthChange,
  selectedItems,
  onPatchSelectedMeta,
  onDuplicateSelected,
  onDeleteSelected,
  onBringToFront,
  onSendToBack,
  onToggleLockSelected,
  onRotateSelectedBy,
  onResetRotationSelected,
  onAlignSelected,
  canUndo,
  canRedo,
  undoLabel,
  redoLabel,
  onUndo,
  onRedo,
  snapToGrid,
  onToggleSnapToGrid,
  onUpload,
}: FloatingToolbarProps) {
  const singleItem = selectedItems.length === 1 ? selectedItems[0] : null;
  const singleMeta = singleItem ? parseItemMeta(singleItem.metaJson) : null;
  const allLocked =
    selectedItems.length > 0 &&
    selectedItems.every((it) => Boolean(parseItemMeta(it.metaJson).locked));
  const anyRotated = selectedItems.some(
    (it) => Math.abs(parseItemMeta(it.metaJson).rotation ?? 0) > 0.1
  );
  const singleRotDeg = singleMeta ? Math.round(singleMeta.rotation ?? 0) : 0;

  const commonSelectionProps: SelectionCommonActionsProps = {
    t,
    isSingleItem: Boolean(singleItem),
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
  };

  const renderContextBar = (): ReactNode => {
    const toolBar = renderToolStyleBar({
      t,
      tool,
      onSelectTool,
      penColor,
      onPenColorChange,
      penSize,
      onPenSizeChange,
      markerColor,
      onMarkerColorChange,
      markerSize,
      onMarkerSizeChange,
      noteColor,
      onNoteColorChange,
      textColor,
      onTextColorChange,
      textSize,
      onTextSizeChange,
      shapeKind,
      onShapeKindChange,
      shapeColor,
      onShapeColorChange,
      shapeFilled,
      onShapeFilledChange,
      shapeStrokeWidth,
      onShapeStrokeWidthChange,
    });
    if (toolBar) return toolBar;

    if (selectedItems.length === 0) return null;

    if (selectedItems.length > 1) {
      return (
        <LayerAlignPopover
          selectedItems={selectedItems}
          onPatchSelectedMeta={onPatchSelectedMeta}
          onAlignSelected={onAlignSelected}
          {...commonSelectionProps}
        />
      );
    }

    if (singleItem && singleMeta) {
      return (
        <StylePopover
          item={singleItem}
          meta={singleMeta}
          onPatchSelectedMeta={onPatchSelectedMeta}
          {...commonSelectionProps}
        />
      );
    }

    return null;
  };

  const contextBarContent = renderContextBar();

  return (
    <FloatingBottomDock
      dataAttr={{ "data-mb-ui": "true" }}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      className="flex flex-col items-center gap-2 pointer-events-none"
    >
      {/* Floating Contextual Sub-Bar */}
      {contextBarContent && (
        <div
          className="pointer-events-auto flex items-center gap-1.5 px-3 py-1.5 rounded-[7px] border backdrop-blur-xl shadow-lg overflow-x-auto max-w-full"
          style={{
            backgroundColor: "var(--bg-glass)",
            borderColor: "var(--rule-strong)",
          }}
        >
          {contextBarContent}
        </div>
      )}

      <ToolSelectorGroup
        t={t}
        tool={tool}
        onSelectTool={onSelectTool}
        canUndo={canUndo}
        canRedo={canRedo}
        undoLabel={undoLabel}
        redoLabel={redoLabel}
        onUndo={onUndo}
        onRedo={onRedo}
        snapToGrid={snapToGrid}
        onToggleSnapToGrid={onToggleSnapToGrid}
        onUpload={onUpload}
      />
    </FloatingBottomDock>
  );
}
