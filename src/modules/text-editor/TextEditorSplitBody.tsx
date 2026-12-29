import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { EditorView } from "@codemirror/view";
import { syncEditorDoc, useCodeMirrorView } from "./useCodeMirrorView";

interface TextEditorSplitBodyProps {
  enabled: boolean;
  ext: string;
  isMarkdown: boolean;
  itemPath: string;
  docRef: RefObject<string>;
  primaryViewRef: React.MutableRefObject<EditorView | null>;
  onSave: () => void;
  onOpenFind: (replace: boolean) => void;
  onDocChange: (text: string) => void;
  onCursorChange: (cursor: { ln: number; col: number }) => void;
}

export function TextEditorSplitBody({
  enabled,
  ext,
  isMarkdown,
  itemPath,
  docRef,
  primaryViewRef,
  onSave,
  onOpenFind,
  onDocChange,
  onCursorChange,
}: TextEditorSplitBodyProps) {
  const [splitRatio, setSplitRatio] = useState(0.5);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const syncingRef = useRef(false);

  const leftViewRef = useRef<EditorView | null>(null);
  const rightViewRef = useRef<EditorView | null>(null);

  const handleSyncChange = useCallback(
    (side: "left" | "right") => (text: string) => {
      if (syncingRef.current) return;
      docRef.current = text;
      onDocChange(text);
      syncingRef.current = true;
      try {
        syncEditorDoc(side === "left" ? rightViewRef.current : leftViewRef.current, text);
      } finally {
        syncingRef.current = false;
      }
    },
    [docRef, onDocChange]
  );

  const leftView = useCodeMirrorView({
    enabled,
    containerRef: leftRef,
    initialDocRef: docRef,
    ext,
    isMarkdown,
    liveMd: false,
    itemPath,
    autoFocus: true,
    onSave,
    onOpenFind,
    onDocChange: handleSyncChange("left"),
    onCursorChange,
    onFocus: (v) => {
      primaryViewRef.current = v;
    },
  });

  const rightView = useCodeMirrorView({
    enabled,
    containerRef: rightRef,
    initialDocRef: docRef,
    ext,
    isMarkdown,
    liveMd: isMarkdown,
    itemPath,
    autoFocus: false,
    onSave,
    onOpenFind,
    onDocChange: handleSyncChange("right"),
    onCursorChange,
    onFocus: (v) => {
      primaryViewRef.current = v;
    },
  });

  leftViewRef.current = leftView.current;
  rightViewRef.current = rightView.current;

  useEffect(() => {
    primaryViewRef.current = leftView.current;
    return () => {
      primaryViewRef.current = null;
    };
  }, [leftView, primaryViewRef]);

  const handleDividerPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    const container = splitContainerRef.current;
    if (!container) return;

    const onMove = (ev: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const next = (ev.clientX - rect.left) / rect.width;
      setSplitRatio(Math.max(0.25, Math.min(0.75, next)));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <div
      ref={splitContainerRef}
      className="flex-1 min-h-0 flex overflow-hidden"
      onContextMenu={(e) => e.stopPropagation()}
    >
      <div
        className="flex flex-col min-w-0 min-h-0 overflow-hidden"
        style={{ width: `${splitRatio * 100}%` }}
      >
        <div
          className="h-[22px] shrink-0 px-3 border-b flex items-center font-mono-tech text-[9.5px] uppercase tracking-[0.1em]"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-surface)",
            color: "var(--ink-faint)",
          }}
        >
          {isMarkdown ? "Source" : "Primary Pane"}
        </div>
        <div ref={leftRef} className="flex-1 min-h-0 overflow-hidden" />
      </div>

      <div
        onPointerDown={handleDividerPointerDown}
        className="w-[4px] shrink-0 cursor-col-resize hover:bg-[var(--accent)] transition-colors"
        style={{ backgroundColor: "var(--rule)" }}
        title="Drag to resize split pane"
      />

      <div
        className="flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden"
      >
        <div
          className="h-[22px] shrink-0 px-3 border-b flex items-center font-mono-tech text-[9.5px] uppercase tracking-[0.1em]"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-surface)",
            color: "var(--ink-faint)",
          }}
        >
          {isMarkdown ? "Live Preview" : "Split Pane"}
        </div>
        <div ref={rightRef} className="flex-1 min-h-0 overflow-hidden" />
      </div>
    </div>
  );
}
