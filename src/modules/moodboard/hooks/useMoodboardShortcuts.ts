import { useEffect, useRef, type Dispatch, type RefObject, type SetStateAction } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { isTauriRuntime } from "../../../core/ipc";
import type { MoodboardEntry, MoodboardItem } from "../../../core/types";
import type { MultiSelectController } from "../../../core/hooks/useMultiSelect";
import { extractYoutubeVideoId } from "../../../core/youtubeUtils";
import { updateMoodboardItem } from "../api";
import { INTERNAL_CLIPBOARD_MARKER, isLikelyUrl } from "../canvasHelpers";
import { parseItemMeta, type MoodboardItemMeta, type MoodboardTool } from "../types";

interface UseMoodboardShortcutsOptions {
  board: MoodboardEntry | null;
  isActive: boolean;
  tool: MoodboardTool;
  setTool: Dispatch<SetStateAction<MoodboardTool>>;
  setSpaceHeld: Dispatch<SetStateAction<boolean>>;
  setSnapToGrid: Dispatch<SetStateAction<boolean>>;
  setIsDragOver: Dispatch<SetStateAction<boolean>>;
  itemsRef: RefObject<MoodboardItem[]>;
  setItems: Dispatch<SetStateAction<MoodboardItem[]>>;
  selectedIdsRef: RefObject<string[]>;
  itemSelection: MultiSelectController<string>;
  zoomRef: RefObject<number>;
  textColor: string;
  textSize: number;
  internalClipboardRef: RefObject<{ items: MoodboardItem[]; pasteCount: number } | null>;
  clientToCanvas: (cx: number, cy: number) => { x: number; y: number };
  viewportCenter: () => { x: number; y: number };
  addFilePathsAt: (paths: string[], baseX: number, baseY: number) => Promise<void>;
  addBrowserFilesAt: (files: File[], baseX: number, baseY: number) => Promise<void>;
  createCanvasItem: (
    kind: "text" | "note" | "link" | "draw" | "shape",
    params: { x: number; y: number; width?: number; height?: number; title?: string; content?: string; meta?: MoodboardItemMeta },
    options?: { selectAfter?: boolean; editAfter?: boolean; historyLabel?: string }
  ) => Promise<MoodboardItem | null>;
  duplicateItems: (items: MoodboardItem[], dx?: number, dy?: number) => Promise<void>;
  deleteItemsToAshtray: (ids: string[]) => Promise<void>;
  handleSelectAll: () => void;
  handleCopySelected: () => void;
  toggleLockSelected: () => void;
  adjustZoom: (nextZoom: number) => void;
  fitItemsInView: (items: MoodboardItem[]) => void;
  reorderSelectedZ: (dir: "front" | "back") => void;
  onDismissContextMenu: () => void;
  history: {
    undo: () => void | Promise<void>;
    redo: () => void | Promise<void>;
    push: (entry: { label: string; undo: () => void | Promise<void>; redo: () => void | Promise<void> }) => void;
  };
}

