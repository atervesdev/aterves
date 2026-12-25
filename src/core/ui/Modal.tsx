import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "./Button";
import { cn } from "./cn";

export type ModalSize = "sm" | "md" | "lg" | "xl" | "2xl";

export interface ModalProps {
  title: string;
  subtitle?: ReactNode;
  icon?: ReactNode;
  size?: ModalSize;
  overflowHidden?: boolean;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}

const MODAL_WIDTHS: Record<ModalSize, string> = {
  sm: "max-w-[380px]",
  md: "max-w-[440px]",
  lg: "max-w-[490px]",
  xl: "max-w-[540px]",
  "2xl": "max-w-[640px]",
};

export function Modal({
  title,
  subtitle,
  icon,
  size = "md",
  overflowHidden = false,
  onClose,
  children,
  className,
}: ModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (document.querySelector('[data-aterves-dropdown-open="true"]')) {
          return;
        }
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const hasExplicitMaxWidth = Boolean(className && /\bmax-w-/.test(className));

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/26"
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "aterves-modal w-full max-h-[90vh] flex flex-col border border-rule-strong bg-glass backdrop-blur-xl",
          !hasExplicitMaxWidth && MODAL_WIDTHS[size],
          overflowHidden ? "overflow-hidden" : "overflow-x-hidden",
          className
        )}
      >
        <div className="shrink-0 px-5 py-3.5 border-b border-rule flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2.5">
            {icon ? (
              <span className="self-center shrink-0">{icon}</span>
            ) : (
              <span
                className="jp-zine-slash w-2.5 h-[1px] shrink-0"
                style={{ backgroundColor: "var(--accent)", opacity: 0.7 }}
                aria-hidden="true"
              />
            )}
            <span className="aterves-title text-[11px] text-ink-primary shrink-0">
              {title}
            </span>
            {subtitle && (
              <span className="font-mono-tech text-[11px] text-ink-secondary truncate">
                {subtitle}
              </span>
            )}
          </div>
          <Button
            variant="icon"
            size="sm"
            onClick={onClose}
            aria-label="Close"
          >
            <X className="w-3.5 h-3.5 stroke-[1.3]" />
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
          {children}
        </div>
      </div>
    </div>
  );
}
