import { ArrowUpRight, Sparkles, StickyNote } from "lucide-react";
import type { Dictionary, Locale } from "../../../core/i18n";
import { Kbd } from "../../../core/ui";
import type { getPluginHomeWidgets } from "../../../core/registry";
import { PluginErrorBoundary } from "../../../core/components/PluginErrorBoundary";

type PluginHomeWidgets = ReturnType<typeof getPluginHomeWidgets>;

interface QuickLaunchSectionProps {
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  kanjiVerticalDate: string;
  workspaceId?: string;
  workspaceName: string;
  notesCount: number;
  aiCount: number;
  pluginHomeWidgets: PluginHomeWidgets;
  onOpenAi?: () => void;
  onOpenQuickNote?: () => void;
  onOpenNotesTab?: () => void;
  onOpenPluginTab?: (pluginId: string, state?: unknown) => void;
}

export function QuickLaunchSection({
  t,
  locale,
  bilingual,
  kanjiVerticalDate,
  workspaceId,
  workspaceName,
  notesCount,
  aiCount,
  pluginHomeWidgets,
  onOpenAi,
  onOpenQuickNote,
  onOpenNotesTab,
  onOpenPluginTab,
}: QuickLaunchSectionProps) {
  let slot = 0;
  const nextSlot = () => `A${++slot}`;

  return (
    <aside
      className="w-full lg:w-[296px] xl:w-[324px] shrink-0 flex flex-col justify-between relative"
      style={{ backgroundColor: "var(--bg-surface)" }}
    >
      {/* Upper Obi Art & Vertical Kanji Colophon */}
      <div
        className="hidden lg:flex flex-1 flex-col justify-between p-6 border-b relative overflow-hidden min-h-[210px]"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.18em]">
          <span style={{ color: "var(--ink-faint)" }}>EDITION // ARCHIVE</span>
          <span style={{ color: "var(--accent)" }}>宵</span>
        </div>

        {/* Center Vertical Japanese Typography + Street-Zine Graphic */}
        <div className="my-auto py-4 flex items-center justify-between gap-4 relative">
          <svg
            viewBox="0 0 150 156"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="w-[144px] h-[150px] shrink-0 pointer-events-none"
            style={{ color: "var(--ink-primary)" }}
            aria-hidden="true"
          >
            <path
              d="M12 22 H26 M19 15 V29"
              stroke="currentColor"
              strokeWidth="0.75"
              opacity="0.22"
            />
            <text
              x="76"
              y="102"
              textAnchor="middle"
              fontSize="68"
              fill="currentColor"
              opacity="0.05"
              style={{ fontFamily: "var(--font-jp-display)", fontWeight: 200 }}
            >
              間
            </text>
            <path
              d="M72 132 C72 108, 56 102, 60 80 C64 58, 88 54, 82 32 C78 20, 68 14, 70 6"
              stroke="currentColor"
              strokeWidth="0.95"
              strokeLinecap="round"
              opacity="0.3"
            />
            <path
              d="M76 132 C84 112, 92 104, 86 84 C80 68, 60 66, 64 46"
              stroke="currentColor"
              strokeWidth="0.6"
              strokeLinecap="round"
              opacity="0.14"
            />
            <path
              d="M20 104 L132 62"
              stroke="currentColor"
              strokeWidth="0.85"
              opacity="0.24"
            />
            <path
              d="M36 116 L112 88"
              stroke="currentColor"
              strokeWidth="2.4"
              opacity="0.08"
            />
            <line
              x1="14"
              y1="142"
              x2="136"
              y2="142"
              stroke="currentColor"
              strokeWidth="0.7"
              opacity="0.16"
            />
            <circle cx="72" cy="134" r="2.2" fill="var(--accent)" opacity="0.92" />
            <circle
              cx="72"
              cy="134"
              r="5.5"
              stroke="var(--accent)"
              strokeWidth="0.65"
              opacity="0.3"
            />
          </svg>

          {/* Vertical Kanji Date & Studio Spine */}
          <div className="flex items-start gap-3 pr-1">
            {(bilingual || locale === "ja") && (
              <span
                className="font-jp-display text-[10px] tracking-[0.3em] font-extralight leading-none"
                style={{ writingMode: "vertical-rl", color: "var(--ink-muted)" }}
              >
                {kanjiVerticalDate}
              </span>
            )}
            <div className="flex flex-col items-center gap-2.5">
              <span className="jp-zine-stamp font-jp-display w-5 h-5 flex items-center justify-center text-[10px]">
                宵
              </span>
              <span
                className="w-[1px] h-5"
                style={{ backgroundColor: "var(--rule-strong)" }}
              />
              <span
                className="font-jp-display text-[9.5px] tracking-[0.34em] font-extralight"
                style={{
                  writingMode: "vertical-rl",
                  color: "var(--ink-faint)",
                }}
              >
                アテルヴェス工房
              </span>
            </div>
          </div>
        </div>

        <div
          className="flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em]"
          style={{ color: "var(--ink-faint)" }}
        >
          <span>JKT // TYO</span>
          <span>CTRL+K</span>
        </div>
      </div>

      {/* Lower Obi: Tactile Architectural Quick Launch Deck */}
      <section aria-label="Quick Launch" className="shrink-0">
        <div
          className="px-5 py-2.5 border-b flex items-center justify-between"
          style={{ borderColor: "var(--rule)" }}
        >
          <div className="flex items-center gap-2">
            <span
              className="font-mono-tech text-[9.5px] tracking-[0.18em]"
              style={{ color: "var(--accent)" }}
            >
              03 //
            </span>
            <span
              className="aterves-title text-[10px]"
              style={{ color: "var(--ink-muted)" }}
            >
              {t.homeQuickLaunch}
            </span>
          </div>
          {bilingual && (
            <span
              className="font-jp-display text-[9.5px] font-extralight tracking-[0.14em]"
              style={{ color: "var(--ink-faint)" }}
            >
              即時起動
            </span>
          )}
        </div>

        <div className="divide-y" style={{ borderColor: "var(--rule)" }}>
          {onOpenAi && (
            <div className="group relative" style={{ borderColor: "var(--rule)" }}>
              <button
                type="button"
                onClick={onOpenAi}
                className="w-full px-5 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer relative"
              >
                <span
                  className="absolute left-0 top-0 bottom-0 w-[2px] opacity-0 group-hover:opacity-100 transition-opacity duration-100"
                  style={{ backgroundColor: "var(--accent)" }}
                />
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="font-mono-tech text-[9.5px] shrink-0"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {nextSlot()}
                  </span>
                  <Sparkles
                    className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                    style={{ color: "var(--accent)" }}
                  />
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2">
                      <span
                        className="aterves-title text-[12px] truncate"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {t.aiTitle}
                      </span>
                      {bilingual && (
                        <span
                          className="font-jp-display text-[9.5px] font-extralight shrink-0"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          人工知能
                        </span>
                      )}
                    </div>
                    <div
                      className="font-mono-tech text-[9.5px] truncate mt-0.5"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {aiCount > 0
                        ? `${String(aiCount).padStart(2, "0")} THREADS`
                        : "STUDIO ASSISTANT"}
                    </div>
                  </div>
                </div>
                <Kbd>Ctrl+⇧+A</Kbd>
              </button>
            </div>
          )}

          {onOpenQuickNote && (
            <div className="group relative" style={{ borderColor: "var(--rule)" }}>
              <button
                type="button"
                onClick={onOpenQuickNote}
                className={`w-full pl-5 ${
                  onOpenNotesTab ? "pr-11" : "pr-5"
                } py-3.5 text-left flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer relative`}
              >
                <span
                  className="absolute left-0 top-0 bottom-0 w-[2px] opacity-0 group-hover:opacity-100 transition-opacity duration-100"
                  style={{ backgroundColor: "var(--accent)" }}
                />
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="font-mono-tech text-[9.5px] shrink-0"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {nextSlot()}
                  </span>
                  <StickyNote
                    className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                    style={{ color: "var(--accent)" }}
                  />
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2">
                      <span
                        className="aterves-title text-[12px] truncate"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {t.notesQuickAdd}
                      </span>
                      {bilingual && (
                        <span
                          className="font-jp-display text-[9.5px] font-extralight shrink-0"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          付箋
                        </span>
                      )}
                    </div>
                    <div
                      className="font-mono-tech text-[9.5px] truncate mt-0.5"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {notesCount > 0
                        ? `${String(notesCount).padStart(2, "0")} SAVED · QUICK WINDOW`
                        : "FLOATING STICKY"}
                    </div>
                  </div>
                </div>
                <Kbd>Alt+N</Kbd>
              </button>

              {onOpenNotesTab && (
                <button
                  type="button"
                  onClick={onOpenNotesTab}
                  title={t.notesOpenDesc}
                  aria-label={t.notesOpenDesc}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded-[2px] opacity-55 hover:opacity-100 hover:bg-[var(--bg-active)] transition-all cursor-pointer"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <ArrowUpRight className="w-3 h-3 stroke-[1.4]" />
                </button>
              )}
            </div>
          )}

          {pluginHomeWidgets.map(({ module, widget }) => (
            <div
              key={`${module.id}:${widget.id}`}
              className="group relative"
              style={{ borderColor: "var(--rule)" }}
            >
              <span
                className="absolute left-0 top-0 bottom-0 w-[2px] opacity-0 group-hover:opacity-100 transition-opacity duration-100 z-10 pointer-events-none"
                style={{ backgroundColor: "var(--accent)" }}
              />
              <PluginErrorBoundary pluginId={module.id} pluginName={module.name}>
                {widget.render({
                  activeWorkspaceId: workspaceId ?? "",
                  activeWorkspaceName: workspaceName,
                  openPluginTab: (pid, st) => onOpenPluginTab?.(pid, st),
                })}
              </PluginErrorBoundary>
            </div>
          ))}
        </div>
      </section>
    </aside>
  );
}