export function useMoodboardShortcuts(opts: UseMoodboardShortcutsOptions) {
  const nudgeSessionRef = useRef<{
    before: Map<string, { x: number; y: number }>;
    timer: number | null;
  } | null>(null);

  // Tauri native OS drag-and-drop
  useEffect(() => {
    if (!opts.board || !isTauriRuntime()) return;
    let unlisten: (() => void) | null = null;
    let mounted = true;
    void getCurrentWebview()
      .onDragDropEvent((event) => {
        if (!mounted) return;
        const payload = event.payload;
        if (payload.type === "enter" || payload.type === "over") opts.setIsDragOver(true);
        else if (payload.type === "leave") opts.setIsDragOver(false);
        else if (payload.type === "drop") {
          opts.setIsDragOver(false);
          const dpr = window.devicePixelRatio || 1;
          const world = opts.clientToCanvas(payload.position.x / dpr, payload.position.y / dpr);
          void opts.addFilePathsAt(payload.paths, world.x - 120, world.y - 80);
        }
      })
      .then((fn) => { if (mounted) unlisten = fn; else fn(); })
      .catch(console.error);
    return () => { mounted = false; if (unlisten) unlisten(); };
  }, [opts.board, opts.clientToCanvas, opts.addFilePathsAt, opts.setIsDragOver]);

  // Clipboard paste (Ctrl+V)
  useEffect(() => {
    if (!opts.board || !opts.isActive) return;
    const onPaste = (e: ClipboardEvent) => {
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || targetEl?.isContentEditable) return;

      const fileItems = Array.from(e.clipboardData?.items ?? [])
        .filter((it) => it.kind === "file")
        .map((it) => it.getAsFile())
        .filter((f): f is File => Boolean(f));
      const center = opts.viewportCenter();
      if (fileItems.length > 0) {
        e.preventDefault();
        void opts.addBrowserFilesAt(fileItems, center.x - 150, center.y - 110);
        return;
      }

      const text = e.clipboardData?.getData("text/plain") ?? "";
      const clip = opts.internalClipboardRef.current;
      if (clip && clip.items.length > 0 && (text === INTERNAL_CLIPBOARD_MARKER || text.trim() === "")) {
        e.preventDefault();
        clip.pasteCount += 1;
        const off = 28 * clip.pasteCount;
        void opts.duplicateItems(clip.items, off, off);
        return;
      }

      if (text.trim().length > 0) {
        e.preventDefault();
        const trimmed = text.trim();
        const ytId = extractYoutubeVideoId(trimmed);
        if (ytId) {
          void opts.createCanvasItem("link", { x: center.x - 200, y: center.y - 112, width: 400, height: 225, title: `YouTube (${ytId})`, content: trimmed });
        } else if (isLikelyUrl(trimmed)) {
          void opts.createCanvasItem("link", { x: center.x - 150, y: center.y - 56, content: trimmed });
        } else {
          void opts.createCanvasItem("text", { x: center.x - 110, y: center.y - 24, content: text, meta: { textColor: opts.textColor, fontSize: opts.textSize } });
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [opts.board, opts.isActive, opts.viewportCenter, opts.addBrowserFilesAt, opts.createCanvasItem, opts.duplicateItems, opts.textColor, opts.textSize, opts.internalClipboardRef]);

  // Keyboard shortcuts & Space hold-to-pan
  useEffect(() => {
    if (!opts.board || !opts.isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || Boolean(targetEl?.isContentEditable)) return;
      const mod = e.ctrlKey || e.metaKey;
      const keyLower = e.key.toLowerCase();

      if (e.code === "Space" && !e.repeat && !mod && !e.altKey) { e.preventDefault(); opts.setSpaceHeld(true); return; }
      if (mod && !e.shiftKey && !e.altKey && keyLower === "z") { e.preventDefault(); void opts.history.undo(); return; }
      if ((mod && !e.shiftKey && !e.altKey && keyLower === "y") || (mod && e.shiftKey && !e.altKey && keyLower === "z")) { e.preventDefault(); void opts.history.redo(); return; }
      if (mod && !e.shiftKey && !e.altKey && keyLower === "a") { e.preventDefault(); opts.handleSelectAll(); return; }
      if (mod && !e.shiftKey && !e.altKey && keyLower === "c" && opts.selectedIdsRef.current.length > 0) { e.preventDefault(); opts.handleCopySelected(); return; }
      if (mod && !e.shiftKey && !e.altKey && keyLower === "d" && opts.selectedIdsRef.current.length > 0) {
        e.preventDefault();
        const idSet = new Set(opts.selectedIdsRef.current);
        void opts.duplicateItems(opts.itemsRef.current.filter((it) => idSet.has(it.id)), 28, 28);
        return;
      }
      if (mod && !e.shiftKey && !e.altKey && keyLower === "l" && opts.selectedIdsRef.current.length > 0) { e.preventDefault(); opts.toggleLockSelected(); return; }
      if (mod && !e.altKey) {
        if (e.key === "0") { e.preventDefault(); opts.adjustZoom(1); return; }
        if (e.key === "=" || e.key === "+") { e.preventDefault(); opts.adjustZoom(opts.zoomRef.current * 1.2); return; }
        if (e.key === "-") { e.preventDefault(); opts.adjustZoom(opts.zoomRef.current / 1.2); return; }
      }
      if (e.shiftKey && !mod && !e.altKey) {
        if (e.code === "Digit1") { e.preventDefault(); opts.fitItemsInView(opts.itemsRef.current); return; }
        if (e.code === "Digit2" && opts.selectedIdsRef.current.length > 0) {
          e.preventDefault();
          const idSet = new Set(opts.selectedIdsRef.current);
          opts.fitItemsInView(opts.itemsRef.current.filter((it) => idSet.has(it.id)));
          return;
        }
      }
      if ((e.key === "Delete" || e.key === "Backspace") && opts.selectedIdsRef.current.length > 0) {
        e.preventDefault();
        void opts.deleteItemsToAshtray(opts.selectedIdsRef.current);
        return;
      }
      if (e.key === "Escape") {
        opts.onDismissContextMenu();
        if (opts.tool !== "select") opts.setTool("select");
        else if (opts.selectedIdsRef.current.length > 0) opts.itemSelection.clearSelection();
        return;
      }
      if (!mod && !e.altKey && opts.selectedIdsRef.current.length > 0) {
        if (e.key === "]") { e.preventDefault(); opts.reorderSelectedZ("front"); return; }
        if (e.key === "[") { e.preventDefault(); opts.reorderSelectedZ("back"); return; }
      }
      if (!mod && !e.altKey && opts.selectedIdsRef.current.length > 0 && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        const idSet = new Set(opts.selectedIdsRef.current);
        const unlocked = opts.itemsRef.current.filter((it) => idSet.has(it.id) && !parseItemMeta(it.metaJson).locked);
        if (unlocked.length === 0) return;
        if (!nudgeSessionRef.current) {
          nudgeSessionRef.current = { before: new Map(unlocked.map((it) => [it.id, { x: it.x, y: it.y }])), timer: null };
        }
        if (nudgeSessionRef.current.timer) window.clearTimeout(nudgeSessionRef.current.timer);
        const unlockedSet = new Set(unlocked.map((it) => it.id));
        opts.setItems((prev) => prev.map((it) => (unlockedSet.has(it.id) ? { ...it, x: it.x + dx, y: it.y + dy } : it)));
        nudgeSessionRef.current.timer = window.setTimeout(() => {
          const session = nudgeSessionRef.current;
          nudgeSessionRef.current = null;
          if (!session) return;
          const after = new Map<string, { x: number; y: number }>();
          for (const id of session.before.keys()) {
            const cur = opts.itemsRef.current.find((it) => it.id === id);
            if (cur) { after.set(id, { x: cur.x, y: cur.y }); void updateMoodboardItem(id, { x: cur.x, y: cur.y }).catch(console.error); }
          }
          const applyNudge = (map: typeof after) => {
            opts.setItems((prev) => prev.map((it) => (map.has(it.id) ? { ...it, ...map.get(it.id)! } : it)));
            for (const [id, p] of map.entries()) void updateMoodboardItem(id, { x: p.x, y: p.y }).catch(console.error);
          };
          opts.history.push({ label: "Nudge items", undo: () => applyNudge(session.before), redo: () => applyNudge(after) });
        }, 380);
        return;
      }
      if (!mod && !e.shiftKey && !e.altKey) {
        const map: Record<string, MoodboardTool> = { v: "select", h: "hand", t: "text", n: "note", p: "pen", m: "marker", e: "eraser", s: "shape" };
        if (map[keyLower]) opts.setTool(map[keyLower]);
        else if (keyLower === "g") opts.setSnapToGrid((prev) => !prev);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => { if (e.code === "Space") opts.setSpaceHeld(false); };
    const onBlur = () => opts.setSpaceHeld(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [opts]);
}
