import type { RefObject } from "react";
import { CornerDownLeft } from "lucide-react";
import type { Dictionary, Locale } from "../../i18n";
import type { PaletteItem, PaletteSection } from "../CommandPalette";

interface PaletteResultGroup {
  section: PaletteSection;
  items: PaletteItem[];
}

interface PaletteResultListProps {
  listRef: RefObject<HTMLDivElement | null>;
  grouped: PaletteResultGroup[];
  flatCount: number;
  activeIndex: number;
  selectionLabel?: string | null;
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  getSectionHeading: (
    section: PaletteSection,
    t: Dictionary,
    locale: Locale,
    bilingual: boolean,
    selectionLabel?: string | null
  ) => { primary: string; secondary?: string | null };
  onHoverIndex: (idx: number) => void;
  onExecute: (item: PaletteItem) => void;
}

export function PaletteResultList({
  listRef,
  grouped,
  flatCount,
  activeIndex,
  selectionLabel,
  t,
  locale,
  bilingual,
  getSectionHeading,
  onHoverIndex,
  onExecute,
}: PaletteResultListProps) {
  let runningIdx = 0;

  return (
    <div ref={listRef} className="flex-1 overflow-y-auto py-1.5 min-h-[120px]">
      {flatCount === 0 ? (
        <div
          className="px-5 py-10 text-center text-[12px] font-light"
          style={{ color: "var(--ink-muted)" }}
        >
          {t.paletteEmpty}
        </div>
      ) : (
        grouped.map((group, groupIdx) => {
          const heading = getSectionHeading(
            group.section,
            t,
            locale,
            bilingual,
            selectionLabel
          );
          return (
            <div
              key={group.section}
              className={groupIdx > 0 ? "mt-1.5 pt-1.5 border-t" : ""}
              style={groupIdx > 0 ? { borderColor: "var(--rule)" } : undefined}
            >
              <div className="px-4 py-1 flex items-center justify-between gap-2 select-none">
                <span
                  className="text-[9.5px] tracking-[0.18em] uppercase truncate"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {heading.primary}
                </span>
                {heading.secondary && (
                  <span
                    className="text-[9.5px] font-light shrink-0"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {heading.secondary}
                  </span>
                )}
              </div>

              {group.items.map((item) => {
                const idx = runningIdx++;
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={`${group.section}:${item.id}`}
                    data-palette-idx={idx}
                    onMouseEnter={() => onHoverIndex(idx)}
                    onClick={() => onExecute(item)}
                    className="w-full px-4 py-1.5 flex items-center justify-between gap-3 text-left transition-colors duration-75 cursor-pointer relative"
                    style={{
                      backgroundColor: isActive ? "var(--bg-active)" : "transparent",
                    }}
                  >
                    {isActive && (
                      <span
                        className="absolute left-0 top-1 bottom-1 w-[2px]"
                        style={{ backgroundColor: "var(--accent)" }}
                      />
                    )}

                    <div className="min-w-0 flex items-center gap-2.5 flex-1">
                      {item.icon && (
                        <span
                          className="shrink-0"
                          style={{
                            color: item.accent
                              ? "var(--accent)"
                              : isActive
                              ? "var(--ink-primary)"
                              : "var(--ink-muted)",
                          }}
                        >
                          {item.icon}
                        </span>
                      )}
                      <span
                        className="text-[12.5px] font-light truncate"
                        style={{
                          color: item.accent ? "var(--accent)" : "var(--ink-primary)",
                        }}
                      >
                        {item.label}
                      </span>
                      {item.subLabel && (
                        <span
                          className="text-[11px] font-light truncate"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {item.subLabel}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.badge && (
                        <span
                          className="font-mono-tech text-[9.5px] px-1.5 py-[1px] rounded-[2px] border"
                          style={{
                            borderColor: "var(--rule)",
                            color: "var(--ink-muted)",
                          }}
                        >
                          {item.badge}
                        </span>
                      )}
                      {item.shortcut && (
                        <kbd
                          className="font-mono-tech text-[9.5px] px-1.5 py-[1px] rounded-[2px] border"
                          style={{
                            borderColor: "var(--rule-strong)",
                            backgroundColor: "var(--bg-elevated)",
                            color: "var(--ink-secondary)",
                          }}
                        >
                          {item.shortcut}
                        </kbd>
                      )}
                      {isActive && (
                        <CornerDownLeft
                          className="w-3 h-3 stroke-[1.35]"
                          style={{ color: "var(--ink-muted)" }}
                        />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          );
        })
      )}
    </div>
  );
}
