import {
  forwardRef,
  type CSSProperties,
  type InputHTMLAttributes,
} from "react";
import { cn } from "./cn";

export interface SliderProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "size"> {
  size?: "sm" | "md";
}

export const Slider = forwardRef<HTMLInputElement, SliderProps>(function Slider(
  {
    size = "sm",
    min = 0,
    max = 100,
    value,
    defaultValue,
    disabled = false,
    className,
    style,
    ...rest
  },
  ref
) {
  const numMin = Number(min);
  const numMax = Number(max);
  const rawVal = value !== undefined ? Number(value) : Number(defaultValue ?? numMin);
  const clamped = Number.isFinite(rawVal)
    ? Math.min(numMax, Math.max(numMin, rawVal))
    : numMin;
  const pct =
    numMax > numMin
      ? Math.min(100, Math.max(0, ((clamped - numMin) / (numMax - numMin)) * 100))
      : 0;

  return (
    <input
      ref={ref}
      type="range"
      min={min}
      max={max}
      value={value}
      defaultValue={defaultValue}
      disabled={disabled}
      className={cn(
        "aterves-slider w-full min-w-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed",
        size === "md" && "aterves-slider-md",
        className
      )}
      style={
        {
          "--slider-pct": `${pct}%`,
          ...style,
        } as CSSProperties
      }
      {...rest}
    />
  );
});
