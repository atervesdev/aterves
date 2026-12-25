import {
  forwardRef,
  useEffect,
  useRef,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import { Check, Minus } from "lucide-react";
import { cn } from "./cn";

export interface CheckboxProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "size"> {
  size?: "sm" | "md";
  label?: ReactNode;
  description?: ReactNode;
  indeterminate?: boolean;
  boxClassName?: string;
}

const BOX_SIZES = {
  sm: "w-3.5 h-3.5",
  md: "w-4 h-4",
};

const ICON_SIZES = {
  sm: "w-2.5 h-2.5",
  md: "w-3 h-3",
};

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  function Checkbox(
    {
      size = "sm",
      label,
      description,
      indeterminate = false,
      checked = false,
      disabled = false,
      className,
      boxClassName,
      ...rest
    },
    ref
  ) {
    const innerRef = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
      if (innerRef.current) {
        innerRef.current.indeterminate = indeterminate;
      }
    }, [indeterminate]);

    const active = Boolean(checked || indeterminate);

    return (
      <label
        className={cn(
          "inline-flex items-center gap-2 select-none",
          disabled ? "opacity-45 cursor-not-allowed" : "cursor-pointer",
          className
        )}
      >
        <span className="relative inline-flex items-center justify-center shrink-0">
          <input
            ref={(node) => {
              innerRef.current = node;
              if (typeof ref === "function") ref(node);
              else if (ref) ref.current = node;
            }}
            type="checkbox"
            checked={checked}
            disabled={disabled}
            className="sr-only peer"
            {...rest}
          />
          <span
            aria-hidden="true"
            className={cn(
              "aterves-checkbox inline-flex items-center justify-center border transition-colors duration-100",
              "peer-focus-visible:outline peer-focus-visible:outline-1 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--accent)]",
              BOX_SIZES[size],
              active
                ? "bg-accent border-accent text-accent-ink"
                : "bg-elevated border-rule-strong text-transparent hover:border-ink-muted",
              boxClassName
            )}
            data-checked={active ? "true" : "false"}
          >
            {indeterminate ? (
              <Minus className={cn(ICON_SIZES[size], "stroke-[2.5]")} />
            ) : checked ? (
              <Check className={cn(ICON_SIZES[size], "stroke-[2.5]")} />
            ) : null}
          </span>
        </span>
        {(label || description) && (
          <span className="min-w-0 flex flex-col">
            {label && <span className="leading-snug">{label}</span>}
            {description && (
              <span
                className="text-[10.5px] font-light leading-snug"
                style={{ color: "var(--ink-muted)" }}
              >
                {description}
              </span>
            )}
          </span>
        )}
      </label>
    );
  }
);
