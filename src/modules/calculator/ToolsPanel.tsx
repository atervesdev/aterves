import { useMemo, useState } from "react";
import {
  ArrowLeftRight,
  Binary,
  Check,
  Copy,
  Film,
  Scale,
} from "lucide-react";
import { formatNumber } from "./engine";

type ToolTabId = "programmer" | "units" | "media";
type ConverterCategory = "data" | "length" | "mass" | "time" | "temp";

interface UnitDef {
  id: string;
  label: string;
  factor: number; // multiplier to base unit
}

const UNIT_GROUPS: Record<Exclude<ConverterCategory, "temp">, UnitDef[]> = {
  data: [
    { id: "B", label: "Bytes (B)", factor: 1 },
    { id: "KB", label: "Kilobytes (KB)", factor: 1e3 },
    { id: "MB", label: "Megabytes (MB)", factor: 1e6 },
    { id: "GB", label: "Gigabytes (GB)", factor: 1e9 },
    { id: "TB", label: "Terabytes (TB)", factor: 1e12 },
    { id: "KiB", label: "Kibibytes (KiB)", factor: 1024 },
    { id: "MiB", label: "Mebibytes (MiB)", factor: 1024 ** 2 },
    { id: "GiB", label: "Gibibytes (GiB)", factor: 1024 ** 3 },
  ],
  length: [
    { id: "mm", label: "Millimeters (mm)", factor: 0.001 },
    { id: "cm", label: "Centimeters (cm)", factor: 0.01 },
    { id: "m", label: "Meters (m)", factor: 1 },
    { id: "km", label: "Kilometers (km)", factor: 1000 },
    { id: "in", label: "Inches (in)", factor: 0.0254 },
    { id: "ft", label: "Feet (ft)", factor: 0.3048 },
    { id: "mi", label: "Miles (mi)", factor: 1609.344 },
  ],
  mass: [
    { id: "mg", label: "Milligrams (mg)", factor: 0.001 },
    { id: "g", label: "Grams (g)", factor: 1 },
    { id: "kg", label: "Kilograms (kg)", factor: 1000 },
    { id: "oz", label: "Ounces (oz)", factor: 28.349523125 },
    { id: "lb", label: "Pounds (lb)", factor: 453.59237 },
  ],
  time: [
    { id: "ms", label: "Milliseconds (ms)", factor: 0.001 },
    { id: "s", label: "Seconds (s)", factor: 1 },
    { id: "min", label: "Minutes (min)", factor: 60 },
    { id: "hr", label: "Hours (hr)", factor: 3600 },
    { id: "day", label: "Days (d)", factor: 86400 },
  ],
};

const TEMP_UNITS = [
  { id: "C", label: "Celsius (°C)" },
  { id: "F", label: "Fahrenheit (°F)" },
  { id: "K", label: "Kelvin (K)" },
];

const RES_PRESETS = [
  { label: "4K UHD", w: "3840", h: "2160" },
  { label: "1440p", w: "2560", h: "1440" },
  { label: "1080p", w: "1920", h: "1080" },
  { label: "9:16", w: "1080", h: "1920" },
  { label: "1:1", w: "1080", h: "1080" },
];

const FPS_PRESETS = ["23.976", "24", "30", "60", "120"];

