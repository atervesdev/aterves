import { useEffect, useMemo, useState } from "react";
import {
  Archive,
  Check,
  File,
  Folder,
  FolderOutput,
  PanelRight,
  Search,
} from "lucide-react";
import type { ModuleEditorProps } from "../../core/types";
import { Button } from "../../core/ui";
import { extractArchive, inspectArchive, type ArchiveInspectResult } from "./api";

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function ArchivePane({
  item,
  inspectorOpen,
  onToggleInspector,
  ctx,
}: ModuleEditorProps) {
  const [data, setData] = useState<ArchiveInspectResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [extracting, setExtracting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSelected(new Set());
    setStatusMsg(null);
    void inspectArchive(item.path)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [item.path]);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    if (!q) return data.entries;
    return data.entries.filter((e) => e.path.toLowerCase().includes(q));
  }, [data, query]);

  const ratioPct = useMemo(() => {
    if (!data || data.totalUncompressedBytes === 0) return 0;
    return Math.max(
      0,
      Math.round((1 - data.archiveSizeBytes / data.totalUncompressedBytes) * 100)
    );
  }, [data]);

  const toggleSelect = (p: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });
  };

  const handleExtract = async (onlySelected: boolean, createSubfolder: boolean) => {
    if (extracting) return;
    setExtracting(true);
    setStatusMsg(null);
    try {
      const list = onlySelected ? Array.from(selected) : undefined;
      const res = await extractArchive(item.path, undefined, list, createSubfolder);
      setStatusMsg(
        `Extracted ${res.extractedCount} file(s) → ${res.destDir.split(/[\\/]/).pop()}`
      );
      await ctx.refreshWorkspace();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setExtracting(false);
    }
  };

  return (
    <div
      className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Top Bar */}
      <div
        className="h-[46px] shrink-0 px-4 border-b flex items-center justify-between gap-3 select-none"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Archive className="w-3.5 h-3.5 stroke-[1.4] shrink-0" style={{ color: "var(--accent)" }} />
          <span className="text-[12.5px] font-light truncate" style={{ color: "var(--ink-primary)" }}>
            {item.name}
          </span>
          {data && (
            <span
              className="font-mono-tech text-[9.5px] uppercase px-1.5 py-0.5 rounded-[2px] border shrink-0"
              style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
            >
              {data.format} · {data.totalEntries} entries · {formatBytes(data.archiveSizeBytes)} →{" "}
              {formatBytes(data.totalUncompressedBytes)} ({ratioPct}% saved)
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {selected.size > 0 && (
            <Button
              variant="outline"
              size="sm"
              disabled={extracting}
              onClick={() => void handleExtract(true, true)}
            >
              <FolderOutput className="w-3.5 h-3.5 mr-1" />
              <span>Extract Selected ({selected.size})</span>
            </Button>
          )}
          <Button
            variant="accent"
            size="sm"
            disabled={extracting || !data}
            onClick={() => void handleExtract(false, true)}
          >
            <FolderOutput className="w-3.5 h-3.5 mr-1" />
            <span>{extracting ? "Extracting…" : "Extract All"}</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={extracting || !data}
            onClick={() => void handleExtract(false, false)}
            title="Extract directly into current folder without creating a subfolder"
          >
            Extract Here
          </Button>
          <Button
            variant={inspectorOpen ? "primary" : "icon"}
            size="sm"
            onClick={onToggleInspector}
          >
            <PanelRight className="w-3.5 h-3.5 stroke-[1.4]" />
          </Button>
        </div>
      </div>

      {/* Filter & Status Bar */}
      <div
        className="px-4 py-2 border-b flex items-center justify-between gap-3"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--rule)" }}
      >
        <div className="relative flex-1 max-w-sm">
          <Search
            className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2"
            style={{ color: "var(--ink-faint)" }}
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter archive entries…"
            className="w-full h-7 pl-8 pr-3 text-[11.5px] rounded-[2px] border bg-transparent outline-none"
            style={{ borderColor: "var(--rule-strong)", color: "var(--ink-primary)" }}
          />
        </div>
        {statusMsg && (
          <span className="font-mono-tech text-[10.5px]" style={{ color: "var(--accent)" }}>
            {statusMsg}
          </span>
        )}
      </div>

      {/* Entries Table */}
      <div className="flex-1 overflow-y-auto">
        {loading && (
          <div className="p-8 text-center font-mono-tech text-[11px]" style={{ color: "var(--ink-muted)" }}>
            INSPECTING ARCHIVE…
          </div>
        )}
        {error && (
          <div className="p-8 text-center font-mono-tech text-[11.5px]" style={{ color: "var(--accent)" }}>
            {error}
          </div>
        )}
        {!loading && !error && data && (
          <table className="w-full border-collapse text-left">
            <thead>
              <tr
                className="border-b font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
                style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
              >
                <th className="py-2 pl-4 pr-2 w-8" />
                <th className="py-2 px-2">Path</th>
                <th className="py-2 px-3 text-right w-28">Size</th>
                <th className="py-2 px-3 text-right w-28">Packed</th>
                <th className="py-2 pl-2 pr-4 text-right w-36">Modified</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((entry) => {
                const isChecked = selected.has(entry.path);
                return (
                  <tr
                    key={entry.path}
                    onClick={() => !entry.isDir && toggleSelect(entry.path)}
                    className="border-b hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                    style={{
                      borderColor: "var(--rule)",
                      backgroundColor: isChecked ? "var(--bg-active)" : "transparent",
                    }}
                  >
                    <td className="py-1.5 pl-4 pr-2">
                      {!entry.isDir && (
                        <span
                          className="w-3.5 h-3.5 rounded-[2px] border flex items-center justify-center"
                          style={{
                            borderColor: isChecked ? "var(--accent)" : "var(--rule-strong)",
                            backgroundColor: isChecked ? "var(--accent)" : "transparent",
                            color: "var(--accent-ink)",
                          }}
                        >
                          {isChecked && <Check className="w-2.5 h-2.5 stroke-[2]" />}
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 px-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {entry.isDir ? (
                          <Folder className="w-3.5 h-3.5 shrink-0 stroke-[1.3]" style={{ color: "var(--accent)" }} />
                        ) : (
                          <File className="w-3.5 h-3.5 shrink-0 stroke-[1.3]" style={{ color: "var(--ink-faint)" }} />
                        )}
                        <span
                          className="font-mono-tech text-[11.5px] truncate"
                          style={{ color: entry.isDir ? "var(--ink-secondary)" : "var(--ink-primary)" }}
                        >
                          {entry.path}
                        </span>
                      </div>
                    </td>
                    <td
                      className="py-1.5 px-3 text-right font-mono-tech text-[10.5px]"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      {entry.isDir ? "—" : formatBytes(entry.sizeBytes)}
                    </td>
                    <td
                      className="py-1.5 px-3 text-right font-mono-tech text-[10.5px]"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {entry.isDir ? "—" : formatBytes(entry.compressedBytes)}
                    </td>
                    <td
                      className="py-1.5 pl-2 pr-4 text-right font-mono-tech text-[10px]"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      {entry.modified || "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
