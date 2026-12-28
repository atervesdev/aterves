import {
  Eraser,
  Grid2x2,
  Hand,
  Highlighter,
  Magnet,
  MousePointer2,
  PenTool,
  Redo2,
  Shapes,
  StickyNote,
  Type,
  Undo2,
  Upload,
} from "lucide-react";
import type { Dictionary } from "../../../core/i18n";
import type { MoodboardTool } from "../types";
import { DockButton, DockDivider } from "./ToolbarPrimitives";

interface ToolSelectorGroupProps {
  t: Dictionary;
  tool: MoodboardTool;
  onSelectTool: (tool: MoodboardTool) => void;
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

export function ToolSelectorGroup({
  t,
  tool,
  onSelectTool,
  canUndo,
  canRedo,
  undoLabel,
  redoLabel,
  onUndo,
  onRedo,
  snapToGrid,
  onToggleSnapToGrid,
  onUpload,
}: ToolSelectorGroupProps) {
  return (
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
      <DockButton size="lg" title={t.moodboardUpload} onClick={onUpload}>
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
  );
}
