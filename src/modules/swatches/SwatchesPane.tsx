import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  LayoutDashboard,
  Palette,
  Plus,
  Trash2,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import { Button, Dropdown, Input } from "../../core/ui";
import { notifyError, notifySuccess, notifyWarning } from "../../core/notifications";
import { addMoodboardTextItem, listMoodboards } from "../moodboard/api";
import {
  createColorPalette,
  deleteColorPalette,
  formatRgb,
  hexToOklch,
  listColorPalettes,
  updateColorPalette,
  wcagContrast,
  type ColorPalette,
  type ColorSwatchEntry,
} from "./api";

interface SwatchesPaneProps {
  t: Dictionary;
  workspaceId: string;
  workspaceName: string;
  onOpenMoodboard?: () => void;
}

const DEFAULT_PALETTE: ColorSwatchEntry[] = [
  { hex: "#0B0B0C", name: "obsidian" },
  { hex: "#F4F4F3", name: "alabaster" },
  { hex: "#D93829", name: "ember" },
  { hex: "#9C7844", name: "brass" },
  { hex: "#525256", name: "ash" },
];

export function SwatchesPane({
  workspaceId,
  workspaceName,
  onOpenMoodboard,
}: SwatchesPaneProps) {
  const [palettes, setPalettes] = useState<ColorPalette[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [newHex, setNewHex] = useState("#D93829");
  const [newTokenName, setNewTokenName] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [fgIdx, setFgIdx] = useState(0);
  const [bgIdx, setBgIdx] = useState(1);

  const load = useCallback(async () => {
    const list = await listColorPalettes(workspaceId, "workspace").catch(() => []);
    setPalettes(list);
    if (list.length > 0 && (!selectedId || !list.some((p) => p.id === selectedId))) {
      setSelectedId(list[0].id);
    }
  }, [workspaceId, selectedId]);

  useEffect(() => {
    void load();
  }, [load]);

  const active = useMemo(
    () => palettes.find((p) => p.id === selectedId) ?? palettes[0] ?? null,
    [palettes, selectedId]
  );

  const copyText = (key: string, text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1400);
    });
  };

  const handleCreatePalette = async () => {
    const name = newName.trim() || `Palette ${palettes.length + 1}`;
    const created = await createColorPalette({
      workspaceId,
      name,
      swatches: DEFAULT_PALETTE,
    });
    setNewName("");
    setSelectedId(created.id);
    await load();
  };

  const handleAddSwatch = async () => {
    if (!active) return;
    const hex = newHex.startsWith("#") ? newHex.toUpperCase() : `#${newHex.toUpperCase()}`;
    const name = newTokenName.trim() || `color-${active.swatches.length + 1}`;
    await updateColorPalette({
      id: active.id,
      swatches: [...active.swatches, { hex, name }],
    });
    setNewTokenName("");
    await load();
  };

  const handleRemoveSwatch = async (idx: number) => {
    if (!active) return;
    await updateColorPalette({
      id: active.id,
      swatches: active.swatches.filter((_, i) => i !== idx),
    });
    await load();
  };

  const handleDeletePalette = async (id: string) => {
    await deleteColorPalette(id);
    if (selectedId === id) setSelectedId(null);
    await load();
  };

  const handleDropToMoodboard = async (palette: ColorPalette) => {
    try {
      const boards = await listMoodboards(workspaceId);
      const targetBoard = boards[0];
      if (!targetBoard) {
        const msg = "Open Moodboard once to create a board first.";
        notifyWarning(msg, {
          category: "module",
          source: "PLG.27 Swatches",
          workspaceId,
        });
        return;
      }
      const summary = palette.swatches
        .map((s) => `${s.hex}  ${s.name}  (${hexToOklch(s.hex)})`)
        .join("\n");
      await addMoodboardTextItem(
        targetBoard.id,
        "note",
        `Palette: ${palette.name}`,
        summary,
        120,
        120,
        300,
        220
      );
      const msg = `Dropped "${palette.name}" card onto Moodboard "${targetBoard.name}"`;
      notifySuccess("Palette sent to Moodboard", {
        category: "module",
        source: "PLG.27 Swatches",
        workspaceId,
        message: msg,
      });
      onOpenMoodboard?.();
    } catch (err) {
      notifyError("Failed to drop palette onto Moodboard", err, {
        category: "module",
        source: "PLG.27 Swatches",
        workspaceId,
      });
    }
  };

  const exportCssVars = (p: ColorPalette) =>
    `:root {\n${p.swatches
      .map((s) => `  --color-${s.name.toLowerCase().replace(/[^a-z0-9-]+/g, "-")}: ${s.hex};`)
      .join("\n")}\n}`;

  const exportTailwindTheme = (p: ColorPalette) =>
    `@theme {\n${p.swatches
      .map((s) => `  --color-${s.name.toLowerCase().replace(/[^a-z0-9-]+/g, "-")}: ${hexToOklch(s.hex)};`)
      .join("\n")}\n}`;

  const fgHex = active?.swatches[fgIdx]?.hex ?? "#111112";
  const bgHex = active?.swatches[bgIdx]?.hex ?? "#FAFAFA";
  const contrast = wcagContrast(fgHex, bgHex);

  return (
    <div
      className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Header */}
      <div
        className="h-[46px] shrink-0 px-4 border-b flex items-center justify-between gap-3 select-none"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-2.5">
          <Palette className="w-3.5 h-3.5 stroke-[1.4]" style={{ color: "var(--accent)" }} />
          <span className="text-[12.5px] font-light" style={{ color: "var(--ink-primary)" }}>
            Color &amp; Token Swatch Vault · {workspaceName}
          </span>
          <span className="font-mono-tech text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
            PLG.27 // 色彩
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New palette name…"
            className="w-44 h-7"
          />
          <Button variant="accent" size="sm" onClick={() => void handleCreatePalette()}>
            <Plus className="w-3.5 h-3.5 mr-1" />
            <span>New Palette</span>
          </Button>
        </div>
      </div>

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Palette List */}
        <div
          className="w-[240px] shrink-0 border-r overflow-y-auto p-2.5 space-y-1.5"
          style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
        >
          {palettes.map((p) => {
            const isSel = active?.id === p.id;
            return (
              <div
                key={p.id}
                onClick={() => setSelectedId(p.id)}
                className="p-2.5 rounded-[2px] border cursor-pointer space-y-2 transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  borderColor: isSel ? "var(--accent)" : "var(--rule)",
                  backgroundColor: isSel ? "var(--bg-active)" : "transparent",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-light truncate" style={{ color: "var(--ink-primary)" }}>
                    {p.name}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDeletePalette(p.id);
                    }}
                    className="p-0.5 hover:opacity-80 cursor-pointer"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
                <div className="flex h-3 rounded-[1px] overflow-hidden border" style={{ borderColor: "var(--rule)" }}>
                  {p.swatches.map((s, idx) => (
                    <span key={idx} className="flex-1" style={{ backgroundColor: s.hex }} />
                  ))}
                </div>
              </div>
            );
          })}
          {palettes.length === 0 && (
            <div className="py-10 text-center font-mono-tech text-[10.5px]" style={{ color: "var(--ink-faint)" }}>
              CREATE A PALETTE OR SAVE ONE FROM IMAGE EDITOR
            </div>
          )}
        </div>

        {/* Right Detail Workspace */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {active ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[18px] font-light" style={{ color: "var(--ink-primary)" }}>
                    {active.name}
                  </h2>
                  {active.sourceFile && (
                    <div className="font-mono-tech text-[10px]" style={{ color: "var(--ink-muted)" }}>
                      SOURCE: {active.sourceFile}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <Button variant="outline" size="sm" onClick={() => copyText("css", exportCssVars(active))}>
                    {copiedKey === "css" ? <Check className="w-3 h-3 mr-1" /> : <Copy className="w-3 h-3 mr-1" />}
                    <span>Copy CSS Vars</span>
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => copyText("tw", exportTailwindTheme(active))}>
                    {copiedKey === "tw" ? <Check className="w-3 h-3 mr-1" /> : <Copy className="w-3 h-3 mr-1" />}
                    <span>Copy Tailwind @theme</span>
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => void handleDropToMoodboard(active)}>
                    <LayoutDashboard className="w-3 h-3 mr-1" />
                    <span>Drop to Moodboard</span>
                  </Button>
                </div>
              </div>

              {/* Add Swatch Strip */}
              <div className="flex items-center gap-2">
                <label
                  title="Pick color"
                  className="aterves-input relative w-9 h-7 border border-rule-strong overflow-hidden cursor-pointer shrink-0"
                  style={{ backgroundColor: newHex }}
                >
                  <input
                    type="color"
                    value={newHex}
                    onChange={(e) => setNewHex(e.target.value.toUpperCase())}
                    className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                  />
                </label>
                <Input
                  value={newHex}
                  onChange={(e) => setNewHex(e.target.value)}
                  mono
                  className="w-28 h-7"
                />
                <Input
                  value={newTokenName}
                  onChange={(e) => setNewTokenName(e.target.value)}
                  placeholder="token name (e.g. accent-500)"
                  className="w-48 h-7"
                />
                <Button variant="primary" size="sm" onClick={() => void handleAddSwatch()}>
                  <Plus className="w-3 h-3 mr-1" />
                  <span>Add Swatch</span>
                </Button>
              </div>

              {/* Swatch Cards Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {active.swatches.map((s, idx) => {
                  const oklch = hexToOklch(s.hex);
                  const rgb = formatRgb(s.hex);
                  return (
                    <div
                      key={`${s.hex}-${idx}`}
                      className="border rounded-[2px] overflow-hidden"
                      style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
                    >
                      <div
                        className="h-16 relative flex items-end justify-between p-2"
                        style={{ backgroundColor: s.hex }}
                      >
                        <span
                          className="font-mono-tech text-[10px] px-1.5 py-0.5 rounded-[2px]"
                          style={{ backgroundColor: "rgba(0,0,0,0.58)", color: "#fff" }}
                        >
                          {s.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleRemoveSwatch(idx)}
                          className="p-1 rounded-[2px] cursor-pointer"
                          style={{ backgroundColor: "rgba(0,0,0,0.45)", color: "#fff" }}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="p-2.5 space-y-1 font-mono-tech text-[10.5px]">
                        {[
                          { k: `hex-${idx}`, val: s.hex },
                          { k: `rgb-${idx}`, val: rgb },
                          { k: `oklch-${idx}`, val: oklch },
                        ].map((row) => (
                          <button
                            key={row.k}
                            type="button"
                            onClick={() => copyText(row.k, row.val)}
                            className="w-full flex items-center justify-between px-1.5 py-0.5 rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer text-left"
                            style={{ color: "var(--ink-secondary)" }}
                          >
                            <span className="truncate">{row.val}</span>
                            {copiedKey === row.k ? (
                              <Check className="w-3 h-3 shrink-0" style={{ color: "var(--accent)" }} />
                            ) : (
                              <Copy className="w-2.5 h-2.5 shrink-0 opacity-50" />
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* WCAG Contrast Checker */}
              {active.swatches.length >= 2 && (
                <div
                  className="border rounded-[2px] p-4 space-y-3"
                  style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono-tech text-[10px] uppercase tracking-[0.16em]" style={{ color: "var(--ink-muted)" }}>
                      WCAG CONTRAST CHECKER
                    </span>
                    <div className="flex items-center gap-2 font-mono-tech text-[10.5px]">
                      <span>FG:</span>
                      <Dropdown
                        variant="field"
                        fullWidth={false}
                        size="xs"
                        mono
                        align="right"
                        value={String(fgIdx)}
                        options={active.swatches.map((s, idx) => ({
                          value: String(idx),
                          label: `${s.name} (${s.hex})`,
                          icon: (
                            <span
                              className="w-2.5 h-2.5 rounded-[1px] border border-rule-strong shrink-0"
                              style={{ backgroundColor: s.hex }}
                            />
                          ),
                        }))}
                        onChange={(v) => setFgIdx(Number(v))}
                        ariaLabel="Foreground swatch"
                      />
                      <span>BG:</span>
                      <Dropdown
                        variant="field"
                        fullWidth={false}
                        size="xs"
                        mono
                        align="right"
                        value={String(bgIdx)}
                        options={active.swatches.map((s, idx) => ({
                          value: String(idx),
                          label: `${s.name} (${s.hex})`,
                          icon: (
                            <span
                              className="w-2.5 h-2.5 rounded-[1px] border border-rule-strong shrink-0"
                              style={{ backgroundColor: s.hex }}
                            />
                          ),
                        }))}
                        onChange={(v) => setBgIdx(Number(v))}
                        ariaLabel="Background swatch"
                      />
                    </div>
                  </div>
                  <div
                    className="p-4 rounded-[2px] border flex items-center justify-between gap-4"
                    style={{ backgroundColor: bgHex, color: fgHex, borderColor: "var(--rule-strong)" }}
                  >
                    <div>
                      <div className="text-[16px] font-light">Aterves Typography Sample — 東京工芸</div>
                      <div className="text-[11.5px] opacity-85 mt-0.5">
                        The quick brown fox jumps over the quiet studio desk.
                      </div>
                    </div>
                    <div className="text-right font-mono-tech shrink-0">
                      <div className="text-[20px]">{contrast}:1</div>
                      <div className="text-[9.5px] tracking-[0.12em]">
                        {contrast >= 7
                          ? "AAA PASS"
                          : contrast >= 4.5
                          ? "AA PASS"
                          : contrast >= 3
                          ? "AA LARGE"
                          : "FAIL"}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="py-16 text-center font-mono-tech text-[11px]" style={{ color: "var(--ink-muted)" }}>
              SELECT OR CREATE A COLOR PALETTE
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
