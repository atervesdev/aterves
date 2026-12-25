import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "./cn";

export interface DropdownOption<T extends string = string> {
  value: T;
  label: string;
  icon?: ReactNode;
  hint?: string;
  disabled?: boolean;
}

export interface DropdownProps<T extends string = string> {
  value: T;
  options: DropdownOption<T>[];
  onChange: (value: T) => void;
  icon?: ReactNode;
  prefix?: string;
  placeholder?: string;
  activeHighlight?: boolean;
  align?: "left" | "right";
  size?: "xs" | "sm" | "md" | "lg";
  variant?: "toolbar" | "field";
  fullWidth?: boolean;
  mono?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  title?: string;
  ariaLabel?: string;
  className?: string;
  triggerClassName?: string;
  menuClassName?: string;
}

const TOOLBAR_SIZES = {
  xs: "h-6 px-2 text-[10px]",
  sm: "h-[26px] px-2 text-[10.5px]",
  md: "h-[30px] px-2.5 text-[11.5px]",
  lg: "h-9 px-3 text-[12px]",
};

const FIELD_SIZES = {
  xs: "h-6 px-2 text-[10.5px]",
  sm: "h-7 px-2 text-[11px]",
  md: "h-8 px-2.5 text-[11.5px]",
  lg: "h-9 px-3 text-[12px]",
};

