import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "./cn";

export interface DropdownOption<T extends string = string> {
  value: T;
  label: string;
  icon?: ReactNode;
  hint?: string;
}

export interface DropdownProps<T extends string = string> {
  value: T;
  options: DropdownOption<T>[];
  onChange: (value: T) => void;
  icon?: ReactNode;
  prefix?: string;
  activeHighlight?: boolean;
  align?: "left" | "right";
  size?: "sm" | "md";
  ariaLabel?: string;
  className?: string;
}

export function Dropdown<T extends string = string>({
  value,
  options,
  onChange,
  icon,
  prefix,
  activeHighlight = false,
  align = "left",
  size = "sm",
  ariaLabel,
  className,
}: DropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find((opt) => opt.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={cn("relative inline-block shrink-0", className)}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "atelier-control border flex items-center gap-1.5 transition-colors duration-100 cursor-pointer select-none",
          size === "sm" ? "h-[26px] px-2 text-[10.5px]" : "h-[30px] px-2.5 text-[11.5px]"
        )}
        style={{
          backgroundColor: open ? "var(--bg-active)" : "var(--bg-surface)",
          borderColor: open || activeHighlight ? "var(--rule-strong)" : "var(--rule)",
          color: activeHighlight ? "var(--accent)" : "var(--ink-secondary)",
        }}
      >
        {(icon ?? selectedOption?.icon) && (
          <span
            className="shrink-0 flex items-center"
            style={{
              color: activeHighlight ? "var(--accent)" : "var(--ink-faint)",
            }}
          >
            {icon ?? selectedOption?.icon}
          </span>
        )}
        {prefix && (
          <span
            className="font-mono-tech text-[9.5px] tracking-[0.08em] uppercase"
            style={{ color: "var(--ink-faint)" }}
          >
            {prefix}
          </span>
        )}
        <span
          className="font-mono-tech text-[10px] tracking-[0.04em] truncate max-w-[120px]"
          style={{
            color: activeHighlight ? "var(--accent)" : "var(--ink-primary)",
          }}
        >
          {selectedOption?.label}
        </span>
        <ChevronDown
          className="w-3 h-3 stroke-[1.4] shrink-0 transition-transform duration-150"
          style={{
            color: "var(--ink-faint)",
            transform: open ? "rotate(180deg)" : "rotate(0deg)",
          }}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className={cn(
            "atelier-modal absolute top-[calc(100%+4px)] z-50 min-w-[168px] py-1 border backdrop-blur-xl",
            align === "right" ? "right-0" : "left-0"
          )}
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--rule-strong)",
            boxShadow: "0 10px 28px rgba(0,0,0,0.22)",
          }}
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className="w-full px-2.5 h-[30px] flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                style={{
                  backgroundColor: isSelected ? "var(--bg-active)" : "transparent",
                  color: isSelected ? "var(--ink-primary)" : "var(--ink-secondary)",
                }}
              >
                <span className="flex items-center gap-2 min-w-0">
                  {opt.icon && (
                    <span
                      className="shrink-0 flex items-center"
                      style={{
                        color: isSelected ? "var(--accent)" : "var(--ink-faint)",
                      }}
                    >
                      {opt.icon}
                    </span>
                  )}
                  <span
                    className="text-[11.5px] truncate"
                    style={{ fontWeight: isSelected ? 400 : 300 }}
                  >
                    {opt.label}
                  </span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  {opt.hint && (
                    <span
                      className="font-mono-tech text-[9.5px]"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      {opt.hint}
                    </span>
                  )}
                  {isSelected && (
                    <Check
                      className="w-3 h-3 stroke-[1.6]"
                      style={{ color: "var(--accent)" }}
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
