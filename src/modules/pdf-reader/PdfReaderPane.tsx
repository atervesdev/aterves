import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import * as pdfjsLib from "pdfjs-dist";
import type { ModuleEditorProps } from "../../core/types";
import { isTauriRuntime } from "../../core/ipc";
import {
  extractPdfPages,
  extractPdfText,
  mergePdfFiles,
  readPdfBase64,
} from "./api";
import { PdfToolbar } from "./components/PdfToolbar";
import { PdfTextDrawer, PdfToolsModal } from "./components/PdfToolsModal";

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
      <PdfToolbar
        item={item}
        numPages={numPages}
        pageNum={pageNum}
        zoom={zoom}
        inspectorOpen={inspectorOpen}
        textDrawerOpen={textDrawerOpen}
        extractOpen={extractOpen}
        mergeOpen={mergeOpen}
        onToggleThumbs={() => setThumbsOpen((v) => !v)}
        onSetPageNum={setPageNum}
        onZoomChange={setZoom}
        onRotate={() => setRotation((r) => (r + 90) % 360)}
        onToggleTextDrawer={() => setTextDrawerOpen((v) => !v)}
        onToggleExtract={() => {
          setMergeOpen(false);
          setExtractOpen((v) => !v);
        }}
        onToggleMerge={() => {
          setExtractOpen(false);
          setSelectedMergePaths([item.path]);
          setMergeOpen((v) => !v);
        }}
        onToggleInspector={onToggleInspector}
      />

      <PdfToolsModal
        extractOpen={extractOpen}
        mergeOpen={mergeOpen}
        toolMessage={toolMessage}
        toolBusy={toolBusy}
        pagesSpec={pagesSpec}
        extractName={extractName}
        mergeName={mergeName}
        workspacePdfs={workspacePdfs}
        selectedMergePaths={selectedMergePaths}
        onPagesSpecChange={setPagesSpec}
        onExtractNameChange={setExtractName}
        onMergeNameChange={setMergeName}
        onToggleMergePath={(path) =>
          setSelectedMergePaths((prev) =>
            prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
          )
        }
        onExtractSubmit={() => void handleExtractPages()}
        onMergeSubmit={() => void handleMergePdfs()}
        onCloseExtract={() => setExtractOpen(false)}
        onCloseMerge={() => setMergeOpen(false)}
        onClearMessage={() => setToolMessage(null)}
      />

      {/* Main Split Area */}
      <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden">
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

        {textDrawerOpen && (
          <PdfTextDrawer
            pageNum={pageNum}
            copied={copied}
            searchQuery={searchQuery}
            searchMatches={searchMatches}
            currentPageText={currentPageText}
            onCopyText={handleCopyText}
            onSearchQueryChange={setSearchQuery}
            onSelectPage={setPageNum}
          />
        )}
      </div>
    </div>
  );
}
