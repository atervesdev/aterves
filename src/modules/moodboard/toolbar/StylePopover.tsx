import type { ReactNode } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowUpRight,
  Bold,
  Circle,
  Italic,
  Minus,
  PaintBucket,
  Plus,
  Square,
} from "lucide-react";
import type { Dictionary } from "../../../core/i18n";
import type { MoodboardItem } from "../../../core/types";
import {
  MARKER_SIZES,
  PEN_SIZES,
  SHAPE_STROKE_SIZES,
  TEXT_FONT_SIZES,
  type MoodboardItemMeta,
  type MoodboardTool,
  type ShapeKind,
  type TextAlign,
  type TextFontFamily,
} from "../types";
import {
  SelectionCommonActions,
  type SelectionCommonActionsProps,
} from "./LayerAlignPopover";
import {
  ColorSwatches,
  DockButton,
  DockDivider,
  NoteColorSwatches,
} from "./ToolbarPrimitives";

function stepFontSize(current: number, direction: "down" | "up"): number {
  if (direction === "down") {
    const idx = TEXT_FONT_SIZES.findIndex((s) => s >= current);
    return TEXT_FONT_SIZES[
      Math.max(0, (idx === -1 ? TEXT_FONT_SIZES.length - 1 : idx) - 1)
    ];
  }
  const idx = TEXT_FONT_SIZES.findIndex((s) => s > current);
  return TEXT_FONT_SIZES[idx === -1 ? TEXT_FONT_SIZES.length - 1 : idx];
}

export interface ToolStylePopoverProps {
  t: Dictionary;
  tool: MoodboardTool;
  onSelectTool: (tool: MoodboardTool) => void;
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
}

export function renderToolStyleBar(props: ToolStylePopoverProps): ReactNode {
  const { t, tool } = props;

  if (tool === "pen" || tool === "marker") {
    const isMarker = tool === "marker";
    const activeColor = isMarker ? props.markerColor : props.penColor;
    const setColor = isMarker
      ? props.onMarkerColorChange
      : props.onPenColorChange;
    const activeSize = isMarker ? props.markerSize : props.penSize;
    const setSize = isMarker ? props.onMarkerSizeChange : props.onPenSizeChange;
    const sizes = isMarker ? MARKER_SIZES : PEN_SIZES;

    return (
      <>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => props.onSelectTool("pen")}
            className="h-8 px-3 rounded-[4px] text-[11.5px] font-mono-tech cursor-pointer transition-colors"
            style={
              !isMarker
                ? {
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-ink)",
                  }
                : { color: "var(--ink-muted)" }
            }
          >
            {t.moodboardToolPen}
          </button>
          <button
            type="button"
            onClick={() => props.onSelectTool("marker")}
            className="h-8 px-3 rounded-[4px] text-[11.5px] font-mono-tech cursor-pointer transition-colors"
            style={
              isMarker
                ? {
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-ink)",
                  }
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
                      activeColor === "auto"
                        ? "var(--ink-primary)"
                        : activeColor,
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

  if (tool === "shape") {
    const shapes: { kind: ShapeKind; label: string; icon: ReactNode }[] = [
      {
        kind: "rect",
        label: "Rectangle",
        icon: <Square className="w-4 h-4 stroke-[1.6]" />,
      },
      {
        kind: "ellipse",
        label: "Ellipse",
        icon: <Circle className="w-4 h-4 stroke-[1.6]" />,
      },
      {
        kind: "arrow",
        label: "Arrow",
        icon: <ArrowUpRight className="w-4 h-4 stroke-[1.6]" />,
      },
      {
        kind: "line",
        label: "Line",
        icon: <Minus className="w-4 h-4 stroke-[1.6]" />,
      },
    ];
    return (
      <>
        <div className="flex items-center gap-0.5">
          {shapes.map((s) => (
            <DockButton
              key={s.kind}
              active={props.shapeKind === s.kind}
              title={s.label}
              onClick={() => props.onShapeKindChange(s.kind)}
            >
              {s.icon}
            </DockButton>
          ))}
        </div>
        <DockDivider />
        <ColorSwatches
          value={props.shapeColor}
          onChange={props.onShapeColorChange}
        />
        <DockDivider />
        <DockButton
          active={props.shapeFilled}
          title={props.shapeFilled ? "Filled" : "Outline only"}
          onClick={() => props.onShapeFilledChange(!props.shapeFilled)}
        >
          <PaintBucket className="w-4 h-4 stroke-[1.55]" />
        </DockButton>
        <div className="flex items-center gap-1">
          {SHAPE_STROKE_SIZES.map((sz) => (
            <button
              key={sz}
              type="button"
              title={`${sz}px`}
              onClick={() => props.onShapeStrokeWidthChange(sz)}
              className="w-8 h-8 rounded-[4px] flex items-center justify-center font-mono-tech text-[11px] cursor-pointer"
              style={{
                backgroundColor:
                  props.shapeStrokeWidth === sz
                    ? "var(--bg-active)"
                    : "transparent",
                color:
                  props.shapeStrokeWidth === sz
                    ? "var(--accent)"
                    : "var(--ink-muted)",
              }}
            >
              {sz}
            </button>
          ))}
        </div>
      </>
    );
  }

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
        <ColorSwatches
          value={props.textColor}
          onChange={props.onTextColorChange}
        />
        <DockDivider />
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              props.onTextSizeChange(stepFontSize(props.textSize, "down"))
            }
            className="w-8 h-8 rounded-[4px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span
            className="font-mono-tech text-[11.5px] min-w-[36px] text-center"
            style={{ color: "var(--ink-primary)" }}
          >
            {props.textSize}px
          </span>
          <button
            type="button"
            onClick={() =>
              props.onTextSizeChange(stepFontSize(props.textSize, "up"))
            }
            className="w-8 h-8 rounded-[4px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      </>
    );
  }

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
        <NoteColorSwatches
          activeId={props.noteColor}
          onSelect={props.onNoteColorChange}
        />
      </>
    );
  }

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

  return null;
}

