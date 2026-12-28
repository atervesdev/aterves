import type { ReactNode } from "react";
import { NOTE_COLORS } from "../../notes/colors";
import { MOODBOARD_COLOR_SWATCHES } from "../types";

export function DockDivider({ tall = false }: { tall?: boolean }) {
  return (
    <div
      className={`${tall ? "h-6" : "h-5"} w-[1px] mx-1 shrink-0`}
      style={{ backgroundColor: "var(--rule-strong)" }}
    />
  );
}

export function DockButton({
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

export function ColorSwatches({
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

export function NoteColorSwatches({
  activeId,
  compact = false,
  onSelect,
}: {
  activeId?: string;
  compact?: boolean;
  onSelect: (colorId: string) => void;
}) {
  return (
    <div
      className={
        compact
          ? "flex items-center gap-1.5 px-1"
          : "flex items-center gap-2 px-1"
      }
    >
      {NOTE_COLORS.map((c) => {
        const active = activeId !== undefined && activeId === c.id;
        return (
          <button
            key={c.id}
            type="button"
            title={c.label}
            onClick={() => onSelect(c.id)}
            className={`${
              compact ? "w-5 h-5" : "w-6 h-6"
            } rounded-full transition-transform hover:scale-110 cursor-pointer`}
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
  );
}
