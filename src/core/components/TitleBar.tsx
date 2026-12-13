import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, X, Settings, Search } from "lucide-react";
import type { Dictionary } from "../i18n";

interface TitleBarProps {
  t: Dictionary;
  settingsOpen: boolean;
  onToggleSettings: () => void;
  onOpenPalette: () => void;
}

function runWindowOp(op: (win: ReturnType<typeof getCurrentWindow>) => Promise<void>) {
  try {
    const win = getCurrentWindow();
    void op(win);
  } catch {
    // Browser preview fallback
  }
}

export function TitleBar({
  t,
  settingsOpen,
  onToggleSettings,
  onOpenPalette,
}: TitleBarProps) {
  return (
    <header
      data-tauri-drag-region
      className="h-[32px] shrink-0 flex items-center justify-between border-b pl-3.5 pr-1 select-none"
      style={{
        backgroundColor: "var(--bg-canvas)",
        borderColor: "var(--rule)",
      }}
    >
      {/* Left: Brand Only */}
      <div data-tauri-drag-region className="flex items-center gap-2.5">
        <span
          className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
          style={{ backgroundColor: "var(--accent)" }}
        />
        <span
          data-tauri-drag-region
          className="text-[11px] tracking-[0.24em] font-normal"
        >
          {t.appName}
        </span>
      </div>

      {/* Right: Command Palette + Gear (Preferences) + Window Chrome */}
      <div className="flex items-center gap-0.5">
        <button
          onClick={onOpenPalette}
          className="h-[22px] px-2 mr-1 flex items-center gap-1.5 border rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
          style={{
            borderColor: "var(--rule)",
            color: "var(--ink-muted)",
          }}
          title={`${t.paletteTitle} (Ctrl+K)`}
          aria-label={t.paletteTitle}
        >
          <Search className="w-3 h-3 stroke-[1.35]" />
          <span className="font-mono-tech text-[9.5px] tracking-[0.06em]">
            Ctrl+K
          </span>
        </button>

        <button
          onClick={onToggleSettings}
          className="w-8 h-[30px] flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
          style={{
            color: settingsOpen ? "var(--accent)" : "var(--ink-muted)",
          }}
          title={t.settingsTitle}
          aria-label={t.settingsTitle}
        >
          <Settings className="w-3.5 h-3.5 stroke-[1.3]" />
        </button>

        <span
          className="w-[1px] h-3 mx-1"
          style={{ backgroundColor: "var(--rule)" }}
        />

        <div className="flex items-center">
          <button
            onClick={() => runWindowOp((w) => w.minimize())}
            className="w-8 h-[30px] flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            aria-label="Minimize"
          >
            <Minus className="w-3 h-3 stroke-[1.25]" />
          </button>
          <button
            onClick={() => runWindowOp((w) => w.toggleMaximize())}
            className="w-8 h-[30px] flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            aria-label="Maximize"
          >
            <Square className="w-2.5 h-2.5 stroke-[1.25]" />
          </button>
          <button
            onClick={() => runWindowOp((w) => w.close())}
            className="w-8 h-[30px] flex items-center justify-center hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] transition-colors duration-100 cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            aria-label="Close"
          >
            <X className="w-3.5 h-3.5 stroke-[1.25]" />
          </button>
        </div>
      </div>
    </header>
  );
}