interface SingleItemStylePopoverProps extends SelectionCommonActionsProps {
  item: MoodboardItem;
  meta: MoodboardItemMeta;
  onPatchSelectedMeta: (patch: Partial<MoodboardItemMeta>) => void;
}

export function StylePopover({
  item,
  meta,
  onPatchSelectedMeta,
  ...commonProps
}: SingleItemStylePopoverProps) {
  if (item.kind === "text") {
    const curSize = meta.fontSize ?? 18;
    const curWeight = meta.fontWeight ?? "normal";
    const curStyle = meta.fontStyle ?? "normal";
    const curAlign: TextAlign = meta.textAlign ?? "left";
    const curFamily: TextFontFamily = meta.fontFamily ?? "sans";
    const nextFamily: TextFontFamily =
      curFamily === "sans"
        ? "display"
        : curFamily === "display"
        ? "mono"
        : "sans";

    return (
      <>
        <ColorSwatches
          value={meta.textColor ?? "auto"}
          onChange={(c) => onPatchSelectedMeta({ textColor: c })}
        />
        <DockDivider />
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            title="Smaller text"
            onClick={() =>
              onPatchSelectedMeta({ fontSize: stepFontSize(curSize, "down") })
            }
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
            onClick={() =>
              onPatchSelectedMeta({ fontSize: stepFontSize(curSize, "up") })
            }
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
        <SelectionCommonActions {...commonProps} />
      </>
    );
  }

  if (item.kind === "note") {
    return (
      <>
        <NoteColorSwatches
          activeId={meta.noteColor ?? "butter"}
          onSelect={(c) => onPatchSelectedMeta({ noteColor: c })}
        />
        <SelectionCommonActions {...commonProps} />
      </>
    );
  }

  if (item.kind === "draw" || item.kind === "shape") {
    const isDraw = item.kind === "draw";
    const isMarker = isDraw && meta.drawTool === "marker";
    const sizes = isDraw
      ? isMarker
        ? MARKER_SIZES
        : PEN_SIZES
      : SHAPE_STROKE_SIZES;
    const curW = meta.strokeWidth ?? (isDraw ? 4 : 2.5);
    const hasFill = Boolean(meta.fillColor && meta.fillColor !== "transparent");

    return (
      <>
        <ColorSwatches
          value={meta.strokeColor ?? "auto"}
          onChange={(c) =>
            onPatchSelectedMeta({
              strokeColor: c,
              ...(hasFill
                ? { fillColor: c === "auto" ? "var(--ink-primary)" : c }
                : {}),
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
                    : meta.strokeColor && meta.strokeColor !== "auto"
                    ? meta.strokeColor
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
        <SelectionCommonActions {...commonProps} />
      </>
    );
  }

  return (
    <>
      <span
        className="font-mono-tech text-[11px] px-2 uppercase"
        style={{ color: "var(--ink-muted)" }}
      >
        {item.ext || item.kind}
      </span>
      <SelectionCommonActions {...commonProps} />
    </>
  );
}