function convertTemp(value: number, from: string, to: string): number {
  let c = value;
  if (from === "F") c = ((value - 32) * 5) / 9;
  else if (from === "K") c = value - 273.15;

  if (to === "F") return (c * 9) / 5 + 32;
  if (to === "K") return c + 273.15;
  return c;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function ToolsPanel() {
  const [activeTool, setActiveTool] = useState<ToolTabId>("programmer");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyText = (key: string, val: string) => {
    void navigator.clipboard?.writeText(val);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1100);
  };

  // 1. Programmer / Bitwise state
  const [bitWidth, setBitWidth] = useState<8 | 16 | 32>(16);
  const [progVal, setProgVal] = useState<number>(255);
  const [maskInput, setMaskInput] = useState<string>("0x0F");

  const mask = bitWidth === 32 ? 0xffffffff : (1 << bitWidth) - 1;
  const maskedVal = (progVal & mask) >>> 0;

  const signedVal = useMemo(() => {
    const signBit = 1 << (bitWidth - 1);
    if (bitWidth === 32) return maskedVal | 0;
    return (maskedVal & signBit) !== 0 ? maskedVal - (1 << bitWidth) : maskedVal;
  }, [maskedVal, bitWidth]);

  const parsedB = useMemo(() => {
    const trimmed = maskInput.trim();
    if (!trimmed) return 0;
    const n = /^0x/i.test(trimmed)
      ? parseInt(trimmed.slice(2), 16)
      : /^0b/i.test(trimmed)
      ? parseInt(trimmed.slice(2), 2)
      : parseInt(trimmed, 10);
    return Number.isNaN(n) ? 0 : (n & mask) >>> 0;
  }, [maskInput, mask]);

  const setFromBase = (raw: string, radix: 16 | 10 | 8 | 2) => {
    const cleaned = raw.replace(/[\s_]/g, "");
    if (!cleaned) {
      setProgVal(0);
      return;
    }
    const parsed = parseInt(cleaned, radix);
    if (!Number.isNaN(parsed)) {
      setProgVal((parsed & mask) >>> 0);
    }
  };

  const toggleBit = (bitIndex: number) => {
    setProgVal(((maskedVal ^ (1 << bitIndex)) & mask) >>> 0);
  };

  const bitIndices = useMemo(
    () => Array.from({ length: bitWidth }, (_, i) => bitWidth - 1 - i),
    [bitWidth]
  );

  const hexStr = maskedVal.toString(16).toUpperCase();
  const decStr = maskedVal.toString(10);
  const octStr = maskedVal.toString(8);
  const binStr = maskedVal.toString(2).padStart(bitWidth, "0");

  // 2. Unit converter state
  const [unitCat, setUnitCat] = useState<ConverterCategory>("data");
  const [unitAmount, setUnitAmount] = useState("1024");
  const [fromUnit, setFromUnit] = useState("MB");
  const [toUnit, setToUnit] = useState("GiB");

  const unitList = useMemo(
    () => (unitCat === "temp" ? TEMP_UNITS : UNIT_GROUPS[unitCat]),
    [unitCat]
  );

  const handleCategoryChange = (next: ConverterCategory) => {
    setUnitCat(next);
    if (next === "temp") {
      setFromUnit("C");
      setToUnit("F");
      setUnitAmount("24");
    } else {
      const list = UNIT_GROUPS[next];
      setFromUnit(list[1]?.id ?? list[0].id);
      setToUnit(list[2]?.id ?? list[0].id);
      setUnitAmount("1");
    }
  };

  const allUnitConversions = useMemo(() => {
    const num = Number(unitAmount);
    if (Number.isNaN(num)) {
      return unitList.map((u) => ({ ...u, formatted: "—", raw: "" }));
    }
    if (unitCat === "temp") {
      return TEMP_UNITS.map((u) => {
        const val = convertTemp(num, fromUnit, u.id);
        return {
          ...u,
          formatted: formatNumber(val, { grouping: true, maxDecimals: 4 }),
          raw: formatNumber(val, { grouping: false, maxDecimals: 6 }),
        };
      });
    }
    const list = UNIT_GROUPS[unitCat];
    const fromDef = list.find((u) => u.id === fromUnit) ?? list[0];
    return list.map((u) => {
      const val = (num * fromDef.factor) / u.factor;
      return {
        ...u,
        formatted: formatNumber(val, { grouping: true, maxDecimals: 6 }),
        raw: formatNumber(val, { grouping: false, maxDecimals: 8 }),
      };
    });
  }, [unitAmount, unitCat, fromUnit, unitList]);

  const primaryUnitResult =
    allUnitConversions.find((u) => u.id === toUnit)?.formatted ?? "—";

  // 3. Creator / Media Specs state
  const [resW, setResW] = useState("1920");
  const [resH, setResH] = useState("1080");
  const [targetW, setTargetW] = useState("1280");
  const [bitrateMbps, setBitrateMbps] = useState("8");
  const [durationSec, setDurationSec] = useState("120");
  const [targetMb, setTargetMb] = useState("25");
  const [fps, setFps] = useState("60");

  const mediaCalc = useMemo(() => {
    const w = Math.max(1, Number(resW) || 1);
    const h = Math.max(1, Number(resH) || 1);
    const tw = Math.max(1, Number(targetW) || 1);
    const g = gcd(w, h);
    const scaledH = Math.round((tw * h) / w);
    const mp = (w * h) / 1e6;

    const mbps = Math.max(0, Number(bitrateMbps) || 0);
    const dur = Math.max(1, Number(durationSec) || 1);
    const estMB = (mbps * dur) / 8;
    const tMb = Math.max(0.1, Number(targetMb) || 0.1);
    const recMbps = (tMb * 8) / dur;

    const fpsNum = Math.max(1, Number(fps) || 1);
    const msPerFrame = 1000 / fpsNum;
    const totalFrames = Math.round(dur * fpsNum);
    const shutterDen = Math.round(fpsNum * 2);

    // Aspect preview box dimensions (fit inside 168x108)
    const ratio = w / h;
    let boxW = 160;
    let boxH = Math.round(boxW / ratio);
    if (boxH > 100) {
      boxH = 100;
      boxW = Math.round(boxH * ratio);
    }

    return {
      ratio: `${Math.round(w / g)}:${Math.round(h / g)}`,
      decimalRatio: formatNumber(ratio, { maxDecimals: 3 }),
      scaledH,
      mp: formatNumber(mp, { maxDecimals: 2 }),
      totalPx: formatNumber(w * h, { grouping: true }),
      estMB: formatNumber(estMB, { grouping: true, maxDecimals: 2 }),
      estGB: formatNumber(estMB / 1024, { maxDecimals: 3 }),
      recMbps: formatNumber(recMbps, { maxDecimals: 2 }),
      msPerFrame: formatNumber(msPerFrame, { maxDecimals: 2 }),
      totalFrames: formatNumber(totalFrames, { grouping: true }),
      shutter: `1/${shutterDen}s`,
      boxW: Math.max(28, boxW),
      boxH: Math.max(28, boxH),
    };
  }, [resW, resH, targetW, bitrateMbps, durationSec, targetMb, fps]);

  const toolItems: {
    id: ToolTabId;
    code: string;
    title: string;
    preview: string;
    icon: typeof Binary;
  }[] = [
    {
      id: "programmer",
      code: "01",
      title: "Programmer & Bitwise",
      preview: `0x${hexStr} · ${decStr}`,
      icon: Binary,
    },
    {
      id: "units",
      code: "02",
      title: "Unit Converter",
      preview: `${unitAmount || "0"} ${fromUnit} → ${primaryUnitResult} ${toUnit}`,
      icon: Scale,
    },
    {
      id: "media",
      code: "03",
      title: "Studio Media Math",
      preview: `${mediaCalc.ratio} · ${mediaCalc.estMB} MB`,
      icon: Film,
    },
  ];

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden">
      {/* Left Master Tool Rail (matches Graph's clean split-pane weight) */}
      <aside
        className="w-[252px] shrink-0 border-r flex flex-col overflow-hidden select-none"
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
            className="font-mono-tech text-[9.5px] tracking-[0.16em] uppercase"
            style={{ color: "var(--ink-muted)" }}
          >
            UTILITIES (03)
          </span>
          <span
            className="font-mono-tech text-[9px]"
            style={{ color: "var(--ink-faint)" }}
          >
            TOOLS
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
          {toolItems.map((item) => {
            const Icon = item.icon;
            const active = activeTool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTool(item.id)}
                className="w-full p-2.5 rounded-[2px] border text-left transition-colors cursor-pointer space-y-1 relative"
                style={{
                  backgroundColor: active
                    ? "var(--bg-elevated)"
                    : "transparent",
                  borderColor: active ? "var(--rule-strong)" : "var(--rule)",
                }}
              >
                {active && (
                  <span
                    className="absolute left-0 top-1.5 bottom-1.5 w-[2px]"
                    style={{ backgroundColor: "var(--accent)" }}
                  />
                )}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="font-mono-tech text-[9.5px] shrink-0"
                      style={{
                        color: active ? "var(--accent)" : "var(--ink-faint)",
                      }}
                    >
                      {item.code}
                    </span>
                    <Icon
                      className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                      style={{
                        color: active
                          ? "var(--accent)"
                          : "var(--ink-muted)",
                      }}
                    />
                    <span
                      className="text-[12px] truncate"
                      style={{
                        color: active
                          ? "var(--ink-primary)"
                          : "var(--ink-secondary)",
                        fontWeight: active ? 400 : 300,
                      }}
                    >
                      {item.title}
                    </span>
                  </div>
                </div>
                <div
                  className="pl-[26px] font-mono-tech text-[10px] truncate"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {item.preview}
                </div>
              </button>
            );
          })}
        </div>

        <div
          className="px-3.5 py-2.5 border-t font-mono-tech text-[9.5px]"
          style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
        >
          CLICK ANY VALUE TO COPY
        </div>
      </aside>

      {/* Right Full-Bleed Detail Stage */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        {/* TOOL 01: PROGRAMMER & BITWISE */}
        {activeTool === "programmer" && (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {/* Top Bar: Width + Signed/Unsigned + Shift/Unary Ops */}
            <div
              className="px-6 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--rule)",
              }}
            >
              <div className="flex items-center gap-2">
                {([8, 16, 32] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setBitWidth(w)}
                    className="h-6 px-2.5 rounded-[2px] border font-mono-tech text-[10px] cursor-pointer transition-colors"
                    style={{
                      borderColor:
                        bitWidth === w ? "var(--accent)" : "var(--rule)",
                      backgroundColor:
                        bitWidth === w
                          ? "var(--accent-soft)"
                          : "var(--bg-elevated)",
                      color:
                        bitWidth === w ? "var(--accent)" : "var(--ink-muted)",
                    }}
                  >
                    {w}-BIT
                  </button>
                ))}
                <span
                  className="ml-2 font-mono-tech text-[10.5px]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  SIGNED: <strong style={{ color: "var(--ink-primary)", fontWeight: 400 }}>{signedVal}</strong>
                </span>
              </div>

              <div className="flex items-center flex-wrap gap-1.5">
                {[
                  { label: "<< 1", fn: () => setProgVal(((maskedVal << 1) & mask) >>> 0) },
                  { label: ">> 1", fn: () => setProgVal((maskedVal >>> 1) >>> 0) },
                  { label: "NOT ~", fn: () => setProgVal(((~maskedVal) & mask) >>> 0) },
                  { label: "+1", fn: () => setProgVal(((maskedVal + 1) & mask) >>> 0) },
                  { label: "−1", fn: () => setProgVal(((maskedVal - 1) & mask) >>> 0) },
                  { label: "ALL 1s", fn: () => setProgVal(mask >>> 0) },
                  { label: "ZERO", fn: () => setProgVal(0) },
                ].map((op) => (
                  <button
                    key={op.label}
                    type="button"
                    onClick={op.fn}
                    className="h-6 px-2 rounded-[2px] border font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--rule)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    {op.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Interactive Bit Grid Stage */}
            <div
              className="px-6 py-5 border-b shrink-0 space-y-2.5"
              style={{ borderColor: "var(--rule)" }}
            >
              <div className="flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em] uppercase">
                <span style={{ color: "var(--ink-faint)" }}>
                  BIT REGISTER — CLICK BITS TO TOGGLE
                </span>
                <span style={{ color: "var(--ink-muted)" }}>
                  0b{binStr.replace(/(.{4})(?=.)/g, "$1_")}
                </span>
              </div>
              <div className="flex flex-wrap gap-y-3 gap-x-4">
                {Array.from({ length: bitWidth / 4 }, (_, nibbleIdx) => {
                  const startBit = bitWidth - 1 - nibbleIdx * 4;
                  const slice = bitIndices.slice(
                    nibbleIdx * 4,
                    nibbleIdx * 4 + 4
                  );
                  return (
                    <div key={startBit} className="space-y-1">
                      <div
                        className="font-mono-tech text-[8.5px] flex justify-between px-0.5"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        <span>{startBit}</span>
                        <span>{startBit - 3}</span>
                      </div>
                      <div className="flex gap-1">
                        {slice.map((bitIdx) => {
                          const on = ((maskedVal >>> bitIdx) & 1) === 1;
                          return (
                            <button
                              key={bitIdx}
                              type="button"
                              onClick={() => toggleBit(bitIdx)}
                              className="w-7 h-8 rounded-[2px] border font-mono-tech text-[12px] cursor-pointer transition-colors"
                              style={{
                                backgroundColor: on
                                  ? "var(--accent)"
                                  : "var(--bg-surface)",
                                borderColor: on
                                  ? "var(--accent)"
                                  : "var(--rule)",
                                color: on
                                  ? "var(--accent-ink)"
                                  : "var(--ink-faint)",
                              }}
                              title={`Bit ${bitIdx} (2^${bitIdx} = ${2 ** bitIdx})`}
                            >
                              {on ? "1" : "0"}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bottom 2-Column Split: Bases | Bitwise Operand B */}
            <div className="flex-1 flex min-h-0 overflow-y-auto">
              {/* Left: Editable Base Inputs */}
              <div
                className="flex-1 p-6 border-r space-y-3"
                style={{ borderColor: "var(--rule)" }}
              >
                <div
                  className="font-mono-tech text-[9.5px] tracking-[0.16em] uppercase"
                  style={{ color: "var(--ink-faint)" }}
                >
                  BASE REPRESENTATIONS (A)
                </div>

                <div className="space-y-2">
                  {(
                    [
                      { key: "HEX", prefix: "0x", val: hexStr, radix: 16 as const },
                      { key: "DEC", prefix: "", val: decStr, radix: 10 as const },
                      { key: "OCT", prefix: "0o", val: octStr, radix: 8 as const },
                      { key: "BIN", prefix: "0b", val: binStr, radix: 2 as const },
                    ]
                  ).map((row) => (
                    <div
                      key={row.key}
                      className="flex items-center gap-2.5 px-3 h-10 rounded-[2px] border"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--rule)",
                      }}
                    >
                      <span
                        className="font-mono-tech text-[10.5px] w-9 shrink-0"
                        style={{ color: "var(--accent)" }}
                      >
                        {row.key}
                      </span>
                      <input
                        type="text"
                        value={row.val}
                        onChange={(e) => setFromBase(e.target.value, row.radix)}
                        className="flex-1 min-w-0 bg-transparent font-mono-tech text-[13px] outline-none"
                        style={{ color: "var(--ink-primary)" }}
                      />
                      <button
                        type="button"
                        onClick={() => copyText(row.key, `${row.prefix}${row.val}`)}
                        className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                        style={{
                          color:
                            copiedKey === row.key
                              ? "var(--accent)"
                              : "var(--ink-faint)",
                        }}
                        title={`Copy ${row.key}`}
                      >
                        {copiedKey === row.key ? (
                          <Check className="w-3 h-3 stroke-[1.6]" />
                        ) : (
                          <Copy className="w-3 h-3 stroke-[1.35]" />
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Right: Bitwise Mask / Operand B Lab */}
              <div className="w-[320px] shrink-0 p-6 space-y-3">
                <div
                  className="font-mono-tech text-[9.5px] tracking-[0.16em] uppercase"
                  style={{ color: "var(--ink-faint)" }}
                >
                  BITWISE MASK LAB (B)
                </div>

                <div
                  className="flex items-center gap-2 px-3 h-9 rounded-[2px] border"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--rule-strong)",
                  }}
                >
                  <span
                    className="font-mono-tech text-[10px]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    B =
                  </span>
                  <input
                    type="text"
                    value={maskInput}
                    onChange={(e) => setMaskInput(e.target.value)}
                    placeholder="0x0F, 0b1111, or 15"
                    className="flex-1 min-w-0 bg-transparent font-mono-tech text-[12.5px] outline-none"
                    style={{ color: "var(--ink-primary)" }}
                  />
                </div>

                <div className="space-y-1.5 pt-1">
                  {[
                    { label: "A AND B", val: ((maskedVal & parsedB) & mask) >>> 0 },
                    { label: "A OR B", val: ((maskedVal | parsedB) & mask) >>> 0 },
                    { label: "A XOR B", val: ((maskedVal ^ parsedB) & mask) >>> 0 },
                  ].map((res) => (
                    <div
                      key={res.label}
                      className="px-3 py-2 rounded-[2px] border flex items-center justify-between gap-2 font-mono-tech text-[11px]"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--rule)",
                      }}
                    >
                      <div>
                        <div
                          className="text-[9.5px]"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {res.label}
                        </div>
                        <div style={{ color: "var(--ink-primary)" }}>
                          0x{res.val.toString(16).toUpperCase()}{" "}
                          <span style={{ color: "var(--ink-muted)" }}>
                            ({res.val})
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setProgVal(res.val)}
                        className="h-6 px-2 rounded-[2px] border text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{
                          borderColor: "var(--rule)",
                          color: "var(--accent)",
                        }}
                      >
                        APPLY
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TOOL 02: UNIT CONVERTER */}
        {activeTool === "units" && (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {/* Category Bar */}
            <div
              className="px-6 py-3 border-b flex items-center justify-between gap-3 shrink-0"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--rule)",
              }}
            >
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: "data", label: "DATA SIZE" },
                    { id: "length", label: "LENGTH" },
                    { id: "mass", label: "MASS" },
                    { id: "time", label: "TIME" },
                    { id: "temp", label: "TEMPERATURE" },
                  ] as { id: ConverterCategory; label: string }[]
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => handleCategoryChange(cat.id)}
                    className="h-6 px-2.5 rounded-[2px] border font-mono-tech text-[10px] cursor-pointer transition-colors"
                    style={{
                      borderColor:
                        unitCat === cat.id ? "var(--accent)" : "var(--rule)",
                      backgroundColor:
                        unitCat === cat.id
                          ? "var(--accent-soft)"
                          : "var(--bg-elevated)",
                      color:
                        unitCat === cat.id
                          ? "var(--accent)"
                          : "var(--ink-muted)",
                    }}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Primary Conversion Stage */}
            <div
              className="px-6 py-5 border-b shrink-0"
              style={{ borderColor: "var(--rule)" }}
            >
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
                {/* Input side */}
                <div className="space-y-1.5">
                  <select
                    value={fromUnit}
                    onChange={(e) => setFromUnit(e.target.value)}
                    className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[11px] outline-none"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--rule)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    {unitList.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    value={unitAmount}
                    onChange={(e) => setUnitAmount(e.target.value)}
                    className="w-full h-12 px-3 rounded-[2px] border font-mono-tech text-[22px] font-light outline-none"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--rule-strong)",
                      color: "var(--ink-primary)",
                    }}
                  />
                </div>

                {/* Swap Button */}
                <button
                  type="button"
                  onClick={() => {
                    const prevFrom = fromUnit;
                    setFromUnit(toUnit);
                    setToUnit(prevFrom);
                  }}
                  className="mt-5 w-9 h-9 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--rule-strong)",
                    color: "var(--ink-secondary)",
                  }}
                  title="Swap units"
                >
                  <ArrowLeftRight className="w-4 h-4 stroke-[1.35]" />
                </button>

                {/* Output side */}
                <div className="space-y-1.5">
                  <select
                    value={toUnit}
                    onChange={(e) => setToUnit(e.target.value)}
                    className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[11px] outline-none"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--rule)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    {unitList.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => copyText("unit-main", primaryUnitResult)}
                    className="w-full h-12 px-3 rounded-[2px] border flex items-center justify-between gap-2 font-mono-tech text-[22px] font-light cursor-pointer hover:bg-[var(--bg-hover)] transition-colors"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--rule-strong)",
                      color: "var(--accent)",
                    }}
                    title="Click to copy"
                  >
                    <span className="truncate">{primaryUnitResult}</span>
                    {copiedKey === "unit-main" ? (
                      <Check className="w-4 h-4 stroke-[1.6] shrink-0" />
                    ) : (
                      <Copy
                        className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                        style={{ color: "var(--ink-faint)" }}
                      />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Full-Bleed All-Units Reference Table */}
            <div className="flex-1 overflow-y-auto px-6 py-4">
              <div
                className="font-mono-tech text-[9.5px] tracking-[0.16em] uppercase mb-2.5"
                style={{ color: "var(--ink-faint)" }}
              >
                ALL EQUIVALENTS ({unitCat.toUpperCase()})
              </div>
              <div
                className="border rounded-[2px] divide-y"
                style={{
                  borderColor: "var(--rule)",
                  backgroundColor: "var(--bg-surface)",
                }}
              >
                {allUnitConversions.map((row) => {
                  const isSelected = row.id === toUnit;
                  const isCopied = copiedKey === `u-${row.id}`;
                  return (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() => copyText(`u-${row.id}`, row.raw)}
                      className="w-full px-4 py-2.5 flex items-center justify-between gap-4 hover:bg-[var(--bg-hover)] cursor-pointer transition-colors text-left"
                      style={{ borderColor: "var(--rule)" }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="font-mono-tech text-[10px] w-10 shrink-0"
                          style={{
                            color: isSelected
                              ? "var(--accent)"
                              : "var(--ink-faint)",
                          }}
                        >
                          {row.id}
                        </span>
                        <span
                          className="text-[12px] font-light truncate"
                          style={{ color: "var(--ink-secondary)" }}
                        >
                          {row.label}
                        </span>
                      </div>
                      <span
                        className="font-mono-tech text-[13px] shrink-0"
                        style={{
                          color: isCopied || isSelected
                            ? "var(--accent)"
                            : "var(--ink-primary)",
                        }}
                      >
                        {isCopied ? "COPIED" : row.formatted}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TOOL 03: STUDIO MEDIA MATH (2-Column Full-Height Split) */}
        {activeTool === "media" && (
          <div className="flex-1 flex min-h-0 overflow-hidden">
            {/* Left Column: Resolution, Aspect Ratio & Blueprint Preview */}
            <div
              className="flex-1 p-6 border-r overflow-y-auto space-y-5"
              style={{ borderColor: "var(--rule)" }}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="font-mono-tech text-[10px] tracking-[0.16em] uppercase"
                  style={{ color: "var(--ink-muted)" }}
                >
                  RESOLUTION &amp; ASPECT RATIO
                </span>
                <div className="flex items-center gap-1 flex-wrap">
                  {RES_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setResW(p.w);
                        setResH(p.h);
                      }}
                      className="h-5 px-1.5 rounded-[2px] border font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{
                        borderColor:
                          resW === p.w && resH === p.h
                            ? "var(--accent)"
                            : "var(--rule)",
                        color:
                          resW === p.w && resH === p.h
                            ? "var(--accent)"
                            : "var(--ink-muted)",
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Visual Aspect Frame Blueprint */}
              <div
                className="h-[144px] rounded-[2px] border flex items-center justify-center relative"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--rule)",
                }}
              >
                <div
                  className="border flex flex-col items-center justify-center gap-0.5 transition-all duration-150"
                  style={{
                    width: mediaCalc.boxW,
                    height: mediaCalc.boxH,
                    borderColor: "var(--accent)",
                    backgroundColor: "var(--accent-soft)",
                  }}
                >
                  <span
                    className="font-mono-tech text-[13px]"
                    style={{ color: "var(--accent)" }}
                  >
                    {mediaCalc.ratio}
                  </span>
                  <span
                    className="font-mono-tech text-[9.5px]"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    {resW}×{resH}
                  </span>
                </div>
                <span
                  className="absolute bottom-2 right-3 font-mono-tech text-[9.5px]"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {mediaCalc.decimalRatio}:1 · {mediaCalc.mp} MP
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <LabeledNum label="SOURCE WIDTH" value={resW} onChange={setResW} />
                <LabeledNum label="SOURCE HEIGHT" value={resH} onChange={setResH} />
                <LabeledNum
                  label="SCALE TARGET W"
                  value={targetW}
                  onChange={setTargetW}
                />
              </div>

              <div
                className="border rounded-[2px] divide-y font-mono-tech text-[11.5px]"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--rule)",
                }}
              >
                <ReadoutRow
                  label="SCALED DIMENSIONS"
                  value={`${targetW} × ${mediaCalc.scaledH} px`}
                  accent
                  copied={copiedKey === "scaled"}
                  onCopy={() =>
                    copyText("scaled", `${targetW}x${mediaCalc.scaledH}`)
                  }
                />
                <ReadoutRow
                  label="TOTAL PIXELS"
                  value={`${mediaCalc.totalPx} (${mediaCalc.mp} MP)`}
                  copied={copiedKey === "px"}
                  onCopy={() => copyText("px", mediaCalc.totalPx)}
                />
              </div>
            </div>

            {/* Right Column: Bitrate, File Size & Frame Timing */}
            <div className="flex-1 p-6 overflow-y-auto space-y-5">
              <div className="flex items-center justify-between gap-2">
                <span
                  className="font-mono-tech text-[10px] tracking-[0.16em] uppercase"
                  style={{ color: "var(--ink-muted)" }}
                >
                  BITRATE, FILE SIZE &amp; FPS
                </span>
                <div className="flex items-center gap-1">
                  {[
                    { label: "8 MB", mb: "8" },
                    { label: "25 MB", mb: "25" },
                    { label: "50 MB", mb: "50" },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setTargetMb(p.mb)}
                      className="h-5 px-1.5 rounded-[2px] border font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{
                        borderColor:
                          targetMb === p.mb ? "var(--accent)" : "var(--rule)",
                        color:
                          targetMb === p.mb
                            ? "var(--accent)"
                            : "var(--ink-muted)",
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <LabeledNum
                  label="BITRATE (MBPS)"
                  value={bitrateMbps}
                  onChange={setBitrateMbps}
                />
                <LabeledNum
                  label="DURATION (SEC)"
                  value={durationSec}
                  onChange={setDurationSec}
                />
                <LabeledNum
                  label="TARGET SIZE (MB)"
                  value={targetMb}
                  onChange={setTargetMb}
                />
              </div>

              <div
                className="border rounded-[2px] divide-y font-mono-tech text-[11.5px]"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--rule)",
                }}
              >
                <ReadoutRow
                  label="ESTIMATED FILE SIZE"
                  value={`${mediaCalc.estMB} MB (${mediaCalc.estGB} GB)`}
                  accent
                  copied={copiedKey === "mb"}
                  onCopy={() => copyText("mb", mediaCalc.estMB)}
                />
                <ReadoutRow
                  label={`BITRATE FOR ${targetMb} MB`}
                  value={`${mediaCalc.recMbps} Mbps`}
                  copied={copiedKey === "rec"}
                  onCopy={() => copyText("rec", mediaCalc.recMbps)}
                />
              </div>

              {/* Frame Timing */}
              <div
                className="pt-4 border-t space-y-3"
                style={{ borderColor: "var(--rule)" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="font-mono-tech text-[10px] tracking-[0.16em] uppercase"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    FRAME TIMING
                  </span>
                  <div className="flex items-center gap-1">
                    {FPS_PRESETS.map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setFps(f)}
                        className="h-5 px-1.5 rounded-[2px] border font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{
                          borderColor:
                            fps === f ? "var(--accent)" : "var(--rule)",
                          color:
                            fps === f ? "var(--accent)" : "var(--ink-muted)",
                        }}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>

                <div
                  className="border rounded-[2px] divide-y font-mono-tech text-[11.5px]"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--rule)",
                  }}
                >
                  <ReadoutRow
                    label="FRAME DURATION"
                    value={`${mediaCalc.msPerFrame} ms / frame`}
                    copied={copiedKey === "ms"}
                    onCopy={() => copyText("ms", mediaCalc.msPerFrame)}
                  />
                  <ReadoutRow
                    label="TOTAL FRAMES"
                    value={mediaCalc.totalFrames}
                    copied={copiedKey === "frames"}
                    onCopy={() => copyText("frames", mediaCalc.totalFrames)}
                  />
                  <ReadoutRow
                    label="180° SHUTTER RULE"
                    value={mediaCalc.shutter}
                    copied={copiedKey === "shutter"}
                    onCopy={() => copyText("shutter", mediaCalc.shutter)}
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function LabeledNum({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block space-y-1">
      <span
        className="block font-mono-tech text-[9px] tracking-[0.12em]"
        style={{ color: "var(--ink-faint)" }}
      >
        {label}
      </span>
      <input
        type="number"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-8 px-2.5 rounded-[2px] border font-mono-tech text-[12px] outline-none"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--rule)",
          color: "var(--ink-primary)",
        }}
      />
    </label>
  );
}

function ReadoutRow({
  label,
  value,
  accent = false,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  accent?: boolean;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onCopy}
      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] cursor-pointer transition-colors text-left"
      style={{ borderColor: "var(--rule)" }}
      title="Click to copy"
    >
      <span className="text-[10px]" style={{ color: "var(--ink-muted)" }}>
        {label}
      </span>
      <span
        style={{
          color: copied || accent ? "var(--accent)" : "var(--ink-primary)",
        }}
      >
        {copied ? "COPIED" : value}
      </span>
    </button>
  );
}
