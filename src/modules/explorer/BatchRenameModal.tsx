import { useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, Check, Files } from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type { WorkspaceItem } from "../../core/types";
import { Button, Dropdown, Input, Modal } from "../../core/ui";

type CaseMode = "keep" | "lower" | "upper" | "title" | "kebab" | "snake";

interface BatchRenameModalProps {
  t: Dictionary;
  items: WorkspaceItem[];
  parentFolderName: string;
  onClose: () => void;
  onConfirm: (entries: { id: string; oldRelPath: string; newName: string }[]) => Promise<string[]>;
}

const INVALID_CHARS_RE = /[<>:"/\\|?*]/;

function splitName(name: string, isFolder: boolean): { stem: string; ext: string } {
  if (isFolder) return { stem: name, ext: "" };
  const idx = name.lastIndexOf(".");
  if (idx <= 0) return { stem: name, ext: "" };
  return { stem: name.slice(0, idx), ext: name.slice(idx + 1) };
}

function applyCase(value: string, mode: CaseMode): string {
  switch (mode) {
    case "lower":
      return value.toLowerCase();
    case "upper":
      return value.toUpperCase();
    case "title":
      return value
        .toLowerCase()
        .replace(/(^|[\s_-]+)([a-z])/g, (_, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
    case "kebab":
      return value
        .trim()
        .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
        .replace(/[\s_]+/g, "-")
        .replace(/-+/g, "-")
        .toLowerCase();
    case "snake":
      return value
        .trim()
        .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
        .replace(/[\s-]+/g, "_")
        .replace(/_+/g, "_")
        .toLowerCase();
    default:
      return value;
  }
}

function expandTokens(
  template: string,
  opts: { n: number; pad: number; name: string; ext: string; date: string; parent: string }
): string {
  return template.replace(/\{(n(?::(\d+))?|name|ext|date|parent)\}/gi, (_, key: string, padSpec?: string) => {
    const lower = key.toLowerCase();
    if (lower.startsWith("n")) {
      const width = padSpec ? Math.max(1, Math.min(8, Number(padSpec))) : opts.pad;
      return String(opts.n).padStart(width, "0");
    }
    if (lower === "name") return opts.name;
    if (lower === "ext") return opts.ext;
    if (lower === "date") return opts.date;
    if (lower === "parent") return opts.parent;
    return "";
  });
}

export function BatchRenameModal({
  t,
  items,
  parentFolderName,
  onClose,
  onConfirm,
}: BatchRenameModalProps) {
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [useRegex, setUseRegex] = useState(false);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [prefix, setPrefix] = useState("");
  const [suffix, setSuffix] = useState("");
  const [caseMode, setCaseMode] = useState<CaseMode>("keep");
  const [extOverride, setExtOverride] = useState("");
  const [startNum, setStartNum] = useState(1);
  const [stepNum, setStepNum] = useState(1);
  const [padWidth, setPadWidth] = useState(3);
  const [excludedIds, setExcludedIds] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [submitErrors, setSubmitErrors] = useState<string[]>([]);

  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const { rows, regexError, hasConflicts, changedCount } = useMemo(() => {
    let compiled: RegExp | null = null;
    let regErr: string | null = null;
    if (findText) {
      try {
        const flags = caseSensitive ? "g" : "gi";
        compiled = useRegex
          ? new RegExp(findText, flags)
          : new RegExp(findText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), flags);
      } catch (e) {
        regErr = e instanceof Error ? e.message : "Invalid regex";
      }
    }

    let counter = startNum;
    const computed = items.map((item) => {
      const included = !excludedIds.has(item.id);
      if (!included) {
        return {
          item,
          included: false,
          newName: item.name,
          changed: false,
          error: null as string | null,
        };
      }

      const isFolder = item.category === "folder";
      const { stem, ext } = splitName(item.name, isFolder);
      const n = counter;
      counter += Math.max(1, stepNum);

      let nextStem = stem;
      if (compiled) {
        nextStem = nextStem.replace(compiled, replaceText);
      }

      const tokenOpts = {
        n,
        pad: Math.max(1, Math.min(8, padWidth)),
        name: nextStem,
        ext,
        date: today,
        parent: parentFolderName || "root",
      };

      const pre = prefix ? expandTokens(prefix, tokenOpts) : "";
      const suf = suffix ? expandTokens(suffix, tokenOpts) : "";
      nextStem = applyCase(`${pre}${nextStem}${suf}`, caseMode);

      let nextExt = ext;
      if (!isFolder && extOverride.trim()) {
        nextExt = extOverride.trim().replace(/^\.+/, "");
      }

      const newName = nextExt ? `${nextStem}.${nextExt}` : nextStem;
      let err: string | null = null;
      if (!newName.trim() || newName === "." || newName === "..") {
        err = "Empty filename";
      } else if (INVALID_CHARS_RE.test(newName)) {
        err = "Contains invalid characters";
      }

      return {
        item,
        included: true,
        newName,
        changed: newName !== item.name,
        error: err,
      };
    });

    // Detect duplicate targets within the batch
    const seen = new Map<string, number>();
    for (const r of computed) {
      if (!r.included) continue;
      const key = r.newName.toLowerCase();
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
    for (const r of computed) {
      if (r.included && !r.error && (seen.get(r.newName.toLowerCase()) ?? 0) > 1) {
        r.error = "Duplicate name";
      }
    }

    return {
      rows: computed,
      regexError: regErr,
      hasConflicts: computed.some((r) => r.included && Boolean(r.error)),
      changedCount: computed.filter((r) => r.included && r.changed && !r.error).length,
    };
  }, [
    items,
    excludedIds,
    findText,
    replaceText,
    useRegex,
    caseSensitive,
    prefix,
    suffix,
    caseMode,
    extOverride,
    startNum,
    stepNum,
    padWidth,
    today,
    parentFolderName,
  ]);

  const toggleRow = (id: string) => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const applyPreset = (preset: "sequence" | "date" | "kebab") => {
    setFindText("");
    setReplaceText("");
    setExtOverride("");
    if (preset === "sequence") {
      setPrefix("{n:3}_");
      setSuffix("");
      setCaseMode("keep");
    } else if (preset === "date") {
      setPrefix("{date}_");
      setSuffix("");
      setCaseMode("keep");
    } else {
      setPrefix("");
      setSuffix("");
      setCaseMode("kebab");
    }
  };

  const handleSubmit = async () => {
    if (busy || hasConflicts || regexError || changedCount === 0) return;
    setBusy(true);
    setSubmitErrors([]);
    try {
      const payload = rows
        .filter((r) => r.included && r.changed)
        .map((r) => ({
          id: r.item.id,
          oldRelPath: r.item.relPath,
          newName: r.newName,
        }));
      const errs = await onConfirm(payload);
      if (errs.length > 0) {
        setSubmitErrors(errs);
      } else {
        onClose();
      }
    } catch (e) {
      setSubmitErrors([e instanceof Error ? e.message : String(e)]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`${t.batchRenameTitle || "Batch Rename"} (${items.length})`}
      size="2xl"
      className="max-w-[min(96vw,1100px)]"
      onClose={onClose}
    >
      <div className="p-4 space-y-4 flex flex-col">
        {/* Quick Presets */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-mono-tech text-[10px]">
            <span style={{ color: "var(--ink-faint)" }}>PRESETS:</span>
            <button
              type="button"
              onClick={() => applyPreset("sequence")}
              className="px-2 py-0.5 border rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
            >
              001_name
            </button>
            <button
              type="button"
              onClick={() => applyPreset("date")}
              className="px-2 py-0.5 border rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
            >
              {today}_name
            </button>
            <button
              type="button"
              onClick={() => applyPreset("kebab")}
              className="px-2 py-0.5 border rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
            >
              kebab-case
            </button>
          </div>
          <span className="font-mono-tech text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
            Tokens: {"{n}"} {"{n:3}"} {"{date}"} {"{parent}"}
          </span>
        </div>

        {/* Rule Controls Grid */}
        <div
          className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3 border rounded-[2px]"
          style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-canvas)" }}
        >
          {/* Find & Replace */}
          <div className="space-y-2 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
                FIND &amp; REPLACE
              </span>
              <div className="flex items-center gap-2 font-mono-tech text-[9.5px] shrink-0">
                <label className="flex items-center gap-1 cursor-pointer" style={{ color: "var(--ink-muted)" }}>
                  <input
                    type="checkbox"
                    checked={useRegex}
                    onChange={(e) => setUseRegex(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  Regex
                </label>
                <label className="flex items-center gap-1 cursor-pointer" style={{ color: "var(--ink-muted)" }}>
                  <input
                    type="checkbox"
                    checked={caseSensitive}
                    onChange={(e) => setCaseSensitive(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  Aa
                </label>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Input
                size="sm"
                mono
                value={findText}
                onChange={(e) => setFindText(e.target.value)}
                placeholder="Find…"
              />
              <Input
                size="sm"
                mono
                value={replaceText}
                onChange={(e) => setReplaceText(e.target.value)}
                placeholder="Replace with…"
              />
            </div>
            {regexError && (
              <div className="font-mono-tech text-[10px]" style={{ color: "var(--accent)" }}>
                {regexError}
              </div>
            )}
          </div>

          {/* Prefix & Suffix */}
          <div className="space-y-2 min-w-0">
            <span className="block font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
              PREFIX / SUFFIX
            </span>
            <div className="grid grid-cols-2 gap-2">
              <Input
                size="sm"
                mono
                value={prefix}
                onChange={(e) => setPrefix(e.target.value)}
                placeholder="Prefix (e.g. {n:3}_)"
              />
              <Input
                size="sm"
                mono
                value={suffix}
                onChange={(e) => setSuffix(e.target.value)}
                placeholder="Suffix (e.g. _v2)"
              />
            </div>
          </div>

          {/* Case & Extension */}
          <div className="grid grid-cols-2 gap-2 min-w-0">
            <div className="min-w-0">
              <span className="block font-mono-tech text-[9.5px] tracking-[0.14em] mb-1" style={{ color: "var(--ink-faint)" }}>
                CASE STYLE
              </span>
              <Dropdown
                variant="field"
                size="md"
                mono
                value={caseMode}
                options={[
                  { value: "keep", label: "Keep original" },
                  { value: "lower", label: "lowercase" },
                  { value: "upper", label: "UPPERCASE" },
                  { value: "title", label: "Title Case" },
                  { value: "kebab", label: "kebab-case" },
                  { value: "snake", label: "snake_case" },
                ]}
                onChange={(v) => setCaseMode(v as CaseMode)}
              />
            </div>
            <div className="min-w-0">
              <span className="block font-mono-tech text-[9.5px] tracking-[0.14em] mb-1" style={{ color: "var(--ink-faint)" }}>
                EXTENSION (OPT)
              </span>
              <Input
                size="sm"
                mono
                value={extOverride}
                onChange={(e) => setExtOverride(e.target.value)}
                placeholder="Keep (e.g. webp)"
              />
            </div>
          </div>

          {/* Counter Settings */}
          <div className="grid grid-cols-3 gap-2 min-w-0">
            <div className="min-w-0">
              <span className="block font-mono-tech text-[9.5px] tracking-[0.14em] mb-1" style={{ color: "var(--ink-faint)" }}>
                START
              </span>
              <Input
                type="number"
                size="sm"
                mono
                value={startNum}
                onChange={(e) => setStartNum(Number(e.target.value) || 0)}
              />
            </div>
            <div className="min-w-0">
              <span className="block font-mono-tech text-[9.5px] tracking-[0.14em] mb-1" style={{ color: "var(--ink-faint)" }}>
                STEP
              </span>
              <Input
                type="number"
                size="sm"
                mono
                min={1}
                value={stepNum}
                onChange={(e) => setStepNum(Math.max(1, Number(e.target.value) || 1))}
              />
            </div>
            <div className="min-w-0">
              <span className="block font-mono-tech text-[9.5px] tracking-[0.14em] mb-1" style={{ color: "var(--ink-faint)" }}>
                ZERO PAD
              </span>
              <Input
                type="number"
                size="sm"
                mono
                min={1}
                max={8}
                value={padWidth}
                onChange={(e) => setPadWidth(Math.max(1, Math.min(8, Number(e.target.value) || 1)))}
              />
            </div>
          </div>
        </div>

        {/* Live Preview Table */}
        <div
          className="flex-1 min-h-[180px] max-h-[300px] overflow-y-auto border rounded-[2px]"
          style={{ borderColor: "var(--rule)" }}
        >
          <div
            className="grid grid-cols-[28px_minmax(0,1fr)_24px_minmax(0,1fr)] items-center px-2.5 py-1.5 border-b font-mono-tech text-[9.5px] tracking-[0.12em] sticky top-0"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--rule)",
              color: "var(--ink-faint)",
            }}
          >
            <span />
            <span>ORIGINAL</span>
            <span />
            <span>PREVIEW</span>
          </div>
          {rows.map((r) => (
            <div
              key={r.item.id}
              onClick={() => toggleRow(r.item.id)}
              className="grid grid-cols-[28px_minmax(0,1fr)_24px_minmax(0,1fr)] items-start px-2.5 py-1.5 border-b last:border-b-0 font-mono-tech text-[11px] hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: "var(--rule)",
                opacity: r.included ? 1 : 0.45,
              }}
            >
              <span className="flex items-center justify-center pt-0.5">
                <input
                  type="checkbox"
                  checked={r.included}
                  onChange={() => {}}
                  className="accent-[var(--accent)] pointer-events-none"
                />
              </span>
              <span
                className="min-w-0 whitespace-normal break-words pr-2 leading-relaxed"
                title={r.item.name}
                style={{ color: "var(--ink-muted)" }}
              >
                {r.item.name}
              </span>
              <ArrowRight className="w-3 h-3 shrink-0 mt-0.5" style={{ color: "var(--ink-faint)" }} />
              <div className="flex items-start gap-1.5 min-w-0">
                <span
                  className="min-w-0 flex-1 whitespace-normal break-words leading-relaxed"
                  title={r.newName}
                  style={{
                    color: r.error
                      ? "var(--accent)"
                      : r.changed
                      ? "var(--ink-primary)"
                      : "var(--ink-faint)",
                  }}
                >
                  {r.newName}
                </span>
                {r.error && (
                  <span
                    className="px-1 py-[1px] rounded-[2px] text-[9px] shrink-0"
                    style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
                  >
                    {r.error}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>

        {submitErrors.length > 0 && (
          <div
            className="px-3 py-2 border rounded-[2px] text-[11px] font-mono-tech space-y-0.5"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "var(--accent-soft)",
              color: "var(--accent)",
            }}
          >
            {submitErrors.map((err, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                <span>{err}</span>
              </div>
            ))}
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center gap-2 font-mono-tech text-[10.5px]" style={{ color: "var(--ink-muted)" }}>
            <Files className="w-3.5 h-3.5 stroke-[1.4]" />
            <span>
              {changedCount} of {items.length} items will be renamed
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={onClose}>
              {t.newFileCancel}
            </Button>
            <Button
              variant="primary"
              disabled={busy || hasConflicts || Boolean(regexError) || changedCount === 0}
              onClick={() => void handleSubmit()}
            >
              <Check className="w-3.5 h-3.5 stroke-[1.6]" />
              <span>{busy ? "Renaming…" : `Rename ${changedCount}`}</span>
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