export function Dropdown<T extends string = string>({
  value,
  options,
  onChange,
  icon,
  prefix,
  placeholder,
  activeHighlight = false,
  align = "left",
  size,
  variant = "toolbar",
  fullWidth,
  mono = false,
  disabled = false,
  invalid = false,
  title,
  ariaLabel,
  className,
  triggerClassName,
  menuClassName,
}: DropdownProps<T>) {
  const isField = variant === "field";
  const resolvedSize = size ?? (isField ? "md" : "sm");
  const isFullWidth = fullWidth ?? isField;

  const [open, setOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(-1);
  const [menuStyle, setMenuStyle] = useState<CSSProperties | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const selectedIndex = options.findIndex((opt) => opt.value === value);
  const selectedOption =
    selectedIndex >= 0
      ? options[selectedIndex]
      : placeholder
      ? undefined
      : options[0];

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gap = 4;
    const pad = 8;

    const minW = Math.min(
      vw - pad * 2,
      Math.max(rect.width, isFullWidth ? rect.width : 168)
    );
    const maxW = Math.min(vw - pad * 2, Math.max(minW, 340));

    const spaceBelow = vh - rect.bottom - gap - pad;
    const spaceAbove = rect.top - gap - pad;
    const estimatedHeight = Math.min(248, Math.max(40, options.length * 30 + 10));
    const openUp = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;
    const maxHeight = Math.max(
      110,
      Math.min(260, openUp ? spaceAbove : spaceBelow)
    );

    const style: CSSProperties = {
      position: "fixed",
      minWidth: `${minW}px`,
      maxWidth: `${maxW}px`,
      maxHeight: `${maxHeight}px`,
      zIndex: 9999,
      backgroundColor: "var(--bg-elevated)",
      borderColor: "var(--rule-strong)",
      boxShadow: "0 12px 30px rgba(0,0,0,0.24)",
    };

    if (openUp) {
      style.bottom = `${Math.max(pad, vh - rect.top + gap)}px`;
    } else {
      style.top = `${Math.min(vh - pad - 40, rect.bottom + gap)}px`;
    }

    if (align === "right") {
      const rightOffset = Math.max(pad, vw - rect.right);
      if (vw - rightOffset - minW < pad) {
        style.left = `${pad}px`;
      } else {
        style.right = `${rightOffset}px`;
      }
    } else {
      const maxLeft = Math.max(pad, vw - pad - minW);
      style.left = `${Math.max(pad, Math.min(rect.left, maxLeft))}px`;
    }

    setMenuStyle(style);
  }, [align, isFullWidth, options.length]);

  useLayoutEffect(() => {
    if (!open) {
      setMenuStyle(null);
      return;
    }
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const initialIdx =
      selectedIndex >= 0 && !options[selectedIndex]?.disabled
        ? selectedIndex
        : options.findIndex((o) => !o.disabled);
    setHighlightedIdx(initialIdx);

    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        !rootRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (options.length === 0) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        setHighlightedIdx((prev) => {
          for (let step = 1; step <= options.length; step++) {
            const next = (prev + step + options.length) % options.length;
            if (!options[next]?.disabled) return next;
          }
          return prev;
        });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        setHighlightedIdx((prev) => {
          for (let step = 1; step <= options.length; step++) {
            const next = (prev - step + options.length) % options.length;
            if (!options[next]?.disabled) return next;
          }
          return prev;
        });
      } else if (e.key === "Home") {
        e.preventDefault();
        e.stopPropagation();
        const first = options.findIndex((o) => !o.disabled);
        if (first >= 0) setHighlightedIdx(first);
      } else if (e.key === "End") {
        e.preventDefault();
        e.stopPropagation();
        for (let i = options.length - 1; i >= 0; i--) {
          if (!options[i]?.disabled) {
            setHighlightedIdx(i);
            break;
          }
        }
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        e.stopPropagation();
        setHighlightedIdx((curr) => {
          const picked = options[curr];
          if (picked && !picked.disabled) {
            onChange(picked.value);
            setOpen(false);
            triggerRef.current?.focus();
          }
          return curr;
        });
      }
    };

    const onScrollOrResize = (e: Event) => {
      if (e.type === "scroll" && menuRef.current?.contains(e.target as Node)) {
        return;
      }
      updatePosition();
    };

    window.addEventListener("mousedown", onMouseDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    return () => {
      window.removeEventListener("mousedown", onMouseDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
    };
  }, [open, options, selectedIndex, onChange, updatePosition]);

  useEffect(() => {
    if (!open || highlightedIdx < 0) return;
    const el = menuRef.current?.querySelector<HTMLButtonElement>(
      `[data-option-idx="${highlightedIdx}"]`
    );
    el?.scrollIntoView({ block: "nearest" });
  }, [open, highlightedIdx]);

  const borderColor = invalid
    ? "var(--accent)"
    : open || activeHighlight
    ? "var(--rule-strong)"
    : isField
    ? "var(--rule-strong)"
    : "var(--rule)";

  const backgroundColor = open
    ? "var(--bg-active)"
    : isField
    ? "var(--bg-elevated)"
    : "var(--bg-surface)";

  return (
    <div
      ref={rootRef}
      className={cn(
        "relative min-w-0",
        isFullWidth ? "block w-full" : "inline-block shrink-0",
        className
      )}
    >
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        title={title}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          if (disabled) return;
          setOpen((v) => !v);
        }}
        className={cn(
          isField ? "aterves-input" : "aterves-control",
          "border flex items-center gap-1.5 transition-colors duration-100 cursor-pointer select-none outline-none disabled:opacity-45 disabled:cursor-not-allowed",
          isFullWidth ? "w-full justify-between" : "justify-start",
          isField ? FIELD_SIZES[resolvedSize] : TOOLBAR_SIZES[resolvedSize],
          triggerClassName
        )}
        style={{
          backgroundColor,
          borderColor,
          color: activeHighlight ? "var(--accent)" : "var(--ink-secondary)",
        }}
      >
        <span className="flex items-center gap-1.5 min-w-0 flex-1">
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
              className="font-mono-tech text-[9.5px] tracking-[0.08em] uppercase shrink-0"
              style={{ color: "var(--ink-faint)" }}
            >
              {prefix}
            </span>
          )}
          <span
            className={cn(
              "truncate text-left",
              isField
                ? mono
                  ? "font-mono-tech"
                  : "font-light"
                : "font-mono-tech text-[10px] tracking-[0.04em]",
              !isFullWidth && "max-w-[160px]"
            )}
            style={{
              color: !selectedOption
                ? "var(--ink-faint)"
                : activeHighlight
                ? "var(--accent)"
                : "var(--ink-primary)",
            }}
          >
            {selectedOption?.label ?? placeholder ?? "Select…"}
          </span>
        </span>
        <ChevronDown
          className="w-3 h-3 stroke-[1.4] shrink-0 transition-transform duration-150"
          style={{
            color: "var(--ink-faint)",
            transform: open ? "rotate(180deg)" : "rotate(0deg)",
          }}
        />
      </button>

      {open &&
        menuStyle &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            data-aterves-dropdown-open="true"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className={cn(
              "aterves-modal py-1 border backdrop-blur-xl overflow-y-auto overflow-x-hidden",
              menuClassName
            )}
            style={menuStyle}
          >
            {options.length === 0 ? (
              <div
                className="px-2.5 py-2 text-[11px] font-light"
                style={{ color: "var(--ink-muted)" }}
              >
                {placeholder ?? "No options"}
              </div>
            ) : (
              options.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightedIdx;
                return (
                  <button
                    key={`${opt.value}-${idx}`}
                    data-option-idx={idx}
                    type="button"
                    role="option"
                    disabled={opt.disabled}
                    aria-selected={isSelected}
                    onMouseEnter={() => setHighlightedIdx(idx)}
                    onClick={() => {
                      if (opt.disabled) return;
                      onChange(opt.value);
                      setOpen(false);
                      triggerRef.current?.focus();
                    }}
                    className="w-full px-2.5 min-h-[30px] py-1 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    style={{
                      backgroundColor: isSelected
                        ? "var(--bg-active)"
                        : isHighlighted
                        ? "var(--bg-hover)"
                        : "transparent",
                      color: isSelected
                        ? "var(--ink-primary)"
                        : "var(--ink-secondary)",
                    }}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {opt.icon && (
                        <span
                          className="shrink-0 flex items-center"
                          style={{
                            color: isSelected
                              ? "var(--accent)"
                              : "var(--ink-faint)",
                          }}
                        >
                          {opt.icon}
                        </span>
                      )}
                      <span
                        className={cn(
                          "text-[11.5px] truncate",
                          mono && "font-mono-tech"
                        )}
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
              })
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
