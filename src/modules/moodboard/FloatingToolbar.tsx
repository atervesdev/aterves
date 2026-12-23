import type { ReactNode } from "react";
import { FloatingBottomDock } from "../../core/components/FloatingBottomDock";
import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  ArrowDownToLine,
  ArrowUpRight,
  ArrowUpToLine,
  Bold,
  Circle,
  Copy,
  Eraser,
  Grid2x2,
  Hand,
  Highlighter,
  Italic,
  Lock,
  Magnet,
  Minus,
  MousePointer2,
  PaintBucket,
  PenTool,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Shapes,
  Square,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  Unlock,
  Upload,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type { MoodboardItem } from "../../core/types";
import { NOTE_COLORS } from "../notes/colors";
import {
  MARKER_SIZES,
  MOODBOARD_COLOR_SWATCHES,
  PEN_SIZES,
  SHAPE_STROKE_SIZES,
  TEXT_FONT_SIZES,
  parseItemMeta,
  type MoodboardItemMeta,
  type MoodboardTool,
  type ShapeKind,
  type TextAlign,
  type TextFontFamily,
} from "./types";

export type AlignMode =
  | "left"
  | "centerX"
  | "right"
  | "top"
  | "centerY"
  | "bottom"
  | "distributeH"
  | "distributeV";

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

function DockDivider({ tall = false }: { tall?: boolean }) {
  return (
    <div
      className={`${tall ? "h-6" : "h-5"} w-[1px] mx-1 shrink-0`}
      style={{ backgroundColor: "var(--rule-strong)" }}
    />
  );
}

function DockButton({
  active = false,
  disabled = false,
  danger = false,
  size = "md",
  title,
  onClick,
  children,
}: {
  active?: boolean;
  disabled?: boolean;
  danger?: boolean;
  size?: "md" | "lg";
  title: string;
  onClick: () => void;
  children: ReactNode;
}) {
  const sizeCls =
    size === "lg"
      ? "h-11 min-w-11 px-2.5 rounded-[5px]"
      : "h-9 min-w-9 px-2 rounded-[4px]";
  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClick}
      className={`${sizeCls} flex items-center justify-center gap-1.5 transition-colors shrink-0 ${
        disabled
          ? "opacity-30 cursor-not-allowed"
          : active
          ? "cursor-pointer"
          : danger
          ? "hover:bg-[var(--accent-soft)] cursor-pointer"
          : "hover:bg-[var(--bg-hover)] cursor-pointer"
      }`}
      style={
        active
          ? {
              backgroundColor: "var(--accent)",
              color: "var(--accent-ink)",
            }
          : {
              color: danger ? "var(--accent)" : "var(--ink-secondary)",
            }
      }
    >
      {children}
    </button>
  );
}

