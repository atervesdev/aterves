import type { ReactNode } from "react";
import { cn } from "../../ui";

export interface SettingsSubTabItem<T extends string = string> {
  id: T;
  label: string;
  count?: number | string;
}

interface SettingsSubTabsProps<T extends string> {
  tabs: SettingsSubTabItem<T>[];
  activeTab: T;
  onChange: (tab: T) => void;
  rightSlot?: ReactNode;
  className?: string;
}

export function SettingsSubTabs<T extends string>({
  tabs,
  activeTab,
  onChange,
  rightSlot,
  className,
}: SettingsSubTabsProps<T>) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-4 border-b mb-5",
        className
      )}
      style={{ borderColor: "var(--rule)" }}
    >
      <div
        role="tablist"
        className="flex items-center gap-1 overflow-x-auto no-scrollbar -mb-px"
      >
        {tabs.map((tab) => {
          const active = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(tab.id)}
              className="relative px-2.5 pb-2.5 pt-1 text-[12px] whitespace-nowrap flex items-center gap-1.5 transition-colors cursor-pointer"
              style={{
                color: active ? "var(--ink-primary)" : "var(--ink-muted)",
                fontWeight: active ? 450 : 350,
              }}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span
                  className="font-mono-tech text-[9.5px] px-1.5 py-[0.5px] rounded-full"
                  style={{
                    backgroundColor: active
                      ? "var(--accent-soft)"
                      : "var(--bg-surface)",
                    color: active ? "var(--accent)" : "var(--ink-faint)",
                  }}
                >
                  {tab.count}
                </span>
              )}
              {active && (
                <span
                  className="absolute left-2 right-2 bottom-0 h-[2px] rounded-full"
                  style={{ backgroundColor: "var(--accent)" }}
                />
              )}
            </button>
          );
        })}
      </div>

      {rightSlot && <div className="pb-2 shrink-0">{rightSlot}</div>}
    </div>
  );
}

interface SettingSectionProps {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  footer?: ReactNode;
  padded?: boolean;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}

export function SettingSection({
  title,
  description,
  action,
  footer,
  padded = false,
  className,
  bodyClassName,
  children,
}: SettingSectionProps) {
  return (
    <section className={cn("space-y-2", className)}>
      {(title || description || action) && (
        <div className="flex items-end justify-between gap-4 px-0.5">
          <div className="min-w-0">
            {title && (
              <h2
                className="text-[11px] font-medium tracking-[0.08em] uppercase"
                style={{ color: "var(--ink-muted)" }}
              >
                {title}
              </h2>
            )}
            {description && (
              <p
                className="text-[11.5px] font-light mt-0.5 leading-relaxed"
                style={{ color: "var(--ink-muted)" }}
              >
                {description}
              </p>
            )}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}

      <div
        className="border"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
          borderRadius: "var(--ui-card-radius, 2px)",
        }}
      >
        <div
          className={cn(
            padded ? "p-4" : "divide-y divide-[var(--rule)]",
            bodyClassName
          )}
        >
          {children}
        </div>
        {footer && (
          <div
            className="px-4 py-2.5 border-t text-[11px] font-light"
            style={{
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-canvas)",
              color: "var(--ink-faint)",
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </section>
  );
}

interface SettingRowProps {
  label: ReactNode;
  description?: ReactNode;
  control?: ReactNode;
  children?: ReactNode;
  vertical?: boolean;
  htmlFor?: string;
  className?: string;
}

export function SettingRow({
  label,
  description,
  control,
  children,
  vertical = false,
  htmlFor,
  className,
}: SettingRowProps) {
  const labelEl = htmlFor ? (
    <label
      htmlFor={htmlFor}
      className="block text-[12.5px] font-normal leading-snug cursor-pointer"
      style={{ color: "var(--ink-primary)" }}
    >
      {label}
    </label>
  ) : (
    <div
      className="text-[12.5px] font-normal leading-snug"
      style={{ color: "var(--ink-primary)" }}
    >
      {label}
    </div>
  );

  if (vertical) {
    return (
      <div className={cn("px-4 py-3.5 space-y-2.5", className)}>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            {labelEl}
            {description && (
              <div
                className="text-[11px] font-light mt-0.5 leading-relaxed"
                style={{ color: "var(--ink-muted)" }}
              >
                {description}
              </div>
            )}
          </div>
          {control && <div className="shrink-0">{control}</div>}
        </div>
        {children}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "px-4 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 sm:gap-6",
        className
      )}
    >
      <div className="min-w-0 flex-1">
        {labelEl}
        {description && (
          <div
            className="text-[11px] font-light mt-0.5 leading-relaxed"
            style={{ color: "var(--ink-muted)" }}
          >
            {description}
          </div>
        )}
      </div>
      {control && (
        <div className="shrink-0 flex items-center gap-2">{control}</div>
      )}
      {children}
    </div>
  );
}

interface SettingSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  ariaLabel: string;
  className?: string;
}

