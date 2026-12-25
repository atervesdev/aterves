import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { renderAsync } from "docx-preview";
import {
  AlignJustify,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FileText,
  ListTree,
  Maximize2,
  PanelLeft,
  PanelRight,
  RefreshCw,
  Search,
  StickyNote,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { ModuleEditorProps } from "../../core/types";
import { isTauriRuntime } from "../../core/ipc";
import { Button } from "../../core/ui";
import { openWithDefault } from "../explorer/api";
import { extractDocxInfo, readDocxBase64, type DocxInfo } from "./api";

type ViewMode = "page" | "flow";

interface OutlineHeading {
  id: string;
  level: number;
  text: string;
  element: HTMLElement;
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function clearFindHighlights(root: HTMLElement): void {
  const marks = root.querySelectorAll("mark.aterves-docx-find-hit");
  marks.forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    parent.replaceChild(document.createTextNode(mark.textContent ?? ""), mark);
    parent.normalize();
  });
}

function applyFindHighlights(root: HTMLElement, query: string): HTMLElement[] {
  clearFindHighlights(root);
  const q = query.trim();
  if (!q) return [];

  const qLower = q.toLowerCase();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      const tag = parent.tagName;
      if (tag === "STYLE" || tag === "SCRIPT" || tag === "NOSCRIPT") {
        return NodeFilter.FILTER_REJECT;
      }
      if (!node.nodeValue || !node.nodeValue.toLowerCase().includes(qLower)) {
        return NodeFilter.FILTER_SKIP;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const textNodes: Text[] = [];
  let currentNode = walker.nextNode();
  while (currentNode) {
    textNodes.push(currentNode as Text);
    currentNode = walker.nextNode();
  }

  const hits: HTMLElement[] = [];
  const maxHits = 500;

  for (const textNode of textNodes) {
    if (hits.length >= maxHits) break;
    const raw = textNode.nodeValue ?? "";
    const lower = raw.toLowerCase();
    let idx = lower.indexOf(qLower);
    if (idx < 0) continue;

    const frag = document.createDocumentFragment();
    let cursor = 0;

    while (idx >= 0 && hits.length < maxHits) {
      if (idx > cursor) {
        frag.appendChild(document.createTextNode(raw.slice(cursor, idx)));
      }
      const mark = document.createElement("mark");
      mark.className = "aterves-docx-find-hit";
      mark.textContent = raw.slice(idx, idx + q.length);
      frag.appendChild(mark);
      hits.push(mark);

      cursor = idx + q.length;
      idx = lower.indexOf(qLower, cursor);
    }

    if (cursor < raw.length) {
      frag.appendChild(document.createTextNode(raw.slice(cursor)));
    }
    textNode.parentNode?.replaceChild(frag, textNode);
  }

  return hits;
}

function collectOutlineHeadings(root: HTMLElement): OutlineHeading[] {
  const candidates = root.querySelectorAll<HTMLElement>(
    'h1, h2, h3, h4, h5, h6, p[class*="heading"], p[class*="Heading"], p[class*="title"], p[class*="Title"]'
  );
  const headings: OutlineHeading[] = [];
  const seen = new Set<HTMLElement>();

  candidates.forEach((el, idx) => {
    if (seen.has(el)) return;
    const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    if (!text || text.length > 180) return;

    let level = 1;
    const tag = el.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) {
      level = Number(tag.slice(1));
    } else {
      const cls = el.className || "";
      const m = cls.match(/heading[_-]?([1-6])/i);
      if (m) {
        level = Number(m[1]);
      } else if (/subtitle/i.test(cls)) {
        level = 2;
      } else if (/title/i.test(cls)) {
        level = 1;
      } else {
        return;
      }
    }

    seen.add(el);
    headings.push({
      id: `docx-h-${idx}`,
      level: Math.max(1, Math.min(4, level)),
      text,
      element: el,
    });
  });

  return headings;
}

