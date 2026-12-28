import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { renderAsync } from "docx-preview";
import type { ModuleEditorProps } from "../../core/types";
import { isTauriRuntime } from "../../core/ipc";
import { openWithDefault } from "../explorer/api";
import { extractDocxInfo, readDocxBase64, type DocxInfo } from "./api";
import { DocxOutlineSidebar } from "./components/DocxOutlineSidebar";
import { DocxStage } from "./components/DocxStage";
import { DocxToolbar } from "./components/DocxToolbar";
import {
  applyFindHighlights,
  base64ToArrayBuffer,
  clearFindHighlights,
  collectOutlineHeadings,
  type OutlineHeading,
  type ViewMode,
} from "./docxHelpers";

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

  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [findHits, setFindHits] = useState<HTMLElement[]>([]);
  const [findIndex, setFindIndex] = useState(0);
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

    bodyEl.innerHTML = "";
    styleEl.innerHTML = "";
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

  // 3. Re-apply live DOM search highlights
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

  // 4. Keyboard shortcuts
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

  // 5. Intercept link clicks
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
    setZoom(Number(Math.min(1.6, Math.max(0.5, available / naturalWidth)).toFixed(2)));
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

  const handleOpenExternal = useCallback(() => {
    void openWithDefault(item.path).catch(console.error);
  }, [item.path]);

  const drawerMatches = useMemo(() => {
    const q = drawerQuery.trim().toLowerCase();
    if (!q || !docInfo?.paragraphs.length) return [];
    const results: { index: number; text: string }[] = [];
    docInfo.paragraphs.forEach((p, idx) => {
      if (p.toLowerCase().includes(q)) results.push({ index: idx + 1, text: p });
    });
    return results.slice(0, 120);
  }, [drawerQuery, docInfo]);

  return (
    <div
      className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      <DocxToolbar
        item={item}
        displayPageCount={renderedPageCount || docInfo?.metadata.pages || 0}
        wordCount={docInfo?.wordCount ?? 0}
        viewMode={viewMode}
        zoom={zoom}
        outlineOpen={outlineOpen}
        textDrawerOpen={textDrawerOpen}
        inspectorOpen={inspectorOpen}
        findOpen={findOpen}
        findQuery={findQuery}
        findHitCount={findHits.length}
        findIndex={findIndex}
        findInputRef={findInputRef}
        onToggleOutline={() => setOutlineOpen((v) => !v)}
        onSetViewMode={setViewMode}
        onZoomChange={setZoom}
        onFitWidth={handleFitWidth}
        onToggleFind={() => {
          setFindOpen((prev) => {
            const next = !prev;
            if (next) window.setTimeout(() => findInputRef.current?.focus(), 20);
            else setFindQuery("");
            return next;
          });
        }}
        onFindQueryChange={setFindQuery}
        onJumpToFindHit={jumpToFindHit}
        onCloseFind={() => {
          setFindOpen(false);
          setFindQuery("");
        }}
        onToggleTextDrawer={() => setTextDrawerOpen((v) => !v)}
        onReload={() => setReloadNonce((n) => n + 1)}
        onOpenExternal={handleOpenExternal}
        onToggleInspector={onToggleInspector}
      />

      <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden">
        {outlineOpen && !loading && !error && (
          <DocxOutlineSidebar
            outlineTab={outlineTab}
            headings={headings}
            renderedPageCount={renderedPageCount}
            activeHeadingId={activeHeadingId}
            docInfo={docInfo}
            onSetOutlineTab={setOutlineTab}
            onSelectHeading={(h) => {
              setActiveHeadingId(h.id);
              h.element.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
            onScrollToPage={handleScrollToPage}
          />
        )}

        <DocxStage
          loading={loading}
          rendering={rendering}
          error={error}
          viewMode={viewMode}
          zoom={zoom}
          viewportRef={viewportRef}
          bodyContainerRef={bodyContainerRef}
          styleContainerRef={styleContainerRef}
          onDocumentClick={handleDocumentClick}
          onRetry={() => setReloadNonce((n) => n + 1)}
          onOpenExternal={handleOpenExternal}
          textDrawerOpen={textDrawerOpen}
          docInfo={docInfo}
          copied={copied}
          drawerQuery={drawerQuery}
          drawerMatches={drawerMatches}
          onCopyText={handleCopyText}
          onDrawerQueryChange={setDrawerQuery}
        />
      </div>
    </div>
  );
}
