import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import * as pdfjsLib from "pdfjs-dist";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
  FileText,
  Layers,
  PanelLeft,
  PanelRight,
  RotateCw,
  Scissors,
  Search,
  ZoomIn,
  ZoomOut,
  X,
} from "lucide-react";
import type { ModuleEditorProps } from "../../core/types";
import { isTauriRuntime } from "../../core/ipc";
import { Button, Input } from "../../core/ui";
import {
  extractPdfPages,
  extractPdfText,
  mergePdfFiles,
  readPdfBase64,
} from "./api";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString();

function base64ToUint8Array(b64: string): Uint8Array {
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function PdfThumb({
  doc,
  pageNum,
  active,
  onSelect,
}: {
  doc: pdfjsLib.PDFDocumentProxy;
  pageNum: number;
  active: boolean;
  onSelect: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const page = await doc.getPage(pageNum);
        if (cancelled) return;
        const viewport = page.getViewport({ scale: 0.22 });
        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      } catch {
        // ignore cancelled render
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [doc, pageNum]);

  return (
    <button
      type="button"
      onClick={onSelect}
      className="w-full p-2 rounded-[2px] border flex flex-col items-center gap-1.5 transition-colors cursor-pointer"
      style={{
        borderColor: active ? "var(--accent)" : "var(--rule)",
        backgroundColor: active ? "var(--bg-active)" : "transparent",
      }}
    >
      <canvas
        ref={canvasRef}
        className="max-w-full border"
        style={{ borderColor: "var(--rule)", backgroundColor: "#fff" }}
      />
      <span
        className="font-mono-tech text-[9.5px]"
        style={{ color: active ? "var(--accent)" : "var(--ink-muted)" }}
      >
        {String(pageNum).padStart(2, "0")}
      </span>
    </button>
  );
}

export function PdfReaderPane({
  item,
  inspectorOpen,
  onToggleInspector,
  ctx,
}: ModuleEditorProps) {
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [pageNum, setPageNum] = useState(1);
  const [zoom, setZoom] = useState(1.15);
  const [rotation, setRotation] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [thumbsOpen, setThumbsOpen] = useState(true);
  const [textDrawerOpen, setTextDrawerOpen] = useState(false);
  const [extractedPages, setExtractedPages] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [copied, setCopied] = useState(false);

  // Extract / Merge tools
  const [extractOpen, setExtractOpen] = useState(false);
  const [pagesSpec, setPagesSpec] = useState("1");
  const [extractName, setExtractName] = useState("");
  const [mergeOpen, setMergeOpen] = useState(false);
  const [selectedMergePaths, setSelectedMergePaths] = useState<string[]>([item.path]);
  const [mergeName, setMergeName] = useState("merged.pdf");
  const [toolMessage, setToolMessage] = useState<string | null>(null);
  const [toolBusy, setToolBusy] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);

  const workspacePdfs = useMemo(
    () => ctx.items.filter((it) => it.ext.toLowerCase() === "pdf"),
    [ctx.items]
  );

  // Load PDF bytes + text index
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPageNum(1);
    setExtractedPages([]);

    void (async () => {
      try {
        let doc: pdfjsLib.PDFDocumentProxy;
        if (isTauriRuntime()) {
          try {
            const task = pdfjsLib.getDocument({
              url: convertFileSrc(item.path),
              disableAutoFetch: false,
            });
            doc = await task.promise;
          } catch {
            // Graceful fallback to IPC base64 if asset protocol is blocked
            const b64 = await readPdfBase64(item.path);
            if (cancelled) return;
            const data = base64ToUint8Array(b64);
            doc = await pdfjsLib.getDocument({ data }).promise;
          }
        } else {
          const b64 = await readPdfBase64(item.path);
          if (cancelled) return;
          const data = base64ToUint8Array(b64);
          doc = await pdfjsLib.getDocument({ data }).promise;
        }
        if (cancelled) {
          void (doc as unknown as { destroy?: () => Promise<void> }).destroy?.();
          return;
        }
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setPagesSpec(doc.numPages > 1 ? `1-${Math.min(3, doc.numPages)}` : "1");
        setLoading(false);

        // Background extract & cache text for search/copy
        extractPdfText(item.path)
          .then((res) => {
            if (!cancelled) setExtractedPages(res.pages);
          })
          .catch(() => {});
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [item.path]);

  // Render active page
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    let cancelled = false;

    void (async () => {
      try {
        renderTaskRef.current?.cancel();
      } catch {
        // ignore
      }
      try {
        const page = await pdfDoc.getPage(pageNum);
        if (cancelled) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: zoom * dpr, rotation });
        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        canvas.style.width = `${Math.floor(viewport.width / dpr)}px`;
        canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;
        const ctx2d = canvas.getContext("2d");
        if (!ctx2d) return;
        const task = page.render({ canvasContext: ctx2d, viewport, canvas });
        renderTaskRef.current = task;
        await task.promise;
      } catch {
        // ignore cancelled render
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNum, zoom, rotation]);

  const currentPageText = extractedPages[pageNum - 1] ?? "";

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || extractedPages.length === 0) return [];
    const hits: { page: number; snippet: string }[] = [];
    extractedPages.forEach((txt, idx) => {
      const lower = txt.toLowerCase();
      const pos = lower.indexOf(q);
      if (pos >= 0) {
        const start = Math.max(0, pos - 36);
        const end = Math.min(txt.length, pos + q.length + 64);
        hits.push({
          page: idx + 1,
          snippet: txt.slice(start, end).replace(/\s+/g, " "),
        });
      }
    });
    return hits;
  }, [searchQuery, extractedPages]);

  const handleCopyText = useCallback(() => {
    const txt = currentPageText || extractedPages.join("\n\n");
    if (!txt) return;
    void navigator.clipboard.writeText(txt).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  }, [currentPageText, extractedPages]);

  const handleExtractPages = async () => {
    if (toolBusy) return;
    setToolBusy(true);
    setToolMessage(null);
    try {
      const res = await extractPdfPages(item.path, pagesSpec, extractName || undefined);
      setToolMessage(`Extracted ${res.pageCount} page(s) → ${res.outputPath.split(/[\\/]/).pop()}`);
      setExtractOpen(false);
      await ctx.refreshWorkspace();
    } catch (err) {
      setToolMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setToolBusy(false);
    }
  };

  const handleMergePdfs = async () => {
    if (toolBusy || selectedMergePaths.length < 2) return;
    setToolBusy(true);
    setToolMessage(null);
    try {
      const res = await mergePdfFiles(selectedMergePaths, undefined, mergeName || undefined);
      setToolMessage(`Merged ${res.pageCount} page(s) → ${res.outputPath.split(/[\\/]/).pop()}`);
      setMergeOpen(false);
      await ctx.refreshWorkspace();
    } catch (err) {
      setToolMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setToolBusy(false);
    }
  };

  return (
    <div
      className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Top Toolbar */}
      <div
        className="h-[46px] shrink-0 px-3 border-b flex items-center justify-between gap-2 select-none"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <Button
            variant="icon"
            size="sm"
            onClick={() => setThumbsOpen((v) => !v)}
            title="Toggle Thumbnails"
          >
            <PanelLeft className="w-3.5 h-3.5 stroke-[1.4]" />
          </Button>
          <span
            className="text-[12.5px] font-light truncate max-w-[240px]"
            style={{ color: "var(--ink-primary)" }}
            title={item.relPath}
          >
            {item.name}
          </span>
          <span
            className="font-mono-tech text-[9.5px] px-1.5 py-0.5 rounded-[2px] border"
            style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
          >
            PDF · {numPages || "—"}p
          </span>
        </div>

        {/* Page & Zoom controls */}
        <div className="flex items-center gap-1">
          <Button
            variant="icon"
            size="sm"
            disabled={pageNum <= 1}
            onClick={() => setPageNum((p) => Math.max(1, p - 1))}
            title="Previous Page"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </Button>
          <div className="flex items-center gap-1 font-mono-tech text-[11px] px-1">
            <input
              type="number"
              min={1}
              max={Math.max(1, numPages)}
              value={pageNum}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (!Number.isNaN(n) && n >= 1 && n <= numPages) setPageNum(n);
              }}
              className="w-11 h-6 text-center rounded-[2px] border bg-transparent outline-none"
              style={{ borderColor: "var(--rule-strong)", color: "var(--ink-primary)" }}
            />
            <span style={{ color: "var(--ink-muted)" }}>/ {numPages || 0}</span>
          </div>
          <Button
            variant="icon"
            size="sm"
            disabled={pageNum >= numPages}
            onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
            title="Next Page"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </Button>

          <span className="w-[1px] h-4 mx-1" style={{ backgroundColor: "var(--rule)" }} />

          <Button
            variant="icon"
            size="sm"
            onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
            title="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </Button>
          <span
            className="font-mono-tech text-[10.5px] w-11 text-center"
            style={{ color: "var(--ink-secondary)" }}
          >
            {Math.round(zoom * 100)}%
          </span>
          <Button
            variant="icon"
            size="sm"
            onClick={() => setZoom((z) => Math.min(2.6, Number((z + 0.15).toFixed(2))))}
            title="Zoom In"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </Button>
          <Button
            variant="icon"
            size="sm"
            onClick={() => setRotation((r) => (r + 90) % 360)}
            title="Rotate 90°"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </Button>
        </div>

        {/* Tools */}
        <div className="flex items-center gap-1">
          <Button
            variant={textDrawerOpen ? "primary" : "ghost"}
            size="sm"
            onClick={() => setTextDrawerOpen((v) => !v)}
            title="Extracted Text & Search"
          >
            <FileText className="w-3.5 h-3.5 mr-1" />
            <span>Text</span>
          </Button>
          <Button
            variant={extractOpen ? "primary" : "ghost"}
            size="sm"
            onClick={() => {
              setMergeOpen(false);
              setExtractOpen((v) => !v);
            }}
            title="Extract Pages"
          >
            <Scissors className="w-3.5 h-3.5 mr-1" />
            <span>Extract</span>
          </Button>
          <Button
            variant={mergeOpen ? "primary" : "ghost"}
            size="sm"
            onClick={() => {
              setExtractOpen(false);
              setSelectedMergePaths([item.path]);
              setMergeOpen((v) => !v);
            }}
            title="Merge PDFs"
          >
            <Layers className="w-3.5 h-3.5 mr-1" />
            <span>Merge</span>
          </Button>
          <Button
            variant={inspectorOpen ? "primary" : "icon"}
            size="sm"
            onClick={onToggleInspector}
            title="Toggle Inspector"
          >
            <PanelRight className="w-3.5 h-3.5 stroke-[1.4]" />
          </Button>
        </div>
      </div>

      {/* Inline Tool Strip (Extract / Merge / Feedback) */}
      {(extractOpen || mergeOpen || toolMessage) && (
        <div
          className="px-4 py-2.5 border-b flex flex-wrap items-center gap-3 text-[11.5px]"
          style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--rule)" }}
        >
          {extractOpen && (
            <>
              <span className="font-mono-tech text-[10px] uppercase tracking-[0.14em]" style={{ color: "var(--ink-muted)" }}>
                Extract Pages
              </span>
              <Input
                value={pagesSpec}
                onChange={(e) => setPagesSpec(e.target.value)}
                placeholder="e.g. 1-3, 5"
                mono
                className="w-32 h-7"
              />
              <Input
                value={extractName}
                onChange={(e) => setExtractName(e.target.value)}
                placeholder="output name (optional)"
                mono
                className="w-48 h-7"
              />
              <Button variant="accent" size="sm" disabled={toolBusy} onClick={() => void handleExtractPages()}>
                {toolBusy ? "Working…" : "Save Extracted PDF"}
              </Button>
              <Button variant="icon" size="sm" onClick={() => setExtractOpen(false)}>
                <X className="w-3 h-3" />
              </Button>
            </>
          )}

          {mergeOpen && (
            <div className="w-full flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-tech text-[10px] uppercase tracking-[0.14em]" style={{ color: "var(--ink-muted)" }}>
                  Merge Workspace PDFs ({selectedMergePaths.length} selected)
                </span>
                <div className="flex items-center gap-2">
                  <Input
                    value={mergeName}
                    onChange={(e) => setMergeName(e.target.value)}
                    placeholder="merged.pdf"
                    mono
                    className="w-44 h-7"
                  />
                  <Button
                    variant="accent"
                    size="sm"
                    disabled={toolBusy || selectedMergePaths.length < 2}
                    onClick={() => void handleMergePdfs()}
                  >
                    {toolBusy ? "Merging…" : "Merge PDFs"}
                  </Button>
                  <Button variant="icon" size="sm" onClick={() => setMergeOpen(false)}>
                    <X className="w-3 h-3" />
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {workspacePdfs.map((pdf) => {
                  const active = selectedMergePaths.includes(pdf.path);
                  return (
                    <button
                      key={pdf.path}
                      type="button"
                      onClick={() =>
                        setSelectedMergePaths((prev) =>
                          prev.includes(pdf.path)
                            ? prev.filter((p) => p !== pdf.path)
                            : [...prev, pdf.path]
                        )
                      }
                      className="px-2 py-1 rounded-[2px] border font-mono-tech text-[10.5px] cursor-pointer"
                      style={{
                        borderColor: active ? "var(--accent)" : "var(--rule)",
                        backgroundColor: active ? "var(--accent-soft)" : "transparent",
                        color: active ? "var(--accent)" : "var(--ink-secondary)",
                      }}
                    >
                      {active ? `#${selectedMergePaths.indexOf(pdf.path) + 1} ` : ""}
                      {pdf.name}
                    </button>
                  );
                })}
                {workspacePdfs.length < 2 && (
                  <span className="text-[11px]" style={{ color: "var(--ink-muted)" }}>
                    Add another .pdf in this folder to merge.
                  </span>
                )}
              </div>
            </div>
          )}

          {toolMessage && !extractOpen && !mergeOpen && (
            <div className="w-full flex items-center justify-between font-mono-tech text-[11px]">
              <span style={{ color: "var(--accent)" }}>{toolMessage}</span>
              <button
                type="button"
                onClick={() => setToolMessage(null)}
                className="cursor-pointer"
                style={{ color: "var(--ink-muted)" }}
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main Split Area */}
      <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden">
        {/* Thumbnails Rail */}
        {thumbsOpen && pdfDoc && numPages > 0 && (
          <div
            className="w-[138px] shrink-0 border-r overflow-y-auto p-2 space-y-2"
            style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
          >
            {Array.from({ length: Math.min(numPages, 80) }, (_, i) => i + 1).map((n) => (
              <PdfThumb
                key={n}
                doc={pdfDoc}
                pageNum={n}
                active={n === pageNum}
                onSelect={() => setPageNum(n)}
              />
            ))}
          </div>
        )}

        {/* Canvas Viewport */}
        <div className="flex-1 overflow-auto flex flex-col items-center p-6">
          {loading && (
            <div className="my-auto font-mono-tech text-[11.5px]" style={{ color: "var(--ink-muted)" }}>
              RENDERING PDF…
            </div>
          )}
          {error && (
            <div className="my-auto max-w-md text-center space-y-2">
              <div className="font-mono-tech text-[11px] uppercase" style={{ color: "var(--accent)" }}>
                PDF LOAD ERROR
              </div>
              <p className="text-[12px]" style={{ color: "var(--ink-secondary)" }}>
                {error}
              </p>
            </div>
          )}
          {!loading && !error && (
            <div
              className="border shadow-sm"
              style={{ borderColor: "var(--rule-strong)", backgroundColor: "#ffffff" }}
            >
              <canvas ref={canvasRef} className="block" />
            </div>
          )}
        </div>

        {/* Text & Search Drawer */}
        {textDrawerOpen && (
          <div
            className="w-[300px] shrink-0 border-l flex flex-col min-h-0"
            style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
          >
            <div className="p-3 border-b space-y-2" style={{ borderColor: "var(--rule)" }}>
              <div className="flex items-center justify-between">
                <span className="font-mono-tech text-[10px] uppercase tracking-[0.14em]" style={{ color: "var(--ink-muted)" }}>
                  TEXT &amp; SEARCH · P.{pageNum}
                </span>
                <Button variant="ghost" size="sm" onClick={handleCopyText}>
                  {copied ? <Check className="w-3 h-3 mr-1" /> : <Copy className="w-3 h-3 mr-1" />}
                  <span>{copied ? "Copied" : "Copy"}</span>
                </Button>
              </div>
              <div className="relative">
                <Search
                  className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2"
                  style={{ color: "var(--ink-faint)" }}
                />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search inside PDF…"
                  className="w-full h-7 pl-7 pr-2 text-[11.5px] rounded-[2px] border bg-transparent outline-none"
                  style={{ borderColor: "var(--rule-strong)", color: "var(--ink-primary)" }}
                />
              </div>
            </div>

            {searchQuery.trim() ? (
              <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
                <div className="font-mono-tech text-[9.5px] px-1" style={{ color: "var(--ink-muted)" }}>
                  {searchMatches.length} PAGE MATCH(ES)
                </div>
                {searchMatches.map((m) => (
                  <button
                    key={m.page}
                    type="button"
                    onClick={() => setPageNum(m.page)}
                    className="w-full text-left p-2 rounded-[2px] border hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{
                      borderColor: m.page === pageNum ? "var(--accent)" : "var(--rule)",
                    }}
                  >
                    <div className="font-mono-tech text-[9.5px]" style={{ color: "var(--accent)" }}>
                      PAGE {m.page}
                    </div>
                    <div className="text-[11px] font-light line-clamp-3 mt-0.5" style={{ color: "var(--ink-secondary)" }}>
                      {m.snippet}
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div
                className="flex-1 overflow-y-auto p-3 font-mono-tech text-[11px] leading-relaxed whitespace-pre-wrap select-text"
                style={{ color: "var(--ink-secondary)" }}
              >
                {currentPageText || "No selectable text extracted on this page (may be a scanned image)."}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