function formatIsoDate(raw?: string | null): string | null {
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function DocxViewerPane({
  item,
  inspectorOpen,
  onToggleInspector,
  isActive = true,
}: ModuleEditorProps) {
  const rawScopeId = useId();
  const scopeClass = useMemo(
    () => `aterves-docx-${rawScopeId.replace(/[^a-zA-Z0-9_-]/g, "")}`,
    [rawScopeId]
  );

  const [rawBuffer, setRawBuffer] = useState<ArrayBuffer | null>(null);
  const [docInfo, setDocInfo] = useState<DocxInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [viewMode, setViewMode] = useState<ViewMode>("page");
  const [zoom, setZoom] = useState(1);
  const [outlineOpen, setOutlineOpen] = useState(true);
  const [outlineTab, setOutlineTab] = useState<"outline" | "pages">("outline");
  const [textDrawerOpen, setTextDrawerOpen] = useState(false);

  const [headings, setHeadings] = useState<OutlineHeading[]>([]);
  const [renderedPageCount, setRenderedPageCount] = useState(0);
  const [activeHeadingId, setActiveHeadingId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Live DOM find
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [findHits, setFindHits] = useState<HTMLElement[]>([]);
  const [findIndex, setFindIndex] = useState(0);

  // Text drawer filter
  const [drawerQuery, setDrawerQuery] = useState("");

  const viewportRef = useRef<HTMLDivElement>(null);
  const bodyContainerRef = useRef<HTMLDivElement>(null);
  const styleContainerRef = useRef<HTMLDivElement>(null);
  const findInputRef = useRef<HTMLInputElement>(null);

  // 1. Load DOCX bytes + backend text/metadata info
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setRawBuffer(null);
    setDocInfo(null);
    setHeadings([]);
    setRenderedPageCount(0);

    void (async () => {
      try {
        let buf: ArrayBuffer;
        if (isTauriRuntime()) {
          try {
            const res = await fetch(convertFileSrc(item.path));
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            buf = await res.arrayBuffer();
          } catch {
            const b64 = await readDocxBase64(item.path);
            if (cancelled) return;
            buf = base64ToArrayBuffer(b64);
          }
        } else {
          const b64 = await readDocxBase64(item.path);
          if (cancelled) return;
          buf = base64ToArrayBuffer(b64);
        }
        if (cancelled) return;
        setRawBuffer(buf);
        setLoading(false);

        extractDocxInfo(item.path)
          .then((info) => {
            if (!cancelled) setDocInfo(info);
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
  }, [item.path, reloadNonce]);

  // 2. Render DOCX via docx-preview whenever buffer or viewMode changes
  useEffect(() => {
    const bodyEl = bodyContainerRef.current;
    const styleEl = styleContainerRef.current;
    if (!rawBuffer || !bodyEl || !styleEl) return;

    let cancelled = false;
    setRendering(true);
    setError(null);
    setFindHits([]);
    setFindIndex(0);

    // Clear previous render cleanly
    bodyEl.innerHTML = "";
    styleEl.innerHTML = "";

    // Clone buffer because JSZip / docx-preview may read across passes
    const dataCopy = rawBuffer.slice(0);

    void (async () => {
      try {
        await renderAsync(dataCopy, bodyEl, styleEl, {
          className: scopeClass,
          inWrapper: true,
          ignoreWidth: viewMode === "flow",
          ignoreHeight: viewMode === "flow",
          ignoreFonts: false,
          breakPages: viewMode === "page",
          ignoreLastRenderedPageBreak: true,
          experimental: false,
          trimXmlDeclaration: true,
          useBase64URL: true,
          renderHeaders: true,
          renderFooters: true,
          renderFootnotes: true,
          renderEndnotes: true,
          renderChanges: false,
          renderComments: false,
        });
        if (cancelled) return;

        const sections = bodyEl.querySelectorAll(`section.${scopeClass}`);
        setRenderedPageCount(sections.length);
        const foundHeadings = collectOutlineHeadings(bodyEl);
        setHeadings(foundHeadings);
        setOutlineTab(foundHeadings.length > 0 ? "outline" : "pages");
        setRendering(false);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
          setRendering(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [rawBuffer, viewMode, scopeClass]);

  // 3. Re-apply live DOM search highlights when query or render completes
  useEffect(() => {
    const bodyEl = bodyContainerRef.current;
    if (!bodyEl || rendering || loading) return;

    if (!findOpen || !findQuery.trim()) {
      clearFindHighlights(bodyEl);
      setFindHits([]);
      setFindIndex(0);
      return;
    }

    const hits = applyFindHighlights(bodyEl, findQuery);
    setFindHits(hits);
    setFindIndex(0);
    if (hits.length > 0) {
      hits[0].classList.add("is-current");
      hits[0].scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [findOpen, findQuery, rendering, loading]);

  // Highlight active match when cycling findIndex
  const jumpToFindHit = useCallback(
    (nextIdx: number) => {
      if (findHits.length === 0) return;
      const wrapped = ((nextIdx % findHits.length) + findHits.length) % findHits.length;
      findHits.forEach((el, idx) => {
        el.classList.toggle("is-current", idx === wrapped);
      });
      setFindIndex(wrapped);
      findHits[wrapped]?.scrollIntoView({ behavior: "smooth", block: "center" });
    },
    [findHits]
  );

  // 4. Keyboard shortcuts (Ctrl+F for find, Ctrl+=/Ctrl+-/Ctrl+0 for zoom)
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setFindOpen(true);
        window.setTimeout(() => {
          findInputRef.current?.focus();
          findInputRef.current?.select();
        }, 20);
      } else if (e.key === "Escape" && findOpen) {
        e.preventDefault();
        setFindOpen(false);
        setFindQuery("");
      } else if ((e.ctrlKey || e.metaKey) && (e.key === "=" || e.key === "+")) {
        e.preventDefault();
        setZoom((z) => Math.min(2.2, Number((z + 0.1).toFixed(2))));
      } else if ((e.ctrlKey || e.metaKey) && e.key === "-") {
        e.preventDefault();
        setZoom((z) => Math.max(0.5, Number((z - 0.1).toFixed(2))));
      } else if ((e.ctrlKey || e.metaKey) && e.key === "0") {
        e.preventDefault();
        setZoom(1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isActive, findOpen]);

  // 5. Intercept link clicks inside the rendered DOCX so WebView never navigates away
  const handleDocumentClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const anchor = target?.closest("a");
    if (!anchor) return;
    const href = anchor.getAttribute("href");
    if (!href) return;

    e.preventDefault();
    if (href.startsWith("#")) {
      const id = href.slice(1);
      const dest =
        bodyContainerRef.current?.querySelector(`[id="${CSS.escape(id)}"]`) ||
        bodyContainerRef.current?.querySelector(`[name="${CSS.escape(id)}"]`);
      dest?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (/^(https?:|mailto:)/i.test(href)) {
      void openWithDefault(href).catch(console.error);
    }
  }, []);

  const handleFitWidth = useCallback(() => {
    const vp = viewportRef.current;
    const section = bodyContainerRef.current?.querySelector<HTMLElement>(`section.${scopeClass}`);
    if (!vp || !section) {
      setZoom(1);
      return;
    }
    const naturalWidth = section.offsetWidth;
    if (naturalWidth <= 0) {
      setZoom(1);
      return;
    }
    const available = Math.max(320, vp.clientWidth - 56);
    const ratio = Number(Math.min(1.6, Math.max(0.5, available / naturalWidth)).toFixed(2));
    setZoom(ratio);
  }, [scopeClass]);

  const handleScrollToPage = useCallback(
    (pageIdx: number) => {
      const sections = bodyContainerRef.current?.querySelectorAll<HTMLElement>(
        `section.${scopeClass}`
      );
      sections?.[pageIdx]?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    [scopeClass]
  );

  const handleCopyText = useCallback(() => {
    const txt = docInfo?.text || bodyContainerRef.current?.innerText || "";
    if (!txt.trim()) return;
    void navigator.clipboard.writeText(txt).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  }, [docInfo]);

  const drawerMatches = useMemo(() => {
    const q = drawerQuery.trim().toLowerCase();
    if (!q || !docInfo?.paragraphs.length) return [];
    const results: { index: number; text: string }[] = [];
    docInfo.paragraphs.forEach((p, idx) => {
      if (p.toLowerCase().includes(q)) {
        results.push({ index: idx + 1, text: p });
      }
    });
    return results.slice(0, 120);
  }, [drawerQuery, docInfo]);

  const displayPageCount = renderedPageCount || docInfo?.metadata.pages || 0;
  const wordCount = docInfo?.wordCount ?? 0;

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
        {/* Left: Outline toggle, filename & badge */}
        <div className="flex items-center gap-1.5 min-w-0">
          <Button
            variant={outlineOpen ? "primary" : "icon"}
            size="sm"
            onClick={() => setOutlineOpen((v) => !v)}
            title="Toggle Document Outline"
          >
            <PanelLeft className="w-3.5 h-3.5 stroke-[1.4]" />
          </Button>
          <span
            className="text-[12.5px] font-light truncate max-w-[230px]"
            style={{ color: "var(--ink-primary)" }}
            title={item.relPath}
          >
            {item.name}
          </span>
          <span
            className="font-mono-tech text-[9.5px] px-1.5 py-0.5 rounded-[2px] border shrink-0"
            style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
          >
            DOCX
            {displayPageCount > 0 ? ` · ${displayPageCount}p` : ""}
            {wordCount > 0 ? ` · ${wordCount.toLocaleString()}w` : ""}
          </span>
          <span
            className="font-mono-tech text-[9px] uppercase tracking-[0.12em] px-1.5 py-0.5 rounded-[2px] border shrink-0"
            style={{
              borderColor: "var(--rule)",
              color: "var(--ink-faint)",
            }}
          >
            READ-ONLY
          </span>
        </div>

        {/* Center: View Mode & Zoom */}
        <div className="flex items-center gap-1">
          <div
            className="flex items-center rounded-[2px] border p-0.5"
            style={{ borderColor: "var(--rule-strong)", backgroundColor: "var(--bg-canvas)" }}
          >
            <button
              type="button"
              onClick={() => setViewMode("page")}
              className="px-2 h-5 rounded-[1px] flex items-center gap-1 font-mono-tech text-[9.5px] uppercase tracking-[0.08em] cursor-pointer transition-colors"
              style={{
                backgroundColor: viewMode === "page" ? "var(--ink-primary)" : "transparent",
                color: viewMode === "page" ? "var(--bg-canvas)" : "var(--ink-muted)",
              }}
              title="Word Page Layout"
            >
              <StickyNote className="w-2.5 h-2.5" />
              <span>Page</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("flow")}
              className="px-2 h-5 rounded-[1px] flex items-center gap-1 font-mono-tech text-[9.5px] uppercase tracking-[0.08em] cursor-pointer transition-colors"
              style={{
                backgroundColor: viewMode === "flow" ? "var(--ink-primary)" : "transparent",
                color: viewMode === "flow" ? "var(--bg-canvas)" : "var(--ink-muted)",
              }}
              title="Responsive Flow Width"
            >
              <AlignJustify className="w-2.5 h-2.5" />
              <span>Flow</span>
            </button>
          </div>

          <span className="w-[1px] h-4 mx-1" style={{ backgroundColor: "var(--rule)" }} />

          <Button
            variant="icon"
            size="sm"
            onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.1).toFixed(2))))}
            title="Zoom Out (Ctrl+-)"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </Button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="font-mono-tech text-[10.5px] w-11 text-center cursor-pointer hover:underline"
            style={{ color: "var(--ink-secondary)" }}
            title="Reset Zoom to 100% (Ctrl+0)"
          >
            {Math.round(zoom * 100)}%
          </button>
          <Button
            variant="icon"
            size="sm"
            onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.1).toFixed(2))))}
            title="Zoom In (Ctrl++)"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </Button>
          <Button
            variant="icon"
            size="sm"
            onClick={handleFitWidth}
            title="Fit Page Width"
          >
            <Maximize2 className="w-3 h-3" />
          </Button>
        </div>

        {/* Right: Find, Text/Info, Reload, External App, Inspector */}
        <div className="flex items-center gap-1">
          <Button
            variant={findOpen ? "primary" : "ghost"}
            size="sm"
            onClick={() => {
              setFindOpen((prev) => {
                const next = !prev;
                if (next) {
                  window.setTimeout(() => findInputRef.current?.focus(), 20);
                } else {
                  setFindQuery("");
                }
                return next;
              });
            }}
            title="Find in Document (Ctrl+F)"
          >
            <Search className="w-3.5 h-3.5 mr-1" />
            <span>Find</span>
          </Button>
          <Button
            variant={textDrawerOpen ? "primary" : "ghost"}
            size="sm"
            onClick={() => setTextDrawerOpen((v) => !v)}
            title="Document Info & Extracted Text"
          >
            <FileText className="w-3.5 h-3.5 mr-1" />
            <span>Text</span>
          </Button>
          <Button
            variant="icon"
            size="sm"
            onClick={() => setReloadNonce((n) => n + 1)}
            title="Reload from Disk"
          >
            <RefreshCw className="w-3.5 h-3.5 stroke-[1.4]" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void openWithDefault(item.path).catch(console.error)}
            title="Open in Default App (Word / LibreOffice)"
          >
            <ExternalLink className="w-3.5 h-3.5 mr-1" />
            <span>Open App</span>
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

      {/* Inline Find Bar */}
      {findOpen && (
        <div
          className="px-3 py-1.5 border-b flex items-center justify-end gap-2 select-none"
          style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--rule)" }}
        >
          <div className="relative flex items-center">
            <Search
              className="w-3 h-3 absolute left-2 pointer-events-none"
              style={{ color: "var(--ink-faint)" }}
            />
            <input
              ref={findInputRef}
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  jumpToFindHit(e.shiftKey ? findIndex - 1 : findIndex + 1);
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setFindOpen(false);
                  setFindQuery("");
                }
              }}
              placeholder="Find in document…"
              className="w-60 h-7 pl-7 pr-2 text-[11.5px] rounded-[2px] border bg-transparent outline-none"
              style={{ borderColor: "var(--rule-strong)", color: "var(--ink-primary)" }}
            />
          </div>
          <span
            className="font-mono-tech text-[10px] min-w-[54px] text-center"
            style={{ color: "var(--ink-muted)" }}
          >
            {findQuery.trim()
              ? findHits.length > 0
                ? `${findIndex + 1} / ${findHits.length}`
                : "0 / 0"
              : "—"}
          </span>
          <Button
            variant="icon"
            size="sm"
            disabled={findHits.length === 0}
            onClick={() => jumpToFindHit(findIndex - 1)}
            title="Previous Match (Shift+Enter)"
          >
            <ChevronUp className="w-3.5 h-3.5" />
          </Button>
          <Button
            variant="icon"
            size="sm"
            disabled={findHits.length === 0}
            onClick={() => jumpToFindHit(findIndex + 1)}
            title="Next Match (Enter)"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </Button>
          <Button
            variant="icon"
            size="sm"
            onClick={() => {
              setFindOpen(false);
              setFindQuery("");
            }}
            title="Close Find (Esc)"
          >
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}

      {/* Main Split Area */}
      <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden">
        {/* Left Outline / Pages Rail */}
        {outlineOpen && !loading && !error && (
          <div
            className="w-[210px] shrink-0 border-r flex flex-col min-h-0 select-none"
            style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
          >
            <div
              className="px-2.5 py-2 border-b flex items-center justify-between gap-1"
              style={{ borderColor: "var(--rule)" }}
            >
              <div className="flex items-center gap-1">
                <ListTree className="w-3 h-3" style={{ color: "var(--ink-muted)" }} />
                <span
                  className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {outlineTab === "outline" ? "Outline" : "Pages"}
                </span>
              </div>
              {renderedPageCount > 1 && (
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => setOutlineTab("outline")}
                    className="px-1.5 py-0.5 rounded-[2px] font-mono-tech text-[9px] uppercase cursor-pointer"
                    style={{
                      backgroundColor:
                        outlineTab === "outline" ? "var(--bg-active)" : "transparent",
                      color:
                        outlineTab === "outline" ? "var(--ink-primary)" : "var(--ink-muted)",
                    }}
                  >
                    TOC
                  </button>
                  <button
                    type="button"
                    onClick={() => setOutlineTab("pages")}
                    className="px-1.5 py-0.5 rounded-[2px] font-mono-tech text-[9px] uppercase cursor-pointer"
                    style={{
                      backgroundColor:
                        outlineTab === "pages" ? "var(--bg-active)" : "transparent",
                      color:
                        outlineTab === "pages" ? "var(--ink-primary)" : "var(--ink-muted)",
                    }}
                  >
                    {renderedPageCount}p
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
              {outlineTab === "outline" ? (
                headings.length > 0 ? (
                  headings.map((h) => {
                    const active = activeHeadingId === h.id;
                    return (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => {
                          setActiveHeadingId(h.id);
                          h.element.scrollIntoView({ behavior: "smooth", block: "start" });
                        }}
                        className="w-full text-left py-1.5 pr-2 rounded-[2px] text-[11px] leading-snug hover:bg-[var(--bg-hover)] transition-colors cursor-pointer truncate block"
                        style={{
                          paddingLeft: `${8 + (h.level - 1) * 10}px`,
                          color: active ? "var(--accent)" : "var(--ink-secondary)",
                          backgroundColor: active ? "var(--bg-active)" : "transparent",
                          fontWeight: h.level === 1 ? 500 : 300,
                        }}
                        title={h.text}
                      >
                        {h.text}
                      </button>
                    );
                  })
                ) : (
                  <div
                    className="p-2 text-[11px] font-light leading-relaxed"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    No heading styles detected in this document.
                  </div>
                )
              ) : (
                Array.from({ length: renderedPageCount }, (_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleScrollToPage(idx)}
                    className="w-full text-left px-2.5 py-1.5 rounded-[2px] border flex items-center justify-between hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                    style={{ borderColor: "var(--rule)" }}
                  >
                    <span className="text-[11px]" style={{ color: "var(--ink-secondary)" }}>
                      Section / Page
                    </span>
                    <span className="font-mono-tech text-[10px]" style={{ color: "var(--ink-muted)" }}>
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                  </button>
                ))
              )}
            </div>

            {/* Compact stats footer */}
            {docInfo && (
              <div
                className="px-3 py-2 border-t font-mono-tech text-[9.5px] space-y-0.5"
                style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
              >
                <div className="flex justify-between">
                  <span>WORDS</span>
                  <span style={{ color: "var(--ink-secondary)" }}>
                    {docInfo.wordCount.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>PARAGRAPHS</span>
                  <span style={{ color: "var(--ink-secondary)" }}>
                    {docInfo.paragraphCount.toLocaleString()}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Document Viewport */}
        <div
          ref={viewportRef}
          className="flex-1 overflow-auto min-w-0 min-h-0 relative"
          style={{ backgroundColor: "var(--bg-canvas)" }}
        >
          {(loading || rendering) && !error && (
            <div className="h-full flex items-center justify-center">
              <div
                className="font-mono-tech text-[11.5px] tracking-[0.14em]"
                style={{ color: "var(--ink-muted)" }}
              >
                {loading ? "LOADING DOCX…" : "RENDERING DOCUMENT…"}
              </div>
            </div>
          )}

          {error && (
            <div className="h-full flex items-center justify-center p-6">
              <div className="max-w-md text-center space-y-3">
                <div
                  className="font-mono-tech text-[11px] uppercase tracking-[0.14em]"
                  style={{ color: "var(--accent)" }}
                >
                  DOCX LOAD ERROR
                </div>
                <p className="text-[12px] font-light" style={{ color: "var(--ink-secondary)" }}>
                  {error}
                </p>
                <div className="pt-1 flex items-center justify-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setReloadNonce((n) => n + 1)}
                  >
                    <RefreshCw className="w-3 h-3 mr-1.5" />
                    Retry
                  </Button>
                  <Button
                    variant="accent"
                    size="sm"
                    onClick={() => void openWithDefault(item.path).catch(console.error)}
                  >
                    <ExternalLink className="w-3 h-3 mr-1.5" />
                    Open in Default App
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Style injection container + rendered DOCX mount (kept mounted so refs are always valid) */}
          <div ref={styleContainerRef} className="hidden" />
          <div
            className={`aterves-docx-stage ${viewMode === "flow" ? "is-flow" : "is-page"} ${
              loading || rendering || error ? "hidden" : ""
            }`}
            style={{ zoom }}
            onClick={handleDocumentClick}
          >
            <div ref={bodyContainerRef} />
          </div>
        </div>

        {/* Right Text & Document Properties Drawer */}
        {textDrawerOpen && (
          <div
            className="w-[310px] shrink-0 border-l flex flex-col min-h-0"
            style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
          >
            <div className="p-3 border-b space-y-2.5" style={{ borderColor: "var(--rule)" }}>
              <div className="flex items-center justify-between">
                <span
                  className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  DOCUMENT TEXT &amp; INFO
                </span>
                <Button variant="ghost" size="sm" onClick={handleCopyText}>
                  {copied ? <Check className="w-3 h-3 mr-1" /> : <Copy className="w-3 h-3 mr-1" />}
                  <span>{copied ? "Copied" : "Copy All"}</span>
                </Button>
              </div>

              {/* Core OOXML Metadata */}
              {docInfo && (
                <div
                  className="p-2 rounded-[2px] border space-y-1 font-mono-tech text-[10px]"
                  style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-canvas)" }}
                >
                  {docInfo.metadata.title && (
                    <div className="flex justify-between gap-2">
                      <span style={{ color: "var(--ink-muted)" }}>TITLE</span>
                      <span
                        className="truncate text-right"
                        style={{ color: "var(--ink-primary)" }}
                        title={docInfo.metadata.title}
                      >
                        {docInfo.metadata.title}
                      </span>
                    </div>
                  )}
                  {docInfo.metadata.creator && (
                    <div className="flex justify-between gap-2">
                      <span style={{ color: "var(--ink-muted)" }}>AUTHOR</span>
                      <span className="truncate text-right" style={{ color: "var(--ink-secondary)" }}>
                        {docInfo.metadata.creator}
                      </span>
                    </div>
                  )}
                  {docInfo.metadata.lastModifiedBy &&
                    docInfo.metadata.lastModifiedBy !== docInfo.metadata.creator && (
                      <div className="flex justify-between gap-2">
                        <span style={{ color: "var(--ink-muted)" }}>EDITED BY</span>
                        <span
                          className="truncate text-right"
                          style={{ color: "var(--ink-secondary)" }}
                        >
                          {docInfo.metadata.lastModifiedBy}
                        </span>
                      </div>
                    )}
                  {formatIsoDate(docInfo.metadata.modified) && (
                    <div className="flex justify-between gap-2">
                      <span style={{ color: "var(--ink-muted)" }}>MODIFIED</span>
                      <span className="truncate text-right" style={{ color: "var(--ink-secondary)" }}>
                        {formatIsoDate(docInfo.metadata.modified)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between gap-2">
                    <span style={{ color: "var(--ink-muted)" }}>STATS</span>
                    <span style={{ color: "var(--ink-secondary)" }}>
                      {docInfo.wordCount.toLocaleString()}w · {docInfo.charCount.toLocaleString()}ch
                    </span>
                  </div>
                </div>
              )}

              <div className="relative">
                <Search
                  className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2"
                  style={{ color: "var(--ink-faint)" }}
                />
                <input
                  value={drawerQuery}
                  onChange={(e) => setDrawerQuery(e.target.value)}
                  placeholder="Filter extracted paragraphs…"
                  className="w-full h-7 pl-7 pr-2 text-[11.5px] rounded-[2px] border bg-transparent outline-none"
                  style={{ borderColor: "var(--rule-strong)", color: "var(--ink-primary)" }}
                />
              </div>
            </div>

            {drawerQuery.trim() ? (
              <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
                <div
                  className="font-mono-tech text-[9.5px] px-1"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {drawerMatches.length} PARAGRAPH MATCH(ES)
                </div>
                {drawerMatches.map((m) => (
                  <div
                    key={m.index}
                    className="p-2 rounded-[2px] border select-text"
                    style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-canvas)" }}
                  >
                    <div className="font-mono-tech text-[9px]" style={{ color: "var(--accent)" }}>
                      ¶ {m.index}
                    </div>
                    <div
                      className="text-[11px] font-light mt-0.5 leading-relaxed whitespace-pre-wrap"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      {m.text}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div
                className="flex-1 overflow-y-auto p-3 font-mono-tech text-[11px] leading-relaxed whitespace-pre-wrap select-text"
                style={{ color: "var(--ink-secondary)" }}
              >
                {docInfo?.text || "No text extracted from this document."}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
