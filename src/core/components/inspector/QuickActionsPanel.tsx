import {
  Bookmark,
  Calculator,
  CheckSquare,
  Clipboard,
  FilePlus2,
  FolderPlus,
  GitBranch,
  GitCompare,
  HardDrive,
  LayoutDashboard,
  Palette,
  Pin,
  PlaySquare,
  Search,
  Shield,
  Sparkles,
  StickyNote,
  Timer,
  Wallet,
  Wrench,
} from "lucide-react";
import type { Dictionary } from "../../i18n";
import type { NoteItem, QuickAction, WorkspaceEntry } from "../../types";
import { QUICK_ACTION_JP } from "./inspectorHelpers";

function QuickActionIcon({ icon }: { icon?: QuickAction["icon"] }) {
  const cls = "w-3.5 h-3.5 stroke-[1.35] shrink-0";
  switch (icon) {
    case "note":
      return <StickyNote className={cls} />;
    case "file":
      return <FilePlus2 className={cls} />;
    case "folder":
      return <FolderPlus className={cls} />;
    case "paste":
      return <Clipboard className={cls} />;
    case "youtube":
      return <PlaySquare className={cls} />;
    case "moodboard":
      return <LayoutDashboard className={cls} />;
    case "calculator":
      return <Calculator className={cls} />;
    case "search":
      return <Search className={cls} />;
    case "timer":
      return <Timer className={cls} />;
    case "wallet":
      return <Wallet className={cls} />;
    case "tasks":
      return <CheckSquare className={cls} />;
    case "compare":
      return <GitCompare className={cls} />;
    case "storage":
      return <HardDrive className={cls} />;
    case "git":
      return <GitBranch className={cls} />;
    case "swatches":
      return <Palette className={cls} />;
    case "bookmarks":
      return <Bookmark className={cls} />;
    case "devtools":
      return <Wrench className={cls} />;
    case "vpn":
      return <Shield className={cls} />;
    case "clipboard":
      return <Clipboard className={cls} />;
    default:
      return <Sparkles className={cls} />;
  }
}

interface QuickActionsPanelProps {
  t: Dictionary;
  bilingual: boolean;
  workspace: WorkspaceEntry;
  itemCount: number;
  quickActions: QuickAction[];
  onRunQuickAction: (action: QuickAction) => void;
  recentNotes: NoteItem[];
  onOpenNote: (noteId?: string | null) => void;
}