function ColorSwatches({
  value,
  onChange,
}: {
  value: string;
  onChange: (color: string) => void;
}) {
  const isCustom =
    value !== "auto" &&
    !MOODBOARD_COLOR_SWATCHES.some(
      (s) => s.value.toLowerCase() === value.toLowerCase()
    );

  return (
    <div className="flex items-center gap-1.5 px-0.5">
      {MOODBOARD_COLOR_SWATCHES.map((swatch) => {
        const active = value.toLowerCase() === swatch.value.toLowerCase();
        return (
          <button
            key={swatch.id}
            type="button"
            title={swatch.label}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onChange(swatch.value)}
            className="w-6 h-6 rounded-full flex items-center justify-center transition-transform hover:scale-110 cursor-pointer shrink-0"
            style={{
              boxShadow: active
                ? "0 0 0 2px var(--bg-elevated), 0 0 0 3.5px var(--accent)"
                : "inset 0 0 0 1px var(--rule-strong)",
              backgroundColor: swatch.preview,
            }}
          />
        );
      })}

      {/* Native custom color picker */}
      <label
        title={isCustom ? `Custom (${value})` : "Custom color"}
        onPointerDown={(e) => e.stopPropagation()}
        className="relative w-6 h-6 rounded-full overflow-hidden flex items-center justify-center cursor-pointer transition-transform hover:scale-110 shrink-0"
        style={{
          background: isCustom
            ? value
            : "conic-gradient(from 0deg, #d93829, #e5a93c, #4d9e66, #3b82c4, #8b5cf6, #e26d8a, #d93829)",
          boxShadow: isCustom
            ? "0 0 0 2px var(--bg-elevated), 0 0 0 3.5px var(--accent)"
            : "inset 0 0 0 1px var(--rule-strong)",
        }}
      >
        <input
          type="color"
          value={value === "auto" ? "#d93829" : value}
          onChange={(e) => onChange(e.target.value)}
          className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
        />
      </label>
    </div>
  );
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

  const renderSelectionCommonActions = () => (
    <>
      <DockDivider />
      <DockButton
        title="Rotate -90°"
        onClick={() => onRotateSelectedBy(-90)}
      >
        <RotateCcw className="w-4 h-4 stroke-[1.55]" />
      </DockButton>
      <DockButton
        title="Rotate +90°"
        onClick={() => onRotateSelectedBy(90)}
      >
        <RotateCw className="w-4 h-4 stroke-[1.55]" />
      </DockButton>
      {anyRotated && (
        <DockButton
          title="Reset rotation to 0°"
          onClick={onResetRotationSelected}
        >
          <span className="font-mono-tech text-[11px] px-0.5">
            {singleItem ? `${singleRotDeg}°` : "0°"}
          </span>
        </DockButton>
      )}
      <DockDivider />
      <DockButton title={`${t.moodboardDuplicate} (Ctrl+D)`} onClick={onDuplicateSelected}>
        <Copy className="w-4 h-4 stroke-[1.55]" />
      </DockButton>
      <DockButton title={`${t.moodboardBringFront} (])`} onClick={onBringToFront}>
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
      <DockButton danger title={`${t.moodboardDeleteItems} (Del)`} onClick={onDeleteSelected}>
        <Trash2 className="w-4 h-4 stroke-[1.55]" />
      </DockButton>
    </>
  );

  const renderContextBar = (): ReactNode => {
    // 1. Drawing tools: Pen / Marker
    if (tool === "pen" || tool === "marker") {
      const isMarker = tool === "marker";
      const activeColor = isMarker ? markerColor : penColor;
      const setColor = isMarker ? onMarkerColorChange : onPenColorChange;
      const activeSize = isMarker ? markerSize : penSize;
      const setSize = isMarker ? onMarkerSizeChange : onPenSizeChange;
      const sizes = isMarker ? MARKER_SIZES : PEN_SIZES;

      return (
        <>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onSelectTool("pen")}
              className="h-8 px-3 rounded-[4px] text-[11.5px] font-mono-tech cursor-pointer transition-colors"
              style={
                !isMarker
                  ? { backgroundColor: "var(--accent)", color: "var(--accent-ink)" }
                  : { color: "var(--ink-muted)" }
              }
            >
              {t.moodboardToolPen}
            </button>
            <button
              type="button"
              onClick={() => onSelectTool("marker")}
              className="h-8 px-3 rounded-[4px] text-[11.5px] font-mono-tech cursor-pointer transition-colors"
              style={
                isMarker
                  ? { backgroundColor: "var(--accent)", color: "var(--accent-ink)" }
                  : { color: "var(--ink-muted)" }
              }
            >
              {t.moodboardToolMarker}
            </button>
          </div>
          <DockDivider />
          <ColorSwatches value={activeColor} onChange={setColor} />
          <DockDivider />
          <div className="flex items-center gap-1.5">
            {sizes.map((sz) => {
              const dotPx = isMarker
                ? Math.max(10, Math.min(20, Math.round(sz * 0.55)))
                : Math.max(5, Math.min(16, sz + 3));
              const active = activeSize === sz;
              return (
                <button
                  key={sz}
                  type="button"
                  title={`${sz}px`}
                  onClick={() => setSize(sz)}
                  className="w-8 h-8 rounded-[4px] flex items-center justify-center cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? "var(--bg-active)" : "transparent",
                    outline: active ? "1.5px solid var(--accent)" : "none",
                  }}
                >
                  <span
                    className="rounded-full block"
                    style={{
                      width: dotPx,
                      height: dotPx,
                      backgroundColor:
                        activeColor === "auto" ? "var(--ink-primary)" : activeColor,
                      opacity: isMarker ? 0.55 : 1,
                    }}
                  />
                </button>
              );
            })}
          </div>
        </>
      );
    }

    // 2. Shape creation tool
    if (tool === "shape") {
      const shapes: { kind: ShapeKind; label: string; icon: ReactNode }[] = [
        { kind: "rect", label: "Rectangle", icon: <Square className="w-4 h-4 stroke-[1.6]" /> },
        { kind: "ellipse", label: "Ellipse", icon: <Circle className="w-4 h-4 stroke-[1.6]" /> },
        { kind: "arrow", label: "Arrow", icon: <ArrowUpRight className="w-4 h-4 stroke-[1.6]" /> },
        { kind: "line", label: "Line", icon: <Minus className="w-4 h-4 stroke-[1.6]" /> },
      ];
      return (
        <>
          <div className="flex items-center gap-0.5">
            {shapes.map((s) => (
              <DockButton
                key={s.kind}
                active={shapeKind === s.kind}
                title={s.label}
                onClick={() => onShapeKindChange(s.kind)}
              >
                {s.icon}
              </DockButton>
            ))}
          </div>
          <DockDivider />
          <ColorSwatches value={shapeColor} onChange={onShapeColorChange} />
          <DockDivider />
          <DockButton
            active={shapeFilled}
            title={shapeFilled ? "Filled" : "Outline only"}
            onClick={() => onShapeFilledChange(!shapeFilled)}
          >
            <PaintBucket className="w-4 h-4 stroke-[1.55]" />
          </DockButton>
          <div className="flex items-center gap-1">
            {SHAPE_STROKE_SIZES.map((sz) => (
              <button
                key={sz}
                type="button"
                title={`${sz}px`}
                onClick={() => onShapeStrokeWidthChange(sz)}
                className="w-8 h-8 rounded-[4px] flex items-center justify-center font-mono-tech text-[11px] cursor-pointer"
                style={{
                  backgroundColor:
                    shapeStrokeWidth === sz ? "var(--bg-active)" : "transparent",
                  color:
                    shapeStrokeWidth === sz ? "var(--accent)" : "var(--ink-muted)",
                }}
              >
                {sz}
              </button>
            ))}
          </div>
        </>
      );
    }

    // 3. Text placement mode
    if (tool === "text") {
      return (
        <>
          <span
            className="font-mono-tech text-[11px] px-1.5"
            style={{ color: "var(--ink-muted)" }}
          >
            {t.moodboardTextHint}
          </span>
          <DockDivider />
          <ColorSwatches value={textColor} onChange={onTextColorChange} />
          <DockDivider />
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                const idx = TEXT_FONT_SIZES.findIndex((s) => s >= textSize);
                const prev = TEXT_FONT_SIZES[Math.max(0, (idx === -1 ? TEXT_FONT_SIZES.length - 1 : idx) - 1)];
                onTextSizeChange(prev);
              }}
              className="w-8 h-8 rounded-[4px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span
              className="font-mono-tech text-[11.5px] min-w-[36px] text-center"
              style={{ color: "var(--ink-primary)" }}
            >
              {textSize}px
            </span>
            <button
              type="button"
              onClick={() => {
                const idx = TEXT_FONT_SIZES.findIndex((s) => s > textSize);
                const next = TEXT_FONT_SIZES[idx === -1 ? TEXT_FONT_SIZES.length - 1 : idx];
                onTextSizeChange(next);
              }}
              className="w-8 h-8 rounded-[4px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </>
      );
    }

    // 4. Note placement mode (reusing NOTE_COLORS from modules/notes/colors.ts)
    if (tool === "note") {
      return (
        <>
          <span
            className="font-mono-tech text-[11px] px-1.5"
            style={{ color: "var(--ink-muted)" }}
          >
            {t.moodboardNoteHint}
          </span>
          <DockDivider />
          <div className="flex items-center gap-2 px-1">
            {NOTE_COLORS.map((c) => {
              const active = noteColor === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  title={c.label}
                  onClick={() => onNoteColorChange(c.id)}
                  className="w-6 h-6 rounded-full transition-transform hover:scale-110 cursor-pointer"
                  style={{
                    backgroundColor: c.swatch,
                    boxShadow: active
                      ? "0 0 0 2px var(--bg-elevated), 0 0 0 3.5px var(--accent)"
                      : "inset 0 0 0 1px var(--rule-strong)",
                  }}
                />
              );
            })}
          </div>
        </>
      );
    }

    // 5. Eraser hint
    if (tool === "eraser") {
      return (
        <span
          className="font-mono-tech text-[11px] px-2 py-1"
          style={{ color: "var(--ink-muted)" }}
        >
          {t.moodboardEraserHint}
        </span>
      );
    }

    // 6. Selection context bar (Select mode with items selected)
    if (selectedItems.length === 0) return null;

    // Multi-selection bar (2+ items)
    if (selectedItems.length > 1) {
      const allNotes = selectedItems.every((i) => i.kind === "note");
      return (
        <>
          <span
            className="font-mono-tech text-[11px] px-2 font-medium"
            style={{ color: "var(--accent)" }}
          >
            {selectedItems.length} {t.moodboardSelectedCount}
          </span>
          {allNotes && (
            <>
              <DockDivider />
              <div className="flex items-center gap-1.5 px-1">
                {NOTE_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    title={c.label}
                    onClick={() => onPatchSelectedMeta({ noteColor: c.id })}
                    className="w-5 h-5 rounded-full transition-transform hover:scale-110 cursor-pointer"
                    style={{
                      backgroundColor: c.swatch,
                      boxShadow: "inset 0 0 0 1px var(--rule-strong)",
                    }}
                  />
                ))}
              </div>
            </>
          )}
          <DockDivider />
          <div className="flex items-center gap-0.5">
            <DockButton title="Align Left" onClick={() => onAlignSelected("left")}>
              <AlignStartVertical className="w-4 h-4 stroke-[1.55]" />
            </DockButton>
            <DockButton title="Align Center X" onClick={() => onAlignSelected("centerX")}>
              <AlignCenterVertical className="w-4 h-4 stroke-[1.55]" />
            </DockButton>
            <DockButton title="Align Right" onClick={() => onAlignSelected("right")}>
              <AlignEndVertical className="w-4 h-4 stroke-[1.55]" />
            </DockButton>
            <DockButton title="Align Top" onClick={() => onAlignSelected("top")}>
              <AlignStartHorizontal className="w-4 h-4 stroke-[1.55]" />
            </DockButton>
            <DockButton title="Align Middle Y" onClick={() => onAlignSelected("centerY")}>
              <AlignCenterHorizontal className="w-4 h-4 stroke-[1.55]" />
            </DockButton>
            <DockButton title="Align Bottom" onClick={() => onAlignSelected("bottom")}>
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
          {renderSelectionCommonActions()}
        </>
      );
    }

    // Single item selected
    if (singleItem && singleMeta) {
      if (singleItem.kind === "text") {
        const curSize = singleMeta.fontSize ?? 18;
        const curWeight = singleMeta.fontWeight ?? "normal";
        const curStyle = singleMeta.fontStyle ?? "normal";
        const curAlign: TextAlign = singleMeta.textAlign ?? "left";
        const curFamily: TextFontFamily = singleMeta.fontFamily ?? "sans";
        const nextFamily: TextFontFamily =
          curFamily === "sans" ? "display" : curFamily === "display" ? "mono" : "sans";

        return (
          <>
            <ColorSwatches
              value={singleMeta.textColor ?? "auto"}
              onChange={(c) => onPatchSelectedMeta({ textColor: c })}
            />
            <DockDivider />
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                title="Smaller text"
                onClick={() => {
                  const idx = TEXT_FONT_SIZES.findIndex((s) => s >= curSize);
                  const prev =
                    TEXT_FONT_SIZES[
                      Math.max(0, (idx === -1 ? TEXT_FONT_SIZES.length - 1 : idx) - 1)
                    ];
                  onPatchSelectedMeta({ fontSize: prev });
                }}
                className="w-8 h-8 rounded-[4px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ color: "var(--ink-muted)" }}
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span
                className="font-mono-tech text-[11.5px] min-w-[32px] text-center"
                style={{ color: "var(--ink-primary)" }}
              >
                {curSize}
              </span>
              <button
                type="button"
                title="Larger text"
                onClick={() => {
                  const idx = TEXT_FONT_SIZES.findIndex((s) => s > curSize);
                  const next =
                    TEXT_FONT_SIZES[idx === -1 ? TEXT_FONT_SIZES.length - 1 : idx];
                  onPatchSelectedMeta({ fontSize: next });
                }}
                className="w-8 h-8 rounded-[4px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ color: "var(--ink-muted)" }}
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
            <DockButton
              active={curWeight === "bold"}
              title="Bold"
              onClick={() =>
                onPatchSelectedMeta({
                  fontWeight: curWeight === "bold" ? "normal" : "bold",
                })
              }
            >
              <Bold className="w-4 h-4 stroke-[1.7]" />
            </DockButton>
            <DockButton
              active={curStyle === "italic"}
              title="Italic"
              onClick={() =>
                onPatchSelectedMeta({
                  fontStyle: curStyle === "italic" ? "normal" : "italic",
                })
              }
            >
              <Italic className="w-4 h-4 stroke-[1.6]" />
            </DockButton>
            <DockButton
              title={`Align (${curAlign})`}
              onClick={() =>
                onPatchSelectedMeta({
                  textAlign:
                    curAlign === "left"
                      ? "center"
                      : curAlign === "center"
                      ? "right"
                      : "left",
                })
              }
            >
              {curAlign === "left" ? (
                <AlignLeft className="w-4 h-4 stroke-[1.55]" />
              ) : curAlign === "center" ? (
                <AlignCenter className="w-4 h-4 stroke-[1.55]" />
              ) : (
                <AlignRight className="w-4 h-4 stroke-[1.55]" />
              )}
            </DockButton>
            <DockButton
              title={`Font: ${curFamily}`}
              onClick={() => onPatchSelectedMeta({ fontFamily: nextFamily })}
            >
              <span className="font-mono-tech text-[10.5px] uppercase px-1">
                {curFamily}
              </span>
            </DockButton>
            {renderSelectionCommonActions()}
          </>
        );
      }

      if (singleItem.kind === "note") {
        const curColor = singleMeta.noteColor ?? "butter";
        return (
          <>
            <div className="flex items-center gap-2 px-1.5">
              {NOTE_COLORS.map((c) => {
                const active = curColor === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    title={c.label}
                    onClick={() => onPatchSelectedMeta({ noteColor: c.id })}
                    className="w-6 h-6 rounded-full transition-transform hover:scale-110 cursor-pointer"
                    style={{
                      backgroundColor: c.swatch,
                      boxShadow: active
                        ? "0 0 0 2px var(--bg-elevated), 0 0 0 3.5px var(--accent)"
                        : "inset 0 0 0 1px var(--rule-strong)",
                    }}
                  />
                );
              })}
            </div>
            {renderSelectionCommonActions()}
          </>
        );
      }

      if (singleItem.kind === "draw" || singleItem.kind === "shape") {
        const isDraw = singleItem.kind === "draw";
        const isMarker = isDraw && singleMeta.drawTool === "marker";
        const sizes = isDraw
          ? isMarker
            ? MARKER_SIZES
            : PEN_SIZES
          : SHAPE_STROKE_SIZES;
        const curW = singleMeta.strokeWidth ?? (isDraw ? 4 : 2.5);
        const hasFill = Boolean(
          singleMeta.fillColor && singleMeta.fillColor !== "transparent"
        );
        return (
          <>
            <ColorSwatches
              value={singleMeta.strokeColor ?? "auto"}
              onChange={(c) =>
                onPatchSelectedMeta({
                  strokeColor: c,
                  ...(hasFill ? { fillColor: c === "auto" ? "var(--ink-primary)" : c } : {}),
                })
              }
            />
            {!isDraw && (
              <>
                <DockDivider />
                <DockButton
                  active={hasFill}
                  title={hasFill ? "Remove fill" : "Fill shape"}
                  onClick={() =>
                    onPatchSelectedMeta({
                      fillColor: hasFill
                        ? "transparent"
                        : singleMeta.strokeColor && singleMeta.strokeColor !== "auto"
                        ? singleMeta.strokeColor
                        : "var(--accent)",
                    })
                  }
                >
                  <PaintBucket className="w-4 h-4 stroke-[1.55]" />
                </DockButton>
              </>
            )}
            <DockDivider />
            <div className="flex items-center gap-1">
              {sizes.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  title={`${sz}px`}
                  onClick={() => onPatchSelectedMeta({ strokeWidth: sz })}
                  className="w-8 h-8 rounded-[4px] flex items-center justify-center font-mono-tech text-[11px] cursor-pointer"
                  style={{
                    backgroundColor: curW === sz ? "var(--bg-active)" : "transparent",
                    color: curW === sz ? "var(--accent)" : "var(--ink-muted)",
                  }}
                >
                  {sz}
                </button>
              ))}
            </div>
            {renderSelectionCommonActions()}
          </>
        );
      }

      // Image / Video / Audio / Link / File selected
      return (
        <>
          <span
            className="font-mono-tech text-[11px] px-2 uppercase"
            style={{ color: "var(--ink-muted)" }}
          >
            {singleItem.ext || singleItem.kind}
          </span>
          {renderSelectionCommonActions()}
        </>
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

      {/* Main Bottom Floating Toolbar */}
      <div
        className="pointer-events-auto flex items-center gap-1 px-2.5 py-2 rounded-[8px] border backdrop-blur-xl shadow-xl"
        style={{
          backgroundColor: "var(--bg-glass)",
          borderColor: "var(--rule-strong)",
        }}
      >
        {/* Navigation & Selection */}
        <DockButton
          size="lg"
          active={tool === "select"}
          title={`${t.moodboardToolSelect} (V)`}
          onClick={() => onSelectTool("select")}
        >
          <MousePointer2 className="w-[19px] h-[19px] stroke-[1.6]" />
        </DockButton>
        <DockButton
          size="lg"
          active={tool === "hand"}
          title={`${t.moodboardToolHand} (H / Space)`}
          onClick={() => onSelectTool("hand")}
        >
          <Hand className="w-[19px] h-[19px] stroke-[1.55]" />
        </DockButton>

        <DockDivider tall />

        {/* Creation Tools */}
        <DockButton
          size="lg"
          active={tool === "text"}
          title={`${t.moodboardToolText} (T)`}
          onClick={() => onSelectTool("text")}
        >
          <Type className="w-[19px] h-[19px] stroke-[1.6]" />
        </DockButton>
        <DockButton
          size="lg"
          active={tool === "note"}
          title={`${t.moodboardToolNote} (N)`}
          onClick={() => onSelectTool("note")}
        >
          <StickyNote className="w-[19px] h-[19px] stroke-[1.55]" />
        </DockButton>
        <DockButton
          size="lg"
          active={tool === "pen"}
          title={`${t.moodboardToolPen} (P)`}
          onClick={() => onSelectTool("pen")}
        >
          <PenTool className="w-[19px] h-[19px] stroke-[1.55]" />
        </DockButton>
        <DockButton
          size="lg"
          active={tool === "marker"}
          title={`${t.moodboardToolMarker} (M)`}
          onClick={() => onSelectTool("marker")}
        >
          <Highlighter className="w-[19px] h-[19px] stroke-[1.55]" />
        </DockButton>
        <DockButton
          size="lg"
          active={tool === "eraser"}
          title={`${t.moodboardToolEraser} (E)`}
          onClick={() => onSelectTool("eraser")}
        >
          <Eraser className="w-[19px] h-[19px] stroke-[1.55]" />
        </DockButton>
        <DockButton
          size="lg"
          active={tool === "shape"}
          title={`${t.moodboardToolShape} (S)`}
          onClick={() => onSelectTool("shape")}
        >
          <Shapes className="w-[19px] h-[19px] stroke-[1.55]" />
        </DockButton>
        <DockButton
          size="lg"
          title={t.moodboardUpload}
          onClick={onUpload}
        >
          <Upload className="w-[19px] h-[19px] stroke-[1.55]" />
        </DockButton>

        <DockDivider tall />

        {/* History */}
        <DockButton
          size="lg"
          disabled={!canUndo}
          title={
            undoLabel
              ? `${t.moodboardUndo}: ${undoLabel} (Ctrl+Z)`
              : `${t.moodboardUndo} (Ctrl+Z)`
          }
          onClick={onUndo}
        >
          <Undo2 className="w-[19px] h-[19px] stroke-[1.55]" />
        </DockButton>
        <DockButton
          size="lg"
          disabled={!canRedo}
          title={
            redoLabel
              ? `${t.moodboardRedo}: ${redoLabel} (Ctrl+Y)`
              : `${t.moodboardRedo} (Ctrl+Y)`
          }
          onClick={onRedo}
        >
          <Redo2 className="w-[19px] h-[19px] stroke-[1.55]" />
        </DockButton>

        <DockDivider tall />

        {/* Grid Snap */}
        <DockButton
          size="lg"
          active={snapToGrid}
          title={`${t.moodboardSnapGrid} (G)`}
          onClick={onToggleSnapToGrid}
        >
          {snapToGrid ? (
            <Magnet className="w-[19px] h-[19px] stroke-[1.6]" />
          ) : (
            <Grid2x2 className="w-[19px] h-[19px] stroke-[1.5]" />
          )}
        </DockButton>
      </div>
    </FloatingBottomDock>
  );
}
