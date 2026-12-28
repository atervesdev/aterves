import { getHostEventBus } from "../../../../core/pluginSdk";
import { isModuleEnabled } from "../../../../core/registry";
import type { Dictionary } from "../../../../core/i18n";
import type { WorkspaceItem } from "../../../../core/types";
import { stemOf } from "../../cropMath";
import type { PaletteSwatch } from "../../palette";

interface PaletteTabProps {
  t: Dictionary;
  item: WorkspaceItem;
  workspaceId: string;
  palette: PaletteSwatch[];
  copiedHex: string | null;
  savedToVault: boolean;
  onCopyHex: (hex: string) => void;
  onSavedToVault: () => void;
  onOpenSwatches?: () => void;
}

export function PaletteTab({
  t,
  item,
  workspaceId,
  palette,
  copiedHex,
  savedToVault,
  onCopyHex,
  onSavedToVault,
  onOpenSwatches,
}: PaletteTabProps) {
  return (
    <>
      <div className="flex items-center justify-between">
        <span className="text-[9.5px] tracking-[0.16em]" style={{ color: "var(--ink-muted)" }}>
          EXTRACTED PALETTE
        </span>
        {palette.length > 0 && (
          <div className="flex items-center gap-2.5">
            {isModuleEnabled("aterves.swatches") && (
              <button
                onClick={() => {
                  getHostEventBus().emit("swatches:save-palette", {
                    workspaceId,
                    name: stemOf(item.name),
                    sourceFile: item.relPath || item.name,
                    swatches: palette.map((p, idx) => ({
                      hex: p.hex,
                      name: `swatch-${idx + 1}`,
                    })),
                  });
                  onSavedToVault();
                  onOpenSwatches?.();
                }}
                className="text-[10.5px] hover:underline cursor-pointer"
                style={{ color: "var(--ink-secondary)" }}
              >
                {savedToVault ? "Saved!" : "Save to Vault"}
              </button>
            )}
            <button
              onClick={() => onCopyHex(palette.map((p) => p.hex).join(", "))}
              className="text-[10.5px] hover:underline cursor-pointer"
              style={{ color: "var(--accent)" }}
            >
              Copy all
            </button>
          </div>
        )}
      </div>

      {palette.length === 0 ? (
        <p className="text-[12px] font-light" style={{ color: "var(--ink-muted)" }}>
          Loading palette...
        </p>
      ) : (
        <div className="space-y-2">
          {palette.map((sw) => {
            const isCopied = copiedHex === sw.hex;
            return (
              <button
                key={sw.hex}
                onClick={() => onCopyHex(sw.hex)}
                className="w-full p-2 rounded-[2px] border flex items-center justify-between gap-2.5 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                style={{
                  borderColor: "var(--rule)",
                  backgroundColor: "var(--bg-elevated)",
                }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-6 h-6 rounded-[2px] border shrink-0"
                    style={{ backgroundColor: sw.hex, borderColor: "var(--rule-strong)" }}
                  />
                  <div className="text-left min-w-0">
                    <div className="font-mono-tech text-[11.5px]" style={{ color: "var(--ink-primary)" }}>
                      {sw.hex}
                    </div>
                    <div className="font-mono-tech text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
                      rgb({sw.r}, {sw.g}, {sw.b})
                    </div>
                  </div>
                </div>
                <span
                  className="font-mono-tech text-[10px] shrink-0"
                  style={{ color: isCopied ? "var(--accent)" : "var(--ink-muted)" }}
                >
                  {isCopied ? t.copied : `${sw.sharePct}%`}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}