export function QuickActionsPanel({
  t,
  bilingual,
  workspace,
  itemCount,
  quickActions,
  onRunQuickAction,
  recentNotes,
  onOpenNote,
}: QuickActionsPanelProps) {
  return (
    <div className="flex-1 flex flex-col justify-between p-5 gap-4 select-none">
      {/* Top: Extensible Module Quick Actions + Recent Notes */}
      <div className="space-y-4">
        <div className="space-y-2">
          {quickActions.map((action, idx) => {
            const label = action.labelKey
              ? t[action.labelKey]
              : action.label ?? action.id;
            const desc = action.descriptionKey
              ? t[action.descriptionKey]
              : action.description;
            const jpMicro = action.icon
              ? QUICK_ACTION_JP[action.icon]
              : undefined;
            return (
              <button
                key={`${action.moduleId}:${action.id}`}
                onClick={() => onRunQuickAction(action)}
                className={`aterves-card w-full px-3 py-2.5 border flex items-start justify-between gap-2.5 text-left cursor-pointer hover:bg-[var(--bg-hover)] ${
                  action.accent ? "aterves-btn-accent" : ""
                }`}
                style={{
                  backgroundColor: action.accent
                    ? "var(--accent-soft)"
                    : "var(--bg-elevated)",
                  borderColor: action.accent ? "var(--accent)" : "var(--rule)",
                }}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <span
                    className="font-mono-tech text-[9px] mt-0.5 shrink-0"
                    style={{
                      color: action.accent
                        ? "var(--accent)"
                        : "var(--ink-faint)",
                    }}
                  >
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <span
                    className="mt-0.5"
                    style={{
                      color: action.accent
                        ? "var(--accent)"
                        : "var(--ink-muted)",
                    }}
                  >
                    <QuickActionIcon icon={action.icon} />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-1.5 min-w-0">
                      <span
                        className="aterves-control text-[12px] font-normal truncate"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {label}
                      </span>
                      {bilingual && jpMicro && (
                        <span
                          className="font-jp-display text-[9px] tracking-[0.12em] shrink-0"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {jpMicro}
                        </span>
                      )}
                    </div>
                    {desc && (
                      <div
                        className="text-[10.5px] font-light truncate mt-0.5"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {desc}
                      </div>
                    )}
                  </div>
                </div>
                {action.shortcut && (
                  <span
                    className="font-mono-tech text-[9px] tracking-[0.06em] uppercase shrink-0 mt-0.5"
                    style={{
                      color: action.accent
                        ? "var(--accent)"
                        : "var(--ink-faint)",
                    }}
                  >
                    {action.shortcut}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Recent Notes Peek */}
        {recentNotes.length > 0 && (
          <div
            className="pt-4 border-t space-y-2"
            style={{ borderColor: "var(--rule)" }}
          >
            <div className="flex items-center justify-between">
              <span
                className="text-[10px] tracking-[0.16em] uppercase"
                style={{ color: "var(--ink-muted)" }}
              >
                {t.notesTitle}
              </span>
              <button
                onClick={() => onOpenNote(null)}
                className="font-mono-tech text-[9.5px] hover:underline cursor-pointer"
                style={{ color: "var(--ink-faint)" }}
              >
                {String(recentNotes.length).padStart(2, "0")} →
              </button>
            </div>

            <div className="space-y-1">
              {recentNotes.slice(0, 4).map((note) => (
                <button
                  key={note.id}
                  onClick={() => onOpenNote(note.id)}
                  className="w-full px-2.5 py-1.5 rounded-[2px] flex items-center gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                >
                  {note.pinned ? (
                    <Pin
                      className="w-2.5 h-2.5 stroke-[1.5] shrink-0"
                      style={{ color: "var(--accent)" }}
                    />
                  ) : (
                    <StickyNote
                      className="w-3 h-3 stroke-[1.25] shrink-0"
                      style={{ color: "var(--ink-faint)" }}
                    />
                  )}
                  <span
                    className="text-[11.5px] font-light truncate"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    {note.title}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bottom: Editorial Smoke / Brush Typography + Archive Count */}
      <div
        className="mt-auto pt-4 border-t space-y-3"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="py-1 flex flex-col items-center">
          <svg
            viewBox="0 0 220 190"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="w-[168px] h-[142px]"
            style={{ color: "var(--ink-primary)" }}
            aria-hidden="true"
          >
            {/* Thin architectural frame line */}
            <line
              x1="28"
              y1="158"
              x2="192"
              y2="158"
              stroke="currentColor"
              strokeWidth="0.7"
              opacity="0.16"
            />

            {/* Rising smoke wisp (continuous fine single stroke) */}
            <path
              d="M110 144 C110 120, 92 114, 96 92 C100 70, 126 66, 120 44 C116 30, 102 24, 106 14"
              stroke="currentColor"
              strokeWidth="1"
              strokeLinecap="round"
              opacity="0.28"
            />
            <path
              d="M114 144 C122 124, 134 114, 126 94 C118 76, 94 74, 98 52 C100 38, 112 30, 112 20"
              stroke="currentColor"
              strokeWidth="0.65"
              strokeLinecap="round"
              opacity="0.15"
            />

            {/* Crisp angular street-tag cross slash */}
            <path
              d="M44 116 L176 74"
              stroke="currentColor"
              strokeWidth="0.85"
              opacity="0.22"
            />
            <path
              d="M62 128 L148 100"
              stroke="currentColor"
              strokeWidth="2.4"
              opacity="0.08"
            />

            {/* Single lit ember point at base of smoke */}
            <circle
              cx="110"
              cy="146"
              r="2.2"
              fill="var(--accent)"
              opacity="0.9"
            />
            <circle
              cx="110"
              cy="146"
              r="5.5"
              stroke="var(--accent)"
              strokeWidth="0.6"
              opacity="0.3"
            />

            {/* Ghosted oversized watermark kanji */}
            <text
              x="110"
              y="112"
              textAnchor="middle"
              fontSize="54"
              fill="currentColor"
              opacity="0.055"
              style={{ fontFamily: "var(--font-jp-display)", fontWeight: 300 }}
            >
              間
            </text>
          </svg>

          <div className="text-center mt-1">
            <div
              className="aterves-title text-[12.5px]"
              style={{ color: "var(--ink-secondary)" }}
            >
              {workspace.name.replace(/_/g, " ")}
            </div>
            {workspace.jpLabel && (
              <div
                className="font-jp-display text-[10.5px] font-extralight tracking-[0.16em] mt-1"
                style={{ color: "var(--ink-faint)" }}
              >
                {workspace.jpLabel}
              </div>
            )}
          </div>
        </div>

        {/* Bottom Quiet Edition Line */}
        <div
          className="pt-2.5 border-t flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.16em]"
          style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
        >
          <span>ARCHIVE</span>
          <span>{String(itemCount).padStart(2, "0")}</span>
        </div>
      </div>
    </div>
  );
}