export function SettingSwitch({
  checked,
  onChange,
  disabled = false,
  ariaLabel,
  className,
}: SettingSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) onChange(!checked);
      }}
      className={cn(
        "relative inline-flex items-center w-8 h-[18px] rounded-full border transition-colors shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed",
        className
      )}
      style={{
        borderColor: checked ? "var(--accent)" : "var(--rule-strong)",
        backgroundColor: checked ? "var(--accent)" : "var(--bg-elevated)",
      }}
    >
      <span
        className="inline-block w-3 h-3 rounded-full transition-transform duration-150"
        style={{
          backgroundColor: checked ? "var(--accent-ink)" : "var(--ink-muted)",
          transform: checked ? "translateX(15px)" : "translateX(2px)",
        }}
      />
    </button>
  );
}

export interface SettingSegmentOption<T extends string | number> {
  value: T;
  label: ReactNode;
  title?: string;
  disabled?: boolean;
  accentWhenActive?: boolean;
}

interface SettingSegmentProps<T extends string | number> {
  value: T;
  onChange: (next: T) => void;
  options: SettingSegmentOption<T>[];
  size?: "xs" | "sm";
  mono?: boolean;
  disabled?: boolean;
  className?: string;
}

export function SettingSegment<T extends string | number>({
  value,
  onChange,
  options,
  size = "sm",
  mono = false,
  disabled = false,
  className,
}: SettingSegmentProps<T>) {
  const btnHeight = size === "xs" ? "h-6 px-2 text-[10.5px]" : "h-7 px-2.5 text-[11.5px]";

  return (
    <div
      className={cn(
        "inline-flex items-center p-[2px] border select-none",
        className
      )}
      style={{
        borderColor: "var(--rule)",
        backgroundColor: "var(--bg-canvas)",
        borderRadius: "var(--ui-radius, 2px)",
      }}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        const isDisabled = disabled || opt.disabled;
        const useAccent = active && opt.accentWhenActive;
        return (
          <button
            key={String(opt.value)}
            type="button"
            disabled={isDisabled}
            title={opt.title}
            onClick={() => onChange(opt.value)}
            className={cn(
              btnHeight,
              "inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap",
              mono && "font-mono-tech"
            )}
            style={{
              borderRadius: "var(--ui-radius, 2px)",
              backgroundColor: useAccent
                ? "var(--accent)"
                : active
                ? "var(--bg-elevated)"
                : "transparent",
              color: useAccent
                ? "var(--accent-ink)"
                : active
                ? "var(--ink-primary)"
                : "var(--ink-muted)",
              fontWeight: active ? 450 : 350,
              boxShadow:
                active && !useAccent
                  ? "inset 0 0 0 1px var(--rule-strong)"
                  : "none",
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

interface StatusDotProps {
  tone: "ok" | "warn" | "accent" | "muted";
  label?: ReactNode;
  className?: string;
}

export function StatusDot({ tone, label, className }: StatusDotProps) {
  const dotColor =
    tone === "ok"
      ? "var(--syn-string, var(--accent))"
      : tone === "warn" || tone === "accent"
      ? "var(--accent)"
      : "var(--ink-faint)";

  const textColor =
    tone === "warn"
      ? "var(--accent)"
      : tone === "ok"
      ? "var(--ink-secondary)"
      : "var(--ink-muted)";

  return (
    <span
      className={cn("inline-flex items-center gap-1.5 text-[11px] font-light", className)}
      style={{ color: textColor }}
    >
      <span
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: dotColor }}
      />
      {label && <span>{label}</span>}
    </span>
  );
}
