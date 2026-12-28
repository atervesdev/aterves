import type { CSSProperties } from "react";
import { Flame, RotateCcw } from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import {
  BatchDockButton,
  FileBrowserBatchDock,
} from "../../core/file-browser";
import { CENTER_SPARKS } from "./ashtrayHelpers";

export interface AshtrayRestoreDialogProps {
  t: Dictionary;
  selectedCount: number;
  totalFilteredCount: number;
  confirmBatchBurn: boolean;
  onSetConfirmBatchBurn: (value: boolean) => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onBatchRetrieve: () => void;
  onBatchBurn: () => void;
}

/**
 * Floating batch restore / permanent-burn action dock for AshtrayPane.
 */
export function AshtrayRestoreDialog({
  t,
  selectedCount,
  totalFilteredCount,
  confirmBatchBurn,
  onSetConfirmBatchBurn,
  onSelectAll,
  onClearSelection,
  onBatchRetrieve,
  onBatchBurn,
}: AshtrayRestoreDialogProps) {
  return (
    <FileBrowserBatchDock
      count={selectedCount}
      totalCount={totalFilteredCount}
      onSelectAll={onSelectAll}
      onClear={() => {
        onClearSelection();
        onSetConfirmBatchBurn(false);
      }}
    >
      <BatchDockButton
        variant="default"
        onClick={onBatchRetrieve}
        icon={<RotateCcw className="w-3 h-3 stroke-[1.35]" />}
        label={t.ashtrayRetrieve}
      />

      {confirmBatchBurn ? (
        <BatchDockButton
          variant="primary"
          onClick={onBatchBurn}
          onBlur={() => onSetConfirmBatchBurn(false)}
          icon={<Flame className="w-3 h-3 stroke-[1.4]" />}
          label={`Confirm ${t.ashtrayBurn} (${selectedCount})`}
        />
      ) : (
        <BatchDockButton
          variant="secondary"
          onClick={() => onSetConfirmBatchBurn(true)}
          icon={<Flame className="w-3 h-3 stroke-[1.35]" />}
          label={t.ashtrayBurn}
        />
      )}
    </FileBrowserBatchDock>
  );
}

export function AshtrayIncinerateOverlay({ bilingual }: { bilingual: boolean }) {
  return (
    <div
      className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
      style={{ backgroundColor: "color-mix(in srgb, var(--bg-canvas) 65%, transparent)" }}
      aria-hidden="true"
    >
      <div className="ashtray-flame-center relative flex flex-col items-center justify-center">
        <span
          className="ashtray-ring-expand absolute w-24 h-24 rounded-full border"
          style={{ borderColor: "var(--accent)" }}
        />
        <span
          className="ashtray-ring-expand absolute w-24 h-24 rounded-full border"
          style={{ borderColor: "var(--accent)", animationDelay: "0.28s" }}
        />

        {CENTER_SPARKS.map((s, idx) => (
          <span
            key={idx}
            className="ashtray-spark-dot absolute rounded-full"
            style={
              {
                width: `${s.size}px`,
                height: `${s.size}px`,
                backgroundColor: "var(--accent)",
                "--spark-x": s.x,
                "--spark-y": s.y,
                "--spark-delay": s.delay,
              } as CSSProperties
            }
          />
        ))}

        <svg
          width="76"
          height="92"
          viewBox="0 0 76 92"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="relative z-10"
        >
          <path
            d="M38 4C38 4 58 22 63 40C67 54 61 68 52 76C48 80 43 83 38 84C33 83 28 80 24 76C15 68 9 54 13 40C16 29 24 19 29 14C29 22 33 26 33 26C33 17 38 4 38 4Z"
            fill="var(--accent)"
          />
          <path
            className="ashtray-flame-core"
            d="M38 38C38 38 49 48 50 59C51 68 45 76 38 78C31 76 25 68 26 59C27 48 38 38 38 38Z"
            fill="var(--bg-canvas)"
          />
          <circle cx="38" cy="64" r="4.5" fill="var(--accent)" />
        </svg>

        <div className="mt-4 flex items-center gap-2">
          <span
            className="font-mono-tech text-[10.5px] tracking-[0.2em] uppercase"
            style={{ color: "var(--ink-primary)" }}
          >
            BURNING
          </span>
          {bilingual && (
            <span
              className="font-jp text-[11px] font-light"
              style={{ color: "var(--accent)" }}
            >
              焼却
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
