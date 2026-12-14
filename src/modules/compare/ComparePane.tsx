import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import {
  ArrowLeftRight,
  Check,
  Columns2,
  Copy,
  GitCompare,
  Image as ImageIcon,
  Layers,
  Rows3,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import { isTauriRuntime } from "../../core/ipc";
import type { WorkspaceItem } from "../../core/types";
import { Button, SegmentedButton } from "../../core/ui";
import { readTextFile } from "../text-editor/api";
import { computeLineDiff, formatUnifiedPatch } from "./diff";
import { getCompareState, setCompareItems, setCompareSlot, subscribeCompare } from "./store";

interface ComparePaneProps {
  t: Dictionary;
  items: WorkspaceItem[];
}

export function ComparePane({ items }: ComparePaneProps) {
  const store = useSyncExternalStore(subscribeCompare, getCompareState);
  const [mode, setMode] = useState<"text" | "image">("text");
  const [textView, setTextView] = useState<"split" | "unified">("split");
  const [imageView, setImageView] = useState<"slider" | "side" | "onion">("slider");
  const [sliderPct, setSliderPct] = useState(50);
  const [onionPct, setOnionPct] = useState(50);
  const [ignoreWs, setIgnoreWs] = useState(false);

  const [leftText, setLeftText] = useState("");
  const [rightText, setRightText] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const comparableFiles = useMemo(
    () => items.filter((it) => it.category !== "folder"),
    [items]
  );

  // Auto-detect text vs image mode when items change
  useEffect(() => {
    if (store.leftItem?.category === "image" || store.rightItem?.category === "image") {
      setMode("image");
    } else if (store.leftItem || store.rightItem) {
      setMode("text");
    }
  }, [store.leftItem, store.rightItem]);

  // Load text files when selected
  useEffect(() => {
    if (mode !== "text") return;
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const [l, r] = await Promise.all([
          store.leftItem
            ? readTextFile(store.leftItem.path)
                .then((res) => res.content)
                .catch(() => "")
            : Promise.resolve(leftText),
          store.rightItem
            ? readTextFile(store.rightItem.path)
                .then((res) => res.content)
                .catch(() => "")
            : Promise.resolve(rightText),
        ]);
        if (!cancelled) {
          if (store.leftItem) setLeftText(l);
          if (store.rightItem) setRightText(r);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, store.leftItem?.path, store.rightItem?.path]);

  const diff = useMemo(
    () => computeLineDiff(leftText, rightText, ignoreWs),
    [leftText, rightText, ignoreWs]
  );

  const leftImgSrc = useMemo(() => {
    if (!store.leftItem || store.leftItem.category !== "image") return "";
    return isTauriRuntime() ? convertFileSrc(store.leftItem.path) : store.leftItem.path;
  }, [store.leftItem]);

  const rightImgSrc = useMemo(() => {
    if (!store.rightItem || store.rightItem.category !== "image") return "";
    return isTauriRuntime() ? convertFileSrc(store.rightItem.path) : store.rightItem.path;
  }, [store.rightItem]);

  const handleCopyPatch = () => {
    const patch = formatUnifiedPatch(
      store.leftItem?.name ?? "left.txt",
      store.rightItem?.name ?? "right.txt",
      diff.unified
    );
    void navigator.clipboard.writeText(patch).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };

  const sizeDeltaLabel = useMemo(() => {
    if (!store.leftItem || !store.rightItem) return null;
    const delta = store.rightItem.sizeBytes - store.leftItem.sizeBytes;
    const pct =
      store.leftItem.sizeBytes > 0
        ? Math.round((delta / store.leftItem.sizeBytes) * 100)
        : 0;
    const sign = delta > 0 ? "+" : "";
    return `${store.leftItem.sizeLabel} → ${store.rightItem.sizeLabel} (${sign}${pct}%)`;
  }, [store.leftItem, store.rightItem]);

  return (
    <div
      className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Header Bar */}
      <div
        className="h-[46px] shrink-0 px-4 border-b flex items-center justify-between gap-3 select-none"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-2.5">
          <GitCompare className="w-3.5 h-3.5 stroke-[1.4]" style={{ color: "var(--accent)" }} />
          <span className="text-[12.5px] font-light" style={{ color: "var(--ink-primary)" }}>
            Compare / Diff
          </span>
          <span className="font-mono-tech text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
            MOD.22 // 差分比較
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1">
            <SegmentedButton active={mode === "text"} onClick={() => setMode("text")}>
              Text / Code
            </SegmentedButton>
            <SegmentedButton active={mode === "image"} onClick={() => setMode("image")}>
              <ImageIcon className="w-3 h-3 mr-1 inline" />
              Image
            </SegmentedButton>
          </div>

          {mode === "text" && (
            <>
              <span className="w-[1px] h-4" style={{ backgroundColor: "var(--rule)" }} />
              <div className="flex items-center gap-1">
                <SegmentedButton active={textView === "split"} onClick={() => setTextView("split")}>
                  <Columns2 className="w-3 h-3 mr-1 inline" />
                  Split
                </SegmentedButton>
                <SegmentedButton active={textView === "unified"} onClick={() => setTextView("unified")}>
                  <Rows3 className="w-3 h-3 mr-1 inline" />
                  Unified
                </SegmentedButton>
              </div>
              <Button
                variant={ignoreWs ? "primary" : "ghost"}
                size="sm"
                onClick={() => setIgnoreWs((v) => !v)}
              >
                Ignore WS
              </Button>
              <Button variant="ghost" size="sm" onClick={handleCopyPatch}>
                {copied ? <Check className="w-3 h-3 mr-1" /> : <Copy className="w-3 h-3 mr-1" />}
                <span>{copied ? "Copied" : "Copy Patch"}</span>
              </Button>
            </>
          )}

          {mode === "image" && (
            <>
              <span className="w-[1px] h-4" style={{ backgroundColor: "var(--rule)" }} />
              <div className="flex items-center gap-1">
                <SegmentedButton active={imageView === "slider"} onClick={() => setImageView("slider")}>
                  Slider
                </SegmentedButton>
                <SegmentedButton active={imageView === "side"} onClick={() => setImageView("side")}>
                  Side-by-Side
                </SegmentedButton>
                <SegmentedButton active={imageView === "onion"} onClick={() => setImageView("onion")}>
                  <Layers className="w-3 h-3 mr-1 inline" />
                  Onion
                </SegmentedButton>
              </div>
            </>
          )}
        </div>
      </div>

      {/* File Selector Bar */}
      <div
        className="px-4 py-2 border-b flex flex-wrap items-center gap-2 text-[11.5px]"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--rule)" }}
      >
        <div className="flex-1 min-w-[200px] flex items-center gap-2">
          <span className="font-mono-tech text-[9.5px] uppercase" style={{ color: "var(--ink-muted)" }}>
            A (BEFORE)
          </span>
          <select
            value={store.leftItem?.id ?? ""}
            onChange={(e) => {
              const found = comparableFiles.find((it) => it.id === e.target.value) ?? null;
              setCompareSlot("left", found);
            }}
            className="flex-1 h-7 px-2 rounded-[2px] border bg-transparent font-mono-tech text-[11px] outline-none"
            style={{ borderColor: "var(--rule-strong)", color: "var(--ink-primary)" }}
          >
            <option value="">— Paste / Pick Left File —</option>
            {comparableFiles
              .filter((f) => (mode === "image" ? f.category === "image" : f.category !== "image"))
              .map((f) => (
                <option key={f.id} value={f.id} style={{ backgroundColor: "var(--bg-elevated)" }}>
                  {f.relPath || f.name}
                </option>
              ))}
          </select>
        </div>

        <Button
          variant="icon"
          size="sm"
          onClick={() => {
            setCompareItems(store.rightItem, store.leftItem);
            if (mode === "text" && !store.leftItem && !store.rightItem) {
              const tmp = leftText;
              setLeftText(rightText);
              setRightText(tmp);
            }
          }}
          title="Swap A ↔ B"
        >
          <ArrowLeftRight className="w-3.5 h-3.5" />
        </Button>

        <div className="flex-1 min-w-[200px] flex items-center gap-2">
          <span className="font-mono-tech text-[9.5px] uppercase" style={{ color: "var(--ink-muted)" }}>
            B (AFTER)
          </span>
          <select
            value={store.rightItem?.id ?? ""}
            onChange={(e) => {
              const found = comparableFiles.find((it) => it.id === e.target.value) ?? null;
              setCompareSlot("right", found);
            }}
            className="flex-1 h-7 px-2 rounded-[2px] border bg-transparent font-mono-tech text-[11px] outline-none"
            style={{ borderColor: "var(--rule-strong)", color: "var(--ink-primary)" }}
          >
            <option value="">— Paste / Pick Right File —</option>
            {comparableFiles
              .filter((f) => (mode === "image" ? f.category === "image" : f.category !== "image"))
              .map((f) => (
                <option key={f.id} value={f.id} style={{ backgroundColor: "var(--bg-elevated)" }}>
                  {f.relPath || f.name}
                </option>
              ))}
          </select>
        </div>

        {/* Summary Telemetry */}
        <div className="font-mono-tech text-[10.5px] flex items-center gap-2 ml-auto">
          {mode === "text" ? (
            <>
              <span style={{ color: "#22a06b" }}>+{diff.added}</span>
              <span style={{ color: "var(--accent)" }}>-{diff.removed}</span>
              <span style={{ color: "var(--ink-faint)" }}>={diff.unchanged}</span>
            </>
          ) : (
            sizeDeltaLabel && <span style={{ color: "var(--ink-secondary)" }}>{sizeDeltaLabel}</span>
          )}
        </div>
      </div>

      {/* Body */}
      {mode === "text" ? (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {!store.leftItem && !store.rightItem && (
            <div className="grid grid-cols-2 border-b h-[160px] shrink-0" style={{ borderColor: "var(--rule)" }}>
              <textarea
                value={leftText}
                onChange={(e) => setLeftText(e.target.value)}
                placeholder="Paste original text (A) or select a file above…"
                className="p-3 bg-transparent font-mono-tech text-[11.5px] resize-none outline-none border-r"
                style={{ borderColor: "var(--rule)", color: "var(--ink-primary)" }}
              />
              <textarea
                value={rightText}
                onChange={(e) => setRightText(e.target.value)}
                placeholder="Paste modified text (B) or select a file above…"
                className="p-3 bg-transparent font-mono-tech text-[11.5px] resize-none outline-none"
                style={{ color: "var(--ink-primary)" }}
              />
            </div>
          )}

          <div className="flex-1 overflow-auto font-mono-tech text-[11.5px] leading-[1.65]">
            {loading ? (
              <div className="p-6 text-center" style={{ color: "var(--ink-muted)" }}>
                LOADING FILES…
              </div>
            ) : textView === "unified" ? (
              <div className="min-w-full">
                {diff.unified.map((line, i) => {
                  const bg =
                    line.kind === "add"
                      ? "rgba(34, 160, 107, 0.12)"
                      : line.kind === "del"
                      ? "rgba(217, 56, 41, 0.12)"
                      : "transparent";
                  const prefix = line.kind === "add" ? "+" : line.kind === "del" ? "-" : " ";
                  return (
                    <div
                      key={i}
                      className="flex border-b border-transparent hover:bg-[var(--bg-hover)]"
                      style={{ backgroundColor: bg }}
                    >
                      <span
                        className="w-11 shrink-0 px-2 text-right select-none"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        {line.leftLine ?? ""}
                      </span>
                      <span
                        className="w-11 shrink-0 px-2 text-right select-none border-r"
                        style={{ color: "var(--ink-faint)", borderColor: "var(--rule)" }}
                      >
                        {line.rightLine ?? ""}
                      </span>
                      <span
                        className="w-5 shrink-0 text-center select-none"
                        style={{
                          color:
                            line.kind === "add"
                              ? "#22a06b"
                              : line.kind === "del"
                              ? "var(--accent)"
                              : "var(--ink-faint)",
                        }}
                      >
                        {prefix}
                      </span>
                      <span
                        className="flex-1 pr-4 whitespace-pre"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {line.text}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="min-w-full">
                {diff.split.map((row, i) => (
                  <div
                    key={i}
                    className="grid grid-cols-2 border-b"
                    style={{ borderColor: "rgba(128,128,128,0.06)" }}
                  >
                    <div
                      className="flex border-r min-w-0"
                      style={{
                        borderColor: "var(--rule)",
                        backgroundColor:
                          row.leftKind === "del" ? "rgba(217, 56, 41, 0.12)" : "transparent",
                      }}
                    >
                      <span
                        className="w-11 shrink-0 px-2 text-right select-none"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        {row.leftNum ?? ""}
                      </span>
                      <span
                        className="flex-1 px-2 whitespace-pre overflow-x-hidden text-ellipsis"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {row.leftText}
                      </span>
                    </div>
                    <div
                      className="flex min-w-0"
                      style={{
                        backgroundColor:
                          row.rightKind === "add" ? "rgba(34, 160, 107, 0.12)" : "transparent",
                      }}
                    >
                      <span
                        className="w-11 shrink-0 px-2 text-right select-none"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        {row.rightNum ?? ""}
                      </span>
                      <span
                        className="flex-1 px-2 whitespace-pre overflow-x-hidden text-ellipsis"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {row.rightText}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Image Comparison Viewport */
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden p-5 gap-4">
          {!leftImgSrc || !rightImgSrc ? (
            <div className="m-auto text-center space-y-2">
              <ImageIcon className="w-8 h-8 mx-auto stroke-[1.1]" style={{ color: "var(--ink-faint)" }} />
              <div className="text-[12.5px] font-light" style={{ color: "var(--ink-secondary)" }}>
                Select two images above (or multi-select 2 images in Explorer → Compare)
              </div>
            </div>
          ) : imageView === "side" ? (
            <div className="flex-1 grid grid-cols-2 gap-4 min-h-0">
              <div className="border rounded-[2px] p-3 flex flex-col items-center justify-center overflow-hidden" style={{ borderColor: "var(--rule)" }}>
                <div className="font-mono-tech text-[10px] mb-2" style={{ color: "var(--ink-muted)" }}>
                  A · {store.leftItem?.name} ({store.leftItem?.sizeLabel})
                </div>
                <img src={leftImgSrc} alt="Before" className="max-w-full max-h-full object-contain" />
              </div>
              <div className="border rounded-[2px] p-3 flex flex-col items-center justify-center overflow-hidden" style={{ borderColor: "var(--rule)" }}>
                <div className="font-mono-tech text-[10px] mb-2" style={{ color: "var(--ink-muted)" }}>
                  B · {store.rightItem?.name} ({store.rightItem?.sizeLabel})
                </div>
                <img src={rightImgSrc} alt="After" className="max-w-full max-h-full object-contain" />
              </div>
            </div>
          ) : imageView === "onion" ? (
            <div className="flex-1 flex flex-col items-center gap-3 min-h-0">
              <div className="flex items-center gap-3 font-mono-tech text-[10.5px]">
                <span style={{ color: "var(--ink-muted)" }}>A 0%</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={onionPct}
                  onChange={(e) => setOnionPct(Number(e.target.value))}
                  className="w-64 accent-[var(--accent)]"
                />
                <span style={{ color: "var(--ink-muted)" }}>B {onionPct}%</span>
              </div>
              <div className="relative flex-1 w-full flex items-center justify-center overflow-hidden border rounded-[2px]" style={{ borderColor: "var(--rule)" }}>
                <img src={leftImgSrc} alt="Before" className="max-w-full max-h-full object-contain" />
                <img
                  src={rightImgSrc}
                  alt="After"
                  className="absolute max-w-full max-h-full object-contain pointer-events-none"
                  style={{ opacity: onionPct / 100 }}
                />
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center gap-3 min-h-0">
              <div className="flex items-center gap-3 font-mono-tech text-[10.5px]">
                <span style={{ color: "var(--ink-muted)" }}>BEFORE ({sliderPct}%)</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={sliderPct}
                  onChange={(e) => setSliderPct(Number(e.target.value))}
                  className="w-72 accent-[var(--accent)]"
                />
                <span style={{ color: "var(--ink-muted)" }}>AFTER ({100 - sliderPct}%)</span>
              </div>
              <div
                className="relative flex-1 w-full max-w-[1100px] border rounded-[2px] overflow-hidden flex items-center justify-center select-none"
                style={{ borderColor: "var(--rule-strong)", backgroundColor: "var(--bg-surface)" }}
                onMouseMove={(e) => {
                  if (e.buttons !== 1) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const pct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
                  setSliderPct(Math.round(pct));
                }}
              >
                <img
                  src={rightImgSrc}
                  alt="After"
                  draggable={false}
                  className="max-w-full max-h-full object-contain pointer-events-none"
                />
                <div
                  className="absolute inset-0 flex items-center justify-center overflow-hidden pointer-events-none"
                  style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
                >
                  <img
                    src={leftImgSrc}
                    alt="Before"
                    draggable={false}
                    className="max-w-full max-h-full object-contain"
                  />
                </div>
                <div
                  className="absolute top-0 bottom-0 w-[2px] pointer-events-none"
                  style={{ left: `${sliderPct}%`, backgroundColor: "var(--accent)" }}
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
