import {
  BookOpen,
  Disc,
  Download,
  FileText,
  Film,
  HardDrive,
  Home,
  Image as ImageIcon,
  Monitor,
  Music,
  Network,
  Pin,
  Usb,
  X,
} from "lucide-react";
import type { DriveInfo, PcOverview, QuickLocation } from "./api";
import { driveTypeTag } from "./helpers";

function DriveIcon({ type }: { type: DriveInfo["driveType"] }) {
  const cls = "w-4 h-4 stroke-[1.35] shrink-0";
  const style = { color: "var(--accent)" };
  switch (type) {
    case "removable":
      return <Usb className={cls} style={style} />;
    case "network":
      return <Network className={cls} style={style} />;
    case "optical":
      return <Disc className={cls} style={style} />;
    default:
      return <HardDrive className={cls} style={style} />;
  }
}

function QuickLocationIcon({ kind }: { kind: QuickLocation["kind"] }) {
  const cls = "w-3.5 h-3.5 stroke-[1.35] shrink-0";
  const style = { color: kind === "aterves" ? "var(--accent)" : "var(--ink-secondary)" };
  switch (kind) {
    case "desktop":
      return <Monitor className={cls} style={style} />;
    case "documents":
      return <FileText className={cls} style={style} />;
    case "downloads":
      return <Download className={cls} style={style} />;
    case "pictures":
      return <ImageIcon className={cls} style={style} />;
    case "videos":
      return <Film className={cls} style={style} />;
    case "music":
      return <Music className={cls} style={style} />;
    case "home":
      return <Home className={cls} style={style} />;
    case "aterves":
      return <BookOpen className={cls} style={style} />;
  }
}

interface ThisPcOverviewViewProps {
  overview: PcOverview | null;
  bilingual: boolean;
  onNavigateTo: (path: string) => void;
  onUnpin: (path: string) => void;
}

export function ThisPcOverviewView({
  overview,
  bilingual,
  onNavigateTo,
  onUnpin,
}: ThisPcOverviewViewProps) {
  return (
    <div className="max-w-[980px] mx-auto space-y-6 pb-8">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <div className="flex items-baseline gap-2.5">
            <h1
              className="aterves-title text-[16px]"
              style={{ color: "var(--ink-primary)" }}
            >
              This PC
            </h1>
            {bilingual && (
              <span
                className="font-jp-display text-[11px] tracking-[0.16em] font-extralight"
                style={{ color: "var(--ink-faint)" }}
              >
                PC・ドライブ
              </span>
            )}
          </div>
          <p
            className="text-[11.5px] font-light mt-0.5"
            style={{ color: "var(--ink-muted)" }}
          >
            Browse local drives &amp; system folders without SQLite bloat. Pull files into your active workspace or Shared Library anytime.
          </p>
        </div>
        <span
          className="font-mono-tech text-[10px]"
          style={{ color: "var(--ink-faint)" }}
        >
          CTRL+L FOR PATH
        </span>
      </div>

      {/* Devices & Drives */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span
            className="font-mono-tech text-[10px] uppercase tracking-[0.16em]"
            style={{ color: "var(--ink-faint)" }}
          >
            DEVICES &amp; DRIVES // {overview?.drives.length ?? 0}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {(overview?.drives ?? []).map((drive) => (
            <button
              key={drive.path}
              type="button"
              onClick={() => onNavigateTo(drive.path)}
              className="p-3.5 border rounded-[2px] text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer space-y-2.5"
              style={{
                borderColor: "var(--rule)",
                backgroundColor: "var(--bg-surface)",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <DriveIcon type={drive.driveType} />
                  <span
                    className="text-[12.5px] font-normal truncate"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    {drive.label} ({drive.letter})
                  </span>
                </div>
                <span
                  className="font-mono-tech text-[9.5px] px-1.5 py-0.5 rounded-[2px] border shrink-0"
                  style={{
                    borderColor: "var(--rule)",
                    color: "var(--ink-faint)",
                  }}
                >
                  {driveTypeTag(drive.driveType)}
                </span>
              </div>

              <div className="space-y-1">
                <div
                  className="h-1.5 w-full rounded-[1px] overflow-hidden"
                  style={{ backgroundColor: "var(--bg-active)" }}
                >
                  <div
                    className="h-full transition-all"
                    style={{
                      width: `${Math.min(100, Math.max(2, drive.usedPercent))}%`,
                      backgroundColor:
                        drive.usedPercent > 88
                          ? "var(--accent)"
                          : "var(--ink-secondary)",
                    }}
                  />
                </div>
                <div
                  className="flex items-center justify-between font-mono-tech text-[10px]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <span>{drive.freeLabel} free</span>
                  <span>{drive.totalLabel}</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Quick Access OS Folders */}
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className="font-mono-tech text-[10px] uppercase tracking-[0.16em]"
            style={{ color: "var(--ink-faint)" }}
          >
            QUICK ACCESS // SYSTEM FOLDERS
          </span>
          <span
            className="font-mono-tech text-[9.5px]"
            style={{ color: "var(--ink-faint)" }}
          >
            DOCUMENTS IS ALWAYS MANUAL-ONLY
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {(overview?.quickAccess ?? [])
            .filter((q) => q.exists)
            .map((loc) => (
              <button
                key={loc.id}
                type="button"
                onClick={() => onNavigateTo(loc.path)}
                className="px-3 py-2.5 border rounded-[2px] flex items-center gap-2.5 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                style={{
                  borderColor:
                    loc.kind === "aterves" ? "var(--rule-strong)" : "var(--rule)",
                  backgroundColor: "var(--bg-surface)",
                }}
              >
                <QuickLocationIcon kind={loc.kind} />
                <div className="min-w-0">
                  <div
                    className="text-[12px] font-normal truncate"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    {loc.name}
                  </div>
                  <div
                    className="font-mono-tech text-[9.5px] truncate"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {loc.path}
                  </div>
                </div>
              </button>
            ))}
        </div>
      </section>

      {/* Custom Pinned Folders */}
      <section className="space-y-2.5">
        <span
          className="font-mono-tech text-[10px] uppercase tracking-[0.16em] block"
          style={{ color: "var(--ink-faint)" }}
        >
          PINNED FOLDERS // {overview?.pinnedFolders.length ?? 0}
        </span>

        {overview && overview.pinnedFolders.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {overview.pinnedFolders.map((pin) => (
              <div
                key={pin.path}
                className="px-3 py-2 border rounded-[2px] flex items-center justify-between gap-2 hover:bg-[var(--bg-hover)] transition-colors"
                style={{
                  borderColor: "var(--rule)",
                  backgroundColor: "var(--bg-surface)",
                }}
              >
                <button
                  type="button"
                  onClick={() => onNavigateTo(pin.path)}
                  className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <Pin
                    className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                    style={{ color: "var(--accent)" }}
                  />
                  <div className="min-w-0">
                    <div
                      className="text-[12px] font-normal truncate"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {pin.label}
                    </div>
                    <div
                      className="font-mono-tech text-[9.5px] truncate"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      {pin.path}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onUnpin(pin.path)}
                  className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer shrink-0"
                  style={{ color: "var(--ink-faint)" }}
                  title="Unpin"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div
            className="px-4 py-3 border rounded-[2px] text-[11.5px] font-light"
            style={{
              borderColor: "var(--rule)",
              color: "var(--ink-faint)",
            }}
          >
            Open any folder and click the Pin icon in the top bar to bookmark frequently visited locations here.
          </div>
        )}
      </section>
    </div>
  );
}
