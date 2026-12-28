interface SplitTabProps {
  natSize: { w: number; h: number };
  splitCols: number;
  splitRows: number;
  splitFormat: "png" | "webp" | "jpg";
  onColsChange: (c: number) => void;
  onRowsChange: (r: number) => void;
  onFormatChange: (fmt: "png" | "webp" | "jpg") => void;
  onSplit: () => void;
}

export function SplitTab({
  natSize,
  splitCols,
  splitRows,
  splitFormat,
  onColsChange,
  onRowsChange,
  onFormatChange,
  onSplit,
}: SplitTabProps) {
  return (
    <>
      <div className="space-y-2.5">
        <div className="text-[9.5px] tracking-[0.16em]" style={{ color: "var(--ink-muted)" }}>
          SPLIT GRID PRESETS
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {[
            { c: 2, r: 1, label: "2 × 1" },
            { c: 1, r: 2, label: "1 × 2" },
            { c: 2, r: 2, label: "2 × 2" },
            { c: 3, r: 3, label: "3 × 3" },
          ].map((p) => {
            const active = splitCols === p.c && splitRows === p.r;
            return (
              <button
                key={p.label}
                onClick={() => {
                  onColsChange(p.c);
                  onRowsChange(p.r);
                }}
                className="h-7 rounded-[2px] font-mono-tech text-[10.5px] cursor-pointer"
                style={{
                  backgroundColor: active ? "var(--ink-primary)" : "var(--bg-elevated)",
                  color: active ? "var(--bg-canvas)" : "var(--ink-secondary)",
                }}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <div className="text-[9.5px] tracking-[0.14em] mb-1" style={{ color: "var(--ink-muted)" }}>
            COLUMNS
          </div>
          <input
            type="number"
            min={1}
            max={10}
            value={splitCols}
            onChange={(e) => onColsChange(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
            className="w-full h-8 px-2.5 rounded-[2px] border font-mono-tech text-[11.5px] outline-none"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--ink-primary)",
            }}
          />
        </div>
        <div>
          <div className="text-[9.5px] tracking-[0.14em] mb-1" style={{ color: "var(--ink-muted)" }}>
            ROWS
          </div>
          <input
            type="number"
            min={1}
            max={10}
            value={splitRows}
            onChange={(e) => onRowsChange(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
            className="w-full h-8 px-2.5 rounded-[2px] border font-mono-tech text-[11.5px] outline-none"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--ink-primary)",
            }}
          />
        </div>
      </div>

      <div className="pt-3 border-t space-y-2" style={{ borderColor: "var(--rule)" }}>
        <div className="text-[9.5px] tracking-[0.16em]" style={{ color: "var(--ink-muted)" }}>
          TILE FORMAT
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {(["png", "webp", "jpg"] as const).map((fmt) => (
            <button
              key={fmt}
              onClick={() => onFormatChange(fmt)}
              className="h-7 rounded-[2px] text-[11px] uppercase cursor-pointer"
              style={{
                backgroundColor: splitFormat === fmt ? "var(--ink-primary)" : "var(--bg-elevated)",
                color: splitFormat === fmt ? "var(--bg-canvas)" : "var(--ink-secondary)",
              }}
            >
              {fmt}
            </button>
          ))}
        </div>
        {natSize.w > 0 && (
          <div className="font-mono-tech text-[10.5px] pt-1" style={{ color: "var(--ink-muted)" }}>
            {Math.floor(natSize.w / splitCols)} × {Math.floor(natSize.h / splitRows)} px each ·{" "}
            {splitCols * splitRows} tiles
          </div>
        )}
      </div>

      <button
        disabled={splitCols === 1 && splitRows === 1}
        onClick={onSplit}
        className="w-full h-8 rounded-[2px] text-[11.5px] font-normal transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-35"
        style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
      >
        Split into {splitCols * splitRows} Files
      </button>
    </>
  );
}
