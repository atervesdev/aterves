import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { Eye, EyeOff, Plus, RotateCcw, Trash2, ZoomIn, ZoomOut } from "lucide-react";
import {
  compileExpression,
  evalAst,
  formatNumber,
  type AngleMode,
  type AstNode,
} from "./engine";
import {
  GRAPH_PALETTE,
  setGraphFunctions,
  type GraphFunctionItem,
} from "./store";

interface GraphCanvasProps {
  functions: GraphFunctionItem[];
  angleMode: AngleMode;
}

interface ViewBox {
  cx: number; // world center X
  cy: number; // world center Y
  scale: number; // pixels per world unit
}

const DEFAULT_VIEW: ViewBox = { cx: 0, cy: 0, scale: 52 };

function resolveCssColor(color: string, el: HTMLElement | null): string {
  if (!el || !color.startsWith("var(")) return color;
  const varName = color.slice(4, -1).trim();
  const computed = getComputedStyle(el).getPropertyValue(varName).trim();
  return computed || "#d93829";
}

function niceStep(rawStep: number): number {
  const pow = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / pow;
  if (norm < 1.5) return 1 * pow;
  if (norm < 3.5) return 2 * pow;
  if (norm < 7.5) return 5 * pow;
  return 10 * pow;
}

export function GraphCanvas({ functions, angleMode }: GraphCanvasProps) {
  const [view, setView] = useState<ViewBox>(DEFAULT_VIEW);
  const [hoverPos, setHoverPos] = useState<{ px: number; py: number } | null>(null);
  const [canvasSize, setCanvasSize] = useState({ w: 640, h: 420 });

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const panRef = useRef<{
    startX: number;
    startY: number;
    origCx: number;
    origCy: number;
  } | null>(null);

  // Compile each function AST once per expression edit
  const compiled = useMemo(() => {
    return functions.map((fn) => {
      if (!fn.expr.trim()) return { fn, ast: null as AstNode | null, error: null as string | null };
      try {
        // Strip leading `y =` or `f(x) =` if user writes it
        const cleaned = fn.expr.replace(/^\s*(?:y|f\d*\s*\(\s*x\s*\))\s*=\s*/i, "");
        return { fn, ast: compileExpression(cleaned), error: null as string | null };
      } catch (err) {
        return {
          fn,
          ast: null as AstNode | null,
          error: err instanceof Error ? err.message : "Syntax error",
        };
      }
    });
  }, [functions]);

  // Observe container resize
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          setCanvasSize({ w: Math.floor(width), h: Math.floor(height) });
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Draw canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const dpr = window.devicePixelRatio || 1;
    const { w, h } = canvasSize;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const bgColor = resolveCssColor("var(--bg-canvas)", container);
    const ruleColor = resolveCssColor("var(--rule)", container);
    const ruleStrong = resolveCssColor("var(--rule-strong)", container);
    const inkMuted = resolveCssColor("var(--ink-muted)", container);
    const inkFaint = resolveCssColor("var(--ink-faint)", container);

    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, w, h);

    const worldToScreenX = (wx: number) => w / 2 + (wx - view.cx) * view.scale;
    const worldToScreenY = (wy: number) => h / 2 - (wy - view.cy) * view.scale;
    const screenToWorldX = (sx: number) => view.cx + (sx - w / 2) / view.scale;
    const screenToWorldY = (sy: number) => view.cy - (sy - h / 2) / view.scale;

    // Grid lines
    const step = niceStep(72 / view.scale);
    const minX = screenToWorldX(0);
    const maxX = screenToWorldX(w);
    const minY = screenToWorldY(h);
    const maxY = screenToWorldY(0);

    ctx.lineWidth = 1;
    ctx.strokeStyle = ruleColor;
    ctx.beginPath();
    const startX = Math.floor(minX / step) * step;
    for (let x = startX; x <= maxX; x += step) {
      const sx = Math.round(worldToScreenX(x)) + 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, h);
    }
    const startY = Math.floor(minY / step) * step;
    for (let y = startY; y <= maxY; y += step) {
      const sy = Math.round(worldToScreenY(y)) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(w, sy);
    }
    ctx.stroke();

    // Main axes (x = 0, y = 0)
    ctx.strokeStyle = ruleStrong;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    const axisX = worldToScreenX(0);
    const axisY = worldToScreenY(0);
    if (axisX >= 0 && axisX <= w) {
      ctx.moveTo(Math.round(axisX) + 0.5, 0);
      ctx.lineTo(Math.round(axisX) + 0.5, h);
    }
    if (axisY >= 0 && axisY <= h) {
      ctx.moveTo(0, Math.round(axisY) + 0.5);
      ctx.lineTo(w, Math.round(axisY) + 0.5);
    }
    ctx.stroke();

    // Axis tick labels
    ctx.font = '10px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = inkFaint;
    const labelY = Math.max(14, Math.min(h - 6, axisY + 13));
    for (let x = startX; x <= maxX; x += step) {
      if (Math.abs(x) < step * 1e-4) continue;
      const sx = worldToScreenX(x);
      if (sx < 18 || sx > w - 18) continue;
      ctx.textAlign = "center";
      ctx.fillText(formatNumber(x, { maxDecimals: 4 }), sx, labelY);
    }
    const labelX = Math.max(26, Math.min(w - 6, axisX - 6));
    ctx.textAlign = "right";
    for (let y = startY; y <= maxY; y += step) {
      if (Math.abs(y) < step * 1e-4) continue;
      const sy = worldToScreenY(y);
      if (sy < 12 || sy > h - 12) continue;
      ctx.fillText(formatNumber(y, { maxDecimals: 4 }), labelX, sy + 3);
    }

    // Plot each visible compiled function
    const sampleStepPx = 1.5;
    for (const item of compiled) {
      if (!item.fn.visible || !item.ast) continue;
      const stroke = resolveCssColor(item.fn.color, container);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.75;
      ctx.beginPath();

      let penDown = false;
      let prevSy = 0;

      for (let px = 0; px <= w; px += sampleStepPx) {
        const wx = screenToWorldX(px);
        let wy: number;
        try {
          wy = evalAst(item.ast, angleMode, { x: wx });
        } catch {
          penDown = false;
          continue;
        }
        if (!Number.isFinite(wy)) {
          penDown = false;
          continue;
        }
        const sy = worldToScreenY(wy);
        // Break stroke across vertical asymptotes (e.g. tan(x), 1/x)
        if (sy < -h * 2 || sy > h * 3) {
          penDown = false;
          continue;
        }
        if (penDown && Math.abs(sy - prevSy) > h * 0.85) {
          penDown = false;
        }
        if (!penDown) {
          ctx.moveTo(px, sy);
          penDown = true;
        } else {
          ctx.lineTo(px, sy);
        }
        prevSy = sy;
      }
      ctx.stroke();
    }

    // Hover crosshair + sample points
    if (hoverPos) {
      const { px, py } = hoverPos;
      const wx = screenToWorldX(px);
      ctx.save();
      ctx.strokeStyle = inkFaint;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(px + 0.5, 0);
      ctx.lineTo(px + 0.5, h);
      ctx.moveTo(0, py + 0.5);
      ctx.lineTo(w, py + 0.5);
      ctx.stroke();
      ctx.restore();

      for (const item of compiled) {
        if (!item.fn.visible || !item.ast) continue;
        try {
          const wy = evalAst(item.ast, angleMode, { x: wx });
          if (!Number.isFinite(wy)) continue;
          const sy = worldToScreenY(wy);
          if (sy < -10 || sy > h + 10) continue;
          ctx.fillStyle = resolveCssColor(item.fn.color, container);
          ctx.beginPath();
          ctx.arc(px, sy, 3.5, 0, Math.PI * 2);
          ctx.fill();
        } catch {
          // ignore
        }
      }

      // Coordinate badge bottom-left
      const wy = screenToWorldY(py);
      ctx.fillStyle = inkMuted;
      ctx.textAlign = "left";
      ctx.fillText(
        `x=${formatNumber(wx, { maxDecimals: 3 })}  y=${formatNumber(wy, { maxDecimals: 3 })}`,
        12,
        h - 10
      );
    }
  }, [canvasSize, view, compiled, angleMode, hoverPos]);

  const hoverReadout = useMemo(() => {
    if (!hoverPos) return null;
    const wx = view.cx + (hoverPos.px - canvasSize.w / 2) / view.scale;
    const values = compiled
      .filter((c) => c.fn.visible && c.ast)
      .map((c) => {
        try {
          const y = evalAst(c.ast!, angleMode, { x: wx });
          return {
            id: c.fn.id,
            label: c.fn.label,
            color: c.fn.color,
            y: Number.isFinite(y) ? formatNumber(y, { maxDecimals: 4 }) : "undef",
          };
        } catch {
          return { id: c.fn.id, label: c.fn.label, color: c.fn.color, y: "undef" };
        }
      });
    return { x: formatNumber(wx, { maxDecimals: 4 }), values };
  }, [hoverPos, view, canvasSize.w, compiled, angleMode]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    panRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origCx: view.cx,
      origCy: view.cy,
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setHoverPos({ px: e.clientX - rect.left, py: e.clientY - rect.top });
    const p = panRef.current;
    if (!p) return;
    const dx = e.clientX - p.startX;
    const dy = e.clientY - p.startY;
    setView((prev) => ({
      ...prev,
      cx: p.origCx - dx / prev.scale,
      cy: p.origCy + dy / prev.scale,
    }));
  };

  const handlePointerUp = () => {
    panRef.current = null;
  };

  const handleWheel = (e: ReactWheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    setView((prev) => ({
      ...prev,
      scale: Math.max(6, Math.min(600, prev.scale * factor)),
    }));
  };

  const addFunction = useCallback(() => {
    setGraphFunctions((prev) => {
      const idx = prev.length + 1;
      const color = GRAPH_PALETTE[(idx - 1) % GRAPH_PALETTE.length];
      return [
        ...prev,
        {
          id: `fn-${Date.now().toString(36)}`,
          label: `f${idx}`,
          expr: "",
          color,
          visible: true,
        },
      ];
    });
  }, []);

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden">
      {/* Left: Function Expressions List */}
      <div
        className="w-[272px] shrink-0 border-r flex flex-col overflow-hidden"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--rule)",
        }}
      >
        <div
          className="px-3.5 py-2.5 border-b flex items-center justify-between"
          style={{ borderColor: "var(--rule)" }}
        >
          <span
            className="font-mono-tech text-[10px] tracking-[0.16em] uppercase"
            style={{ color: "var(--ink-muted)" }}
          >
            FUNCTIONS y = f(x)
          </span>
          <button
            type="button"
            onClick={addFunction}
            className="h-6 px-2 rounded-[2px] border flex items-center gap-1 font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink-primary)",
            }}
          >
            <Plus className="w-3 h-3 stroke-[1.5]" />
            <span>ADD</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
          {compiled.map(({ fn, error }) => (
            <div
              key={fn.id}
              className="p-2 rounded-[2px] border space-y-1.5"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: error ? "var(--accent)" : "var(--rule)",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-[1px] shrink-0"
                    style={{ backgroundColor: fn.color }}
                  />
                  <span
                    className="font-mono-tech text-[10.5px]"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    {fn.label}(x) =
                  </span>
                </div>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      setGraphFunctions((prev) =>
                        prev.map((item) =>
                          item.id === fn.id ? { ...item, visible: !item.visible } : item
                        )
                      )
                    }
                    className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{ color: fn.visible ? "var(--ink-secondary)" : "var(--ink-faint)" }}
                    title={fn.visible ? "Hide curve" : "Show curve"}
                  >
                    {fn.visible ? (
                      <Eye className="w-3 h-3 stroke-[1.4]" />
                    ) : (
                      <EyeOff className="w-3 h-3 stroke-[1.4]" />
                    )}
                  </button>
                  {functions.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setGraphFunctions((prev) => prev.filter((item) => item.id !== fn.id))
                      }
                      className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{ color: "var(--ink-faint)" }}
                      title="Remove function"
                    >
                      <Trash2 className="w-3 h-3 stroke-[1.4]" />
                    </button>
                  )}
                </div>
              </div>

              <input
                type="text"
                value={fn.expr}
                onChange={(e) => {
                  const val = e.target.value;
                  setGraphFunctions((prev) =>
                    prev.map((item) => (item.id === fn.id ? { ...item, expr: val } : item))
                  );
                }}
                placeholder="e.g. sin(x) * exp(-0.1*x^2)"
                className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[11.5px] outline-none placeholder:text-[var(--ink-faint)]"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--rule)",
                  color: "var(--ink-primary)",
                }}
              />

              {error && (
                <div
                  className="font-mono-tech text-[9.5px] truncate"
                  style={{ color: "var(--accent)" }}
                  title={error}
                >
                  {error}
                </div>
              )}
            </div>
          ))}
        </div>

        <div
          className="px-3.5 py-2 border-t font-mono-tech text-[9.5px] space-y-1"
          style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
        >
          <div>DRAG TO PAN · SCROLL TO ZOOM</div>
          <div>ANGLE MODE: {angleMode.toUpperCase()}</div>
        </div>
      </div>

      {/* Right: Interactive 2D Plot Canvas */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 relative">
        <div
          ref={containerRef}
          className="flex-1 min-h-0 relative overflow-hidden"
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => {
              panRef.current = null;
              setHoverPos(null);
            }}
            onWheel={handleWheel}
            className="w-full h-full block cursor-crosshair"
          />

          {/* Top-right Zoom / Reset Controls */}
          <div
            className="absolute top-3 right-3 flex items-center gap-1 p-1 rounded-[2px] border backdrop-blur-md"
            style={{
              backgroundColor: "var(--bg-glass)",
              borderColor: "var(--rule-strong)",
            }}
          >
            <button
              type="button"
              onClick={() =>
                setView((v) => ({ ...v, scale: Math.min(600, v.scale * 1.25) }))
              }
              className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
              title="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5 stroke-[1.4]" />
            </button>
            <button
              type="button"
              onClick={() =>
                setView((v) => ({ ...v, scale: Math.max(6, v.scale / 1.25) }))
              }
              className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
              title="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5 stroke-[1.4]" />
            </button>
            <button
              type="button"
              onClick={() => setView(DEFAULT_VIEW)}
              className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
              title="Reset view"
            >
              <RotateCcw className="w-3 h-3 stroke-[1.4]" />
            </button>
          </div>

          {/* Hover Curve Readout Strip */}
          {hoverReadout && hoverReadout.values.length > 0 && (
            <div
              className="absolute top-3 left-3 px-2.5 py-1.5 rounded-[2px] border backdrop-blur-md flex items-center flex-wrap gap-x-3 gap-y-1 font-mono-tech text-[10px] pointer-events-none"
              style={{
                backgroundColor: "var(--bg-glass)",
                borderColor: "var(--rule-strong)",
              }}
            >
              <span style={{ color: "var(--ink-muted)" }}>x = {hoverReadout.x}</span>
              {hoverReadout.values.map((v) => (
                <span key={v.id} className="flex items-center gap-1">
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: v.color }}
                  />
                  <span style={{ color: "var(--ink-secondary)" }}>
                    {v.label}={v.y}
                  </span>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
