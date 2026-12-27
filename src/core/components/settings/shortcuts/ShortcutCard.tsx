import { SettingSection } from "../SettingsPrimitives";
import type { ShortcutCategory } from "./shortcutsData";

export function KeyCombo({ combo }: { combo: string }) {
  // Split chords like "Ctrl + Shift + F" or "Ctrl + C / X" into crisp individual keycaps.
  const tokens = combo.split(/\s+/).filter(Boolean);
  return (
    <span className="inline-flex items-center gap-[3px] shrink-0 whitespace-nowrap">
      {tokens.map((token, idx) => {
        if (token === "+" || token === "/") {
          return (
            <span
              key={idx}
              className="font-mono-tech text-[9.5px] px-[1px] select-none"
              style={{ color: "var(--ink-faint)" }}
            >
              {token}
            </span>
          );
        }
        return (
          <kbd
            key={idx}
            className="font-mono-tech text-[10px] leading-none min-w-[20px] px-1.5 py-[3px] border text-center"
            style={{
              borderRadius: "var(--ui-radius, 2px)",
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-canvas)",
              color: "var(--ink-primary)",
              boxShadow: "0 1px 0 var(--rule-strong)",
            }}
          >
            {token}
          </kbd>
        );
      })}
    </span>
  );
}

export function ShortcutCard({
  category,
  compact = false,
}: {
  category: ShortcutCategory;
  compact?: boolean;
}) {
  return (
    <SettingSection title={category.title}>
      {category.items.map((row) => (
        <div
          key={row.keys}
          className={
            compact
              ? "px-3.5 py-[5px] flex items-center justify-between gap-2.5"
              : "px-4 py-2.5 flex items-center justify-between gap-4"
          }
        >
          <span
            className={
              compact
                ? "text-[11.5px] font-light leading-snug truncate"
                : "text-[12.5px] font-light leading-snug"
            }
            style={{ color: "var(--ink-secondary)" }}
          >
            {row.action}
          </span>
          <KeyCombo combo={row.keys} />
        </div>
      ))}
    </SettingSection>
  );
}
