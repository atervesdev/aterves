import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
  ArrowLeft,
  Check,
  Flame,
  GripHorizontal,
  Maximize2,
  Minus,
  Pencil,
  Plus,
  StickyNote,
  Trash2,
  Upload,
} from "lucide-react";
import type { Dictionary, Locale } from "../../core/i18n";
import { getSubLabel } from "../../core/i18n";
import { isTauriRuntime } from "../../core/ipc";
import type { MoodboardEntry, MoodboardItem } from "../../core/types";
import { Modal } from "../../core/ui";
import { useMultiSelect } from "../../core/hooks/useMultiSelect";
import { ZineEmptyArt, ZineKanjiStamp } from "../../core/components/ZineArt";
import { openInBrowser, openWithDefault } from "../explorer/api";
import { extractYoutubeVideoId, getYoutubeEmbedUrl } from "../youtube/api";
import {
  addMoodboardBytesItem,
  addMoodboardFileItem,
  addMoodboardTextItem,
  flickMoodboardItemToAshtray,
  listMoodboardItems,
  pickMoodboardFilesDialog,
  updateMoodboardItem,
  updateMoodboardViewport,
} from "./api";

interface MoodboardPaneProps {
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  boards: MoodboardEntry[];
  board: MoodboardEntry | null;
  onSelectBoard: (boardId: string) => void;
  onBackToList: () => void;
  onCreateBoard: (name?: string) => Promise<void>;
  onRenameBoard: (boardId: string, name: string) => Promise<void>;
  onDeleteBoard: (boardId: string) => Promise<void>;
  onItemsChanged: () => void;
  isActive?: boolean;
}

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 2.5;

function toAssetUrl(assetPath: string): string {
  if (!assetPath) return "";
  if (assetPath.startsWith("blob:") || assetPath.startsWith("data:") || assetPath.startsWith("http")) {
    return assetPath;
  }
  return isTauriRuntime() ? convertFileSrc(assetPath) : assetPath;
}

function isLikelyUrl(text: string): boolean {
  const trimmed = text.trim();
  return /^https?:\/\/\S+$/i.test(trimmed);
}

export function MoodboardPane({
  t,
  locale,
  bilingual,
  boards,
  board,
  onSelectBoard,
  onBackToList,
  onCreateBoard,
  onRenameBoard,
  onDeleteBoard,
  onItemsChanged,
  isActive = true,
}: MoodboardPaneProps) {
  const [items, setItems] = useState<MoodboardItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState<number>(1);
  const [isPanning, setIsPanning] = useState(false);
  const [isInteractingItem, setIsInteractingItem] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [confirmDeleteBoard, setConfirmDeleteBoard] = useState(false);
  const [confirmDeleteListId, setConfirmDeleteListId] = useState<string | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newBoardName, setNewBoardName] = useState("");
  const [renamingListId, setRenamingListId] = useState<string | null>(null);
  const [listRenameDraft, setListRenameDraft] = useState("");
  const [confirmBatchDeleteBoards, setConfirmBatchDeleteBoards] = useState(false);
  const boardSelection = useMultiSelect<string>();

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const panRef = useRef(pan);
  const zoomRef = useRef(zoom);
  const itemsRef = useRef(items);
  const viewportSaveTimer = useRef<number | null>(null);
  const textSaveTimers = useRef<Map<string, number>>(new Map());

  panRef.current = pan;
  zoomRef.current = zoom;
  itemsRef.current = items;

  const subLabel = getSubLabel("moodboardTitle", locale, bilingual);

  // Load items and viewport when active board changes
  useEffect(() => {
    setSelectedId(null);
    setConfirmDeleteBoard(false);
    setEditingTitle(false);

    if (!board) {
      setItems([]);
      setPan({ x: 0, y: 0 });
      setZoom(1);
      return;
    }

    setPan({ x: board.panX || 0, y: board.panY || 0 });
    setZoom(board.zoom || 1);
    setTitleDraft(board.name);

    let cancelled = false;
    async function load() {
      if (!board) return;
      if (!isTauriRuntime()) {
        setItems([]);
        return;
      }
      try {
        const loaded = await listMoodboardItems(board.id);
        if (!cancelled) setItems(loaded);
      } catch (err) {
        console.error("Failed to load moodboard items:", err);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [board?.id]);

  // Persist viewport (debounced)
  const scheduleViewportSave = useCallback(
    (nextPan: { x: number; y: number }, nextZoom: number) => {
      if (!board || !isTauriRuntime()) return;
      if (viewportSaveTimer.current) {
        window.clearTimeout(viewportSaveTimer.current);
      }
      const boardId = board.id;
      viewportSaveTimer.current = window.setTimeout(() => {
        void updateMoodboardViewport(boardId, nextPan.x, nextPan.y, nextZoom).catch(
          console.error
        );
      }, 350);
    },
    [board]
  );

  // Convert client coordinates to canvas world coordinates
  const clientToCanvas = useCallback((clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - panRef.current.x) / zoomRef.current,
      y: (clientY - rect.top - panRef.current.y) / zoomRef.current,
    };
  }, []);

  // Viewport center in canvas world coordinates
  const viewportCenter = useCallback(() => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 120, y: 120 };
    return {
      x: (rect.width / 2 - panRef.current.x) / zoomRef.current,
      y: (rect.height / 2 - panRef.current.y) / zoomRef.current,
    };
  }, []);

  const bringToFront = useCallback((itemId: string) => {
    const maxZ = itemsRef.current.reduce((m, it) => Math.max(m, it.zIndex), 0);
    const target = itemsRef.current.find((it) => it.id === itemId);
    if (!target || target.zIndex === maxZ) return;
    const nextZ = maxZ + 1;
    setItems((prev) =>
      prev.map((it) => (it.id === itemId ? { ...it, zIndex: nextZ } : it))
    );
    void updateMoodboardItem(itemId, { zIndex: nextZ }).catch(console.error);
  }, []);

  const addNoteAt = useCallback(
    async (
      x: number,
      y: number,
      content = "",
      title = "",
      kind: "text" | "link" = "text",
      width?: number,
      height?: number
    ) => {
      if (!board) return;
      if (!isTauriRuntime()) {
        const mockItem: MoodboardItem = {
          id: `MBI-${Date.now()}`,
          boardId: board.id,
          workspaceId: board.workspaceId,
          kind,
          title,
          content,
          assetPath: "",
          ext: kind === "link" ? "URL" : "TXT",
          sizeBytes: content.length,
          sizeLabel: `${content.length} B`,
          x,
          y,
          width: width ?? (kind === "link" ? 300 : 260),
          height: height ?? (kind === "link" ? 112 : 170),
          zIndex: itemsRef.current.reduce((m, i) => Math.max(m, i.zIndex), 0) + 1,
          metaJson: "{}",
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        setItems((prev) => [...prev, mockItem]);
        setSelectedId(mockItem.id);
        return;
      }
      try {
        const created = await addMoodboardTextItem(
          board.id,
          kind,
          title,
          content,
          x,
          y,
          width,
          height
        );
        setItems((prev) => [...prev, created]);
        setSelectedId(created.id);
        onItemsChanged();
      } catch (err) {
        console.error("Failed to add moodboard text item:", err);
      }
    },
    [board, onItemsChanged]
  );

  const addFilePathsAt = useCallback(
    async (paths: string[], baseX: number, baseY: number) => {
      if (!board || paths.length === 0) return;
      const added: MoodboardItem[] = [];
      for (let i = 0; i < paths.length; i++) {
        try {
          const item = await addMoodboardFileItem(
            board.id,
            paths[i],
            baseX + i * 28,
            baseY + i * 28
          );
          added.push(item);
        } catch (err) {
          console.error("Failed to add file to moodboard:", paths[i], err);
        }
      }
      if (added.length > 0) {
        setItems((prev) => [...prev, ...added]);
        setSelectedId(added[added.length - 1].id);
        onItemsChanged();
      }
    },
    [board, onItemsChanged]
  );

  const addBrowserFilesAt = useCallback(
    async (files: File[], baseX: number, baseY: number) => {
      if (!board || files.length === 0) return;
      const added: MoodboardItem[] = [];
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        try {
          if (isTauriRuntime()) {
            const buf = await f.arrayBuffer();
            const item = await addMoodboardBytesItem(
              board.id,
              f.name || `upload-${Date.now()}.bin`,
              new Uint8Array(buf),
              baseX + i * 28,
              baseY + i * 28
            );
            added.push(item);
          } else {
            const url = URL.createObjectURL(f);
            const kind = f.type.startsWith("image/")
              ? "image"
              : f.type.startsWith("video/")
              ? "video"
              : f.type.startsWith("audio/")
              ? "audio"
              : "file";
            added.push({
              id: `MBI-${Date.now()}-${i}`,
              boardId: board.id,
              workspaceId: board.workspaceId,
              kind,
              title: f.name,
              content: "",
              assetPath: url,
              ext: f.name.split(".").pop()?.toUpperCase() || "FILE",
              sizeBytes: f.size,
              sizeLabel: `${Math.round(f.size / 1024)} KB`,
              x: baseX + i * 28,
              y: baseY + i * 28,
              width: kind === "video" ? 380 : kind === "image" ? 320 : 280,
              height: kind === "video" || kind === "image" ? 240 : 120,
              zIndex: itemsRef.current.reduce((m, it) => Math.max(m, it.zIndex), 0) + 1 + i,
              metaJson: "{}",
              createdAt: Date.now(),
              updatedAt: Date.now(),
            });
          }
        } catch (err) {
          console.error("Failed to add uploaded file:", f.name, err);
        }
      }
      if (added.length > 0) {
        setItems((prev) => [...prev, ...added]);
        setSelectedId(added[added.length - 1].id);
        onItemsChanged();
      }
    },
    [board, onItemsChanged]
  );

  const handleUploadClick = useCallback(async () => {
    if (!board) return;
    if (isTauriRuntime()) {
      const paths = await pickMoodboardFilesDialog();
      if (paths.length > 0) {
        const center = viewportCenter();
        await addFilePathsAt(paths, center.x - 140, center.y - 100);
      }
    } else {
      fileInputRef.current?.click();
    }
  }, [board, viewportCenter, addFilePathsAt]);

  const handleFlickItem = useCallback(
    async (itemId: string) => {
      setItems((prev) => prev.filter((it) => it.id !== itemId));
      if (selectedId === itemId) setSelectedId(null);
      if (isTauriRuntime()) {
        try {
          await flickMoodboardItemToAshtray(itemId);
          onItemsChanged();
        } catch (err) {
          console.error("Failed to flick moodboard item to ashtray:", err);
        }
      }
    },
    [selectedId, onItemsChanged]
  );

  // Tauri native OS drag-and-drop onto the moodboard canvas
  useEffect(() => {
    if (!board || !isTauriRuntime()) return;
    let unlisten: (() => void) | null = null;
    let mounted = true;

    void getCurrentWebview()
      .onDragDropEvent((event) => {
        if (!mounted) return;
        const payload = event.payload;
        if (payload.type === "enter" || payload.type === "over") {
          setIsDragOver(true);
        } else if (payload.type === "leave") {
          setIsDragOver(false);
        } else if (payload.type === "drop") {
          setIsDragOver(false);
          const pos = payload.position;
          const dpr = window.devicePixelRatio || 1;
          const logicalX = pos.x / dpr;
          const logicalY = pos.y / dpr;
          const world = clientToCanvas(logicalX, logicalY);
          void addFilePathsAt(payload.paths, world.x - 120, world.y - 80);
        }
      })
      .then((fn) => {
        if (mounted) unlisten = fn;
        else fn();
      })
      .catch(console.error);

    return () => {
      mounted = false;
      if (unlisten) unlisten();
    };
  }, [board, clientToCanvas, addFilePathsAt]);

  // Clipboard paste (Ctrl+V) directly onto moodboard
  useEffect(() => {
    if (!board || !isActive) return;
    const onPaste = (e: ClipboardEvent) => {
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || targetEl?.isContentEditable) {
        return;
      }

      const dataItems = Array.from(e.clipboardData?.items ?? []);
      const fileItems = dataItems
        .filter((it) => it.kind === "file")
        .map((it) => it.getAsFile())
        .filter((f): f is File => Boolean(f));

      const center = viewportCenter();
      if (fileItems.length > 0) {
        e.preventDefault();
        void addBrowserFilesAt(fileItems, center.x - 150, center.y - 110);
        return;
      }

      const text = e.clipboardData?.getData("text/plain") ?? "";
      if (text.trim().length > 0) {
        e.preventDefault();
        const trimmed = text.trim();
        const ytId = extractYoutubeVideoId(trimmed);
        if (ytId) {
          void addNoteAt(
            center.x - 200,
            center.y - 112,
            trimmed,
            `YouTube (${ytId})`,
            "link",
            400,
            225
          );
        } else if (isLikelyUrl(trimmed)) {
          void addNoteAt(center.x - 150, center.y - 56, trimmed, "", "link");
        } else {
          void addNoteAt(center.x - 130, center.y - 85, text, "", "text");
        }
      }
    };

    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [board, isActive, viewportCenter, addBrowserFilesAt, addNoteAt]);

  // Delete key flicks selected moodboard item to Ashtray
  useEffect(() => {
    if (!board || !isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || targetEl?.isContentEditable) {
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && selectedId) {
        e.preventDefault();
        void handleFlickItem(selectedId);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [board, isActive, selectedId, handleFlickItem]);

  // Canvas panning (left-drag on empty canvas or middle-drag anywhere)
  const handleCanvasPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const isMiddle = e.button === 1;
    const isEmptyLeft =
      e.button === 0 && (e.target === canvasRef.current || (e.target as HTMLElement).dataset.canvasBg === "true");

    if (!isMiddle && !isEmptyLeft) return;
    if (isEmptyLeft) setSelectedId(null);

    e.preventDefault();
    setIsPanning(true);
    const startX = e.clientX;
    const startY = e.clientY;
    const origPan = { ...panRef.current };

    const onMove = (ev: PointerEvent) => {
      const next = {
        x: origPan.x + (ev.clientX - startX),
        y: origPan.y + (ev.clientY - startY),
      };
      setPan(next);
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setIsPanning(false);
      const finalPan = {
        x: origPan.x + (ev.clientX - startX),
        y: origPan.y + (ev.clientY - startY),
      };
      scheduleViewportSave(finalPan, zoomRef.current);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Smooth cursor-anchored zoom on wheel
  const handleWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.tagName === "TEXTAREA" && !e.ctrlKey) {
      return;
    }
    e.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;

    const factor = e.deltaY < 0 ? 1.09 : 1 / 1.09;
    const curZoom = zoomRef.current;
    const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, curZoom * factor));
    if (nextZoom === curZoom) return;

    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const curPan = panRef.current;
    const ratio = nextZoom / curZoom;
    const nextPan = {
      x: mx - (mx - curPan.x) * ratio,
      y: my - (my - curPan.y) * ratio,
    };
    setZoom(nextZoom);
    setPan(nextPan);
    scheduleViewportSave(nextPan, nextZoom);
  };

  const adjustZoom = (nextZoomRaw: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextZoomRaw));
    if (!rect) {
      setZoom(nextZoom);
      return;
    }
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const ratio = nextZoom / zoomRef.current;
    const nextPan = {
      x: cx - (cx - panRef.current.x) * ratio,
      y: cy - (cy - panRef.current.y) * ratio,
    };
    setZoom(nextZoom);
    setPan(nextPan);
    scheduleViewportSave(nextPan, nextZoom);
  };

  const resetView = () => {
    if (items.length === 0) {
      setPan({ x: 0, y: 0 });
      setZoom(1);
      scheduleViewportSave({ x: 0, y: 0 }, 1);
      return;
    }
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const it of items) {
      minX = Math.min(minX, it.x);
      minY = Math.min(minY, it.y);
      maxX = Math.max(maxX, it.x + it.width);
      maxY = Math.max(maxY, it.y + it.height);
    }
    const pad = 64;
    const bw = Math.max(1, maxX - minX + pad * 2);
    const bh = Math.max(1, maxY - minY + pad * 2);
    const nextZoom = Math.min(1, Math.max(MIN_ZOOM, Math.min(rect.width / bw, rect.height / bh)));
    const nextPan = {
      x: (rect.width - (maxX - minX) * nextZoom) / 2 - minX * nextZoom,
      y: (rect.height - (maxY - minY) * nextZoom) / 2 - minY * nextZoom,
    };
    setZoom(nextZoom);
    setPan(nextPan);
    scheduleViewportSave(nextPan, nextZoom);
  };

  // Start dragging a card
  const startItemDrag = (item: MoodboardItem, e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    setSelectedId(item.id);
    bringToFront(item.id);
    setIsInteractingItem(true);

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = item.x;
    const origY = item.y;
    let finalX = origX;
    let finalY = origY;

    const onMove = (ev: PointerEvent) => {
      const z = zoomRef.current;
      finalX = origX + (ev.clientX - startX) / z;
      finalY = origY + (ev.clientY - startY) / z;
      setItems((prev) =>
        prev.map((it) => (it.id === item.id ? { ...it, x: finalX, y: finalY } : it))
      );
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setIsInteractingItem(false);
      if (finalX !== origX || finalY !== origY) {
        void updateMoodboardItem(item.id, { x: finalX, y: finalY }).catch(console.error);
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Start resizing a card from bottom-right corner
  const startItemResize = (item: MoodboardItem, e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    setSelectedId(item.id);
    bringToFront(item.id);
    setIsInteractingItem(true);

    const startX = e.clientX;
    const startY = e.clientY;
    const origW = item.width;
    const origH = item.height;
    const lockAspect = item.kind === "image" && origH > 0 ? origW / origH : null;
    let finalW = origW;
    let finalH = origH;

    const onMove = (ev: PointerEvent) => {
      const z = zoomRef.current;
      finalW = Math.max(80, origW + (ev.clientX - startX) / z);
      finalH = lockAspect
        ? Math.max(60, Math.round(finalW / lockAspect))
        : Math.max(60, origH + (ev.clientY - startY) / z);
      setItems((prev) =>
        prev.map((it) =>
          it.id === item.id ? { ...it, width: finalW, height: finalH } : it
        )
      );
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setIsInteractingItem(false);
      if (finalW !== origW || finalH !== origH) {
        void updateMoodboardItem(item.id, { width: finalW, height: finalH }).catch(
          console.error
        );
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handleItemTextChange = (itemId: string, patch: { title?: string; content?: string }) => {
    setItems((prev) =>
      prev.map((it) => (it.id === itemId ? { ...it, ...patch } : it))
    );
    const prevTimer = textSaveTimers.current.get(itemId);
    if (prevTimer) window.clearTimeout(prevTimer);
    const timer = window.setTimeout(() => {
      void updateMoodboardItem(itemId, patch).catch(console.error);
      textSaveTimers.current.delete(itemId);
    }, 350);
    textSaveTimers.current.set(itemId, timer);
  };

  // HTML5 drag & drop (browser fallback or dragging text/URLs from another app)
  const handleHtmlDragOver = (e: ReactDragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isDragOver) setIsDragOver(true);
  };
  const handleHtmlDragLeave = (e: ReactDragEvent<HTMLDivElement>) => {
    if (e.currentTarget === e.target) setIsDragOver(false);
  };
  const handleHtmlDrop = (e: ReactDragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const world = clientToCanvas(e.clientX, e.clientY);
    const droppedFiles = Array.from(e.dataTransfer.files ?? []);
    if (droppedFiles.length > 0 && !isTauriRuntime()) {
      void addBrowserFilesAt(droppedFiles, world.x - 140, world.y - 100);
      return;
    }
    const text = e.dataTransfer.getData("text/plain");
    if (text && text.trim()) {
      const trimmed = text.trim();
      const ytId = extractYoutubeVideoId(trimmed);
      if (ytId) {
        void addNoteAt(
          world.x - 200,
          world.y - 112,
          trimmed,
          `YouTube (${ytId})`,
          "link",
          400,
          225
        );
      } else if (isLikelyUrl(trimmed)) {
        void addNoteAt(world.x - 150, world.y - 56, trimmed, "", "link");
      } else {
        void addNoteAt(world.x - 130, world.y - 85, text, "", "text");
      }
    }
  };

  const commitTitleRename = () => {
    setEditingTitle(false);
    if (!board) return;
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== board.name) {
      void onRenameBoard(board.id, trimmed);
    } else {
      setTitleDraft(board.name);
    }
  };

  const openCreateModal = () => {
    setNewBoardName("");
    setCreateModalOpen(true);
  };

  const submitCreateBoard = async () => {
    const trimmed = newBoardName.trim();
    if (!trimmed) return;
    setCreateModalOpen(false);
    setNewBoardName("");
    await onCreateBoard(trimmed);
  };

  const commitListRename = (boardId: string, originalName: string) => {
    const trimmed = listRenameDraft.trim();
    setRenamingListId(null);
    if (trimmed && trimmed !== originalName) {
      void onRenameBoard(boardId, trimmed);
    }
  };

  if (!board) {
    return (
      <section
        className="flex-1 flex flex-col min-w-0 select-none"
        style={{ backgroundColor: "var(--bg-canvas)" }}
      >
        {/* Top Bar */}
        <div
          className="h-[46px] shrink-0 border-b px-5 flex items-center justify-between gap-4"
          style={{ borderColor: "var(--rule)" }}
        >
          <div className="flex items-center gap-2.5">
            <span
              className="atelier-title text-[12px]"
              style={{ color: "var(--ink-primary)" }}
            >
              {t.moodboardTitle}
            </span>
            {bilingual && <ZineKanjiStamp kanji="画" label={subLabel} />}
            {boards.length > 0 && (
              <span
                className="font-mono-tech text-[10px]"
                style={{ color: "var(--ink-muted)" }}
              >
                · {String(boards.length).padStart(2, "0")}
              </span>
            )}
          </div>

          <button
            onClick={openCreateModal}
            className="atelier-btn atelier-btn-accent h-7 px-3 flex items-center gap-1.5 text-[11px] font-normal cursor-pointer"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-ink)",
            }}
          >
            <Plus className="w-3 h-3 stroke-[1.5]" />
            <span>{t.moodboardNew}</span>
          </button>
        </div>

        {/* Boards List / Grid */}
        {boards.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-10 gap-5">
            <ZineEmptyArt
              variant="moodboard"
              title={t.moodboardEmptyBoards}
              bilingual={bilingual}
            />
            <button
              onClick={openCreateModal}
              className="atelier-btn atelier-btn-accent h-8 px-4 flex items-center gap-2 text-[11.5px] font-normal cursor-pointer"
              style={{
                backgroundColor: "var(--accent)",
                color: "var(--accent-ink)",
              }}
            >
              <Plus className="w-3.5 h-3.5 stroke-[1.5]" />
              <span>{t.moodboardNew}</span>
            </button>
          </div>
        ) : (
          <div className="flex-1 flex flex-col overflow-hidden">
            {boardSelection.count > 0 && (
              <div
                className="px-5 py-2 border-b flex items-center justify-between gap-3 shrink-0"
                style={{
                  borderColor: "var(--rule)",
                  backgroundColor: "var(--accent-soft)",
                }}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="font-mono-tech text-[10.5px] font-medium"
                    style={{ color: "var(--accent)" }}
                  >
                    {boardSelection.count} SELECTED
                  </span>
                  {boardSelection.count < boards.length && (
                    <button
                      type="button"
                      onClick={() => boardSelection.selectAll(boards.map((b) => b.id))}
                      className="font-mono-tech text-[10px] underline cursor-pointer"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      Select all ({boards.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      boardSelection.clearSelection();
                      setConfirmBatchDeleteBoards(false);
                    }}
                    className="font-mono-tech text-[10px] cursor-pointer"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    Clear
                  </button>
                </div>

                {confirmBatchDeleteBoards ? (
                  <button
                    type="button"
                    onClick={async () => {
                      for (const id of boardSelection.selectedKeys) {
                        await onDeleteBoard(id);
                      }
                      boardSelection.clearSelection();
                      setConfirmBatchDeleteBoards(false);
                    }}
                    onBlur={() => setConfirmBatchDeleteBoards(false)}
                    className="h-7 px-2.5 rounded-[2px] flex items-center gap-1.5 text-[11px] font-normal cursor-pointer"
                    style={{
                      backgroundColor: "var(--accent)",
                      color: "var(--accent-ink)",
                    }}
                  >
                    <Trash2 className="w-3 h-3 stroke-[1.4]" />
                    <span>Confirm Delete ({boardSelection.count})</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmBatchDeleteBoards(true)}
                    className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{
                      borderColor: "var(--rule-strong)",
                      backgroundColor: "var(--bg-surface)",
                      color: "var(--ink-primary)",
                    }}
                  >
                    <Trash2 className="w-3 h-3 stroke-[1.35]" />
                    <span>Delete ({boardSelection.count})</span>
                  </button>
                )}
              </div>
            )}

            <div
              className="flex-1 overflow-y-auto p-5"
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  boardSelection.clearSelection();
                  setConfirmBatchDeleteBoards(false);
                }
              }}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {boards.map((b) => {
                  const confirming = confirmDeleteListId === b.id;
                  const isRenaming = renamingListId === b.id;
                  const isBoardSelected = boardSelection.isSelected(b.id);
                  const orderedBoardIds = boards.map((x) => x.id);
                  return (
                    <div
                      key={b.id}
                      onClick={(e) => {
                        if (isRenaming) return;
                        if (e.ctrlKey || e.metaKey || e.shiftKey) {
                          boardSelection.handleItemClick(b.id, orderedBoardIds, e);
                          return;
                        }
                        if (boardSelection.count > 0) {
                          boardSelection.clearSelection();
                          setConfirmBatchDeleteBoards(false);
                        }
                        onSelectBoard(b.id);
                      }}
                      className="group relative rounded-[3px] border p-4 flex flex-col justify-between min-h-[118px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                      style={{
                        backgroundColor: isBoardSelected
                          ? "var(--bg-active)"
                          : "var(--bg-elevated)",
                        borderColor:
                          isRenaming || isBoardSelected
                            ? "var(--accent)"
                            : "var(--rule-strong)",
                      }}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          boardSelection.toggleKey(b.id);
                        }}
                        className={`absolute top-2.5 left-2.5 w-4 h-4 rounded-[2px] border flex items-center justify-center transition-opacity cursor-pointer ${
                          isBoardSelected
                            ? "opacity-100"
                            : "opacity-0 group-hover:opacity-85"
                        }`}
                        style={{
                          borderColor: isBoardSelected
                            ? "var(--accent)"
                            : "var(--rule-strong)",
                          backgroundColor: isBoardSelected
                            ? "var(--accent)"
                            : "var(--bg-surface)",
                          color: "var(--accent-ink)",
                        }}
                        aria-label={`Select ${b.name}`}
                      >
                        {isBoardSelected && <Check className="w-2.5 h-2.5 stroke-[2]" />}
                      </button>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        {isRenaming ? (
                          <input
                            autoFocus
                            value={listRenameDraft}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setListRenameDraft(e.target.value)}
                            onBlur={() => commitListRename(b.id, b.name)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.stopPropagation();
                                commitListRename(b.id, b.name);
                              }
                              if (e.key === "Escape") {
                                e.stopPropagation();
                                setRenamingListId(null);
                              }
                            }}
                            className="w-full h-7 px-2 text-[13px] rounded-[2px] border outline-none select-text"
                            style={{
                              backgroundColor: "var(--bg-canvas)",
                              borderColor: "var(--accent)",
                              color: "var(--ink-primary)",
                            }}
                          />
                        ) : (
                          <div
                            className="text-[13.5px] font-normal truncate"
                            style={{ color: "var(--ink-primary)" }}
                          >
                            {b.name}
                          </div>
                        )}
                        <div
                          className="font-mono-tech text-[10px] mt-1"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {b.id}
                        </div>
                      </div>

                      {!isRenaming && (
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteListId(null);
                              setListRenameDraft(b.name);
                              setRenamingListId(b.id);
                            }}
                            className="w-6 h-6 rounded-[2px] flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-[var(--bg-active)] transition-opacity cursor-pointer"
                            style={{ color: "var(--ink-muted)" }}
                            title={t.moodboardRename}
                          >
                            <Pencil className="w-3 h-3 stroke-[1.35]" />
                          </button>

                          {confirming ? (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteListId(null);
                                void onDeleteBoard(b.id);
                              }}
                              onBlur={() => setConfirmDeleteListId(null)}
                              className="h-6 px-2 rounded-[2px] flex items-center gap-1 text-[10px] font-normal cursor-pointer shrink-0"
                              style={{
                                backgroundColor: "var(--accent)",
                                color: "var(--accent-ink)",
                              }}
                            >
                              <Flame className="w-2.5 h-2.5 stroke-[1.5]" />
                              <span>{t.moodboardDeleteBoard}?</span>
                            </button>
                          ) : (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteListId(b.id);
                              }}
                              className="w-6 h-6 rounded-[2px] flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-[var(--accent-soft)] transition-opacity cursor-pointer"
                              style={{ color: "var(--ink-faint)" }}
                              title={t.moodboardDeleteBoard}
                            >
                              <Trash2 className="w-3 h-3 stroke-[1.35]" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div
                      className="pt-3 mt-3 border-t flex items-center justify-between font-mono-tech text-[10px]"
                      style={{
                        borderColor: "var(--rule)",
                        color: "var(--ink-muted)",
                      }}
                    >
                      <span>
                        {String(b.itemCount).padStart(2, "0")} {t.itemsCount}
                      </span>
                      <span style={{ color: "var(--accent)" }}>OPEN →</span>
                    </div>
                  </div>
                );
              })}

              {/* Quick Create Card */}
              <button
                onClick={openCreateModal}
                className="rounded-[3px] border border-dashed p-4 flex flex-col items-center justify-center gap-2 min-h-[118px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-muted)",
                }}
              >
                <Plus className="w-4 h-4 stroke-[1.35]" />
                <span className="text-[11.5px] font-light">{t.moodboardNew}</span>
              </button>
            </div>
          </div>
          </div>
        )}

        {/* New Moodboard Name Modal */}
        {createModalOpen && (
          <Modal
            title={t.moodboardNew}
            size="sm"
            onClose={() => setCreateModalOpen(false)}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitCreateBoard();
              }}
              className="p-5 space-y-4"
            >
              <input
                autoFocus
                type="text"
                value={newBoardName}
                onChange={(e) => setNewBoardName(e.target.value)}
                placeholder="e.g. Color References, UI Ideas..."
                className="w-full h-9 px-3 rounded-[2px] border text-[13px] font-light outline-none select-text"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-primary)",
                }}
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="h-8 px-3 rounded-[2px] text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {t.newFileCancel}
                </button>
                <button
                  type="submit"
                  disabled={!newBoardName.trim()}
                  className="h-8 px-4 rounded-[2px] text-[11.5px] font-normal transition-opacity cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  style={{
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-ink)",
                  }}
                >
                  {t.newFileCreate}
                </button>
              </div>
            </form>
          </Modal>
        )}
      </section>
    );
  }

  const gridSize = 24 * zoom;

  return (
    <section
      className="flex-1 flex flex-col min-w-0 relative select-none"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Hidden browser file input fallback */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length > 0) {
            const center = viewportCenter();
            void addBrowserFilesAt(files, center.x - 140, center.y - 100);
          }
          e.target.value = "";
        }}
      />

      {/* Top Bar (46px matching ExplorerPane) */}
      <div
        className="h-[46px] shrink-0 border-b px-4 flex items-center justify-between gap-3 z-20"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-canvas)",
        }}
      >
        {/* Left: Back to list + Board Title (inline rename) */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            onClick={onBackToList}
            className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
            style={{ color: "var(--ink-muted)" }}
            title={t.moodboardTitle}
          >
            <ArrowLeft className="w-3.5 h-3.5 stroke-[1.4]" />
          </button>
          {editingTitle ? (
            <input
              autoFocus
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={commitTitleRename}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitTitleRename();
                if (e.key === "Escape") {
                  setTitleDraft(board.name);
                  setEditingTitle(false);
                }
              }}
              className="h-7 px-2 text-[12px] rounded-[2px] border outline-none min-w-[160px]"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--accent)",
                color: "var(--ink-primary)",
              }}
            />
          ) : (
            <button
              onClick={() => {
                setTitleDraft(board.name);
                setEditingTitle(true);
              }}
              title={t.moodboardRename}
              className="group/title flex items-center gap-1.5 text-[12px] tracking-[0.06em] font-normal truncate px-1.5 py-0.5 rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-primary)" }}
            >
              <span className="truncate">{board.name}</span>
              <Pencil
                className="w-3 h-3 stroke-[1.35] opacity-40 group-hover/title:opacity-100 shrink-0 transition-opacity"
                style={{ color: "var(--ink-muted)" }}
              />
            </button>
          )}
          {subLabel && (
            <span
              className="text-[10px] font-extralight hidden md:inline"
              style={{ color: "var(--ink-faint)" }}
            >
              {subLabel}
            </span>
          )}
          <span
            className="font-mono-tech text-[10px] shrink-0"
            style={{ color: "var(--ink-faint)" }}
          >
            · {String(items.length).padStart(2, "0")}
          </span>
        </div>

        {/* Right: Actions + Zoom + Delete */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => {
              const c = viewportCenter();
              void addNoteAt(c.x - 130, c.y - 85);
            }}
            className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink-secondary)",
            }}
          >
            <StickyNote className="w-3 h-3 stroke-[1.35]" />
            <span>{t.moodboardAddNote}</span>
          </button>

          <button
            onClick={() => void handleUploadClick()}
            className="h-7 px-2.5 rounded-[2px] flex items-center gap-1.5 text-[11px] font-normal hover:opacity-90 transition-opacity cursor-pointer"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-ink)",
            }}
          >
            <Upload className="w-3 h-3 stroke-[1.5]" />
            <span>{t.moodboardUpload}</span>
          </button>

          <div
            className="h-4 w-[1px] mx-1"
            style={{ backgroundColor: "var(--rule)" }}
          />

          {/* Zoom Controls */}
          <div className="flex items-center gap-0.5">
            <button
              onClick={() => adjustZoom(zoomRef.current / 1.2)}
              className="w-6 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
              title="Zoom out"
            >
              <Minus className="w-3 h-3 stroke-[1.35]" />
            </button>
            <button
              onClick={() => adjustZoom(1)}
              className="h-7 px-1.5 rounded-[2px] font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer min-w-[42px] text-center"
              style={{ color: "var(--ink-secondary)" }}
              title="100%"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              onClick={() => adjustZoom(zoomRef.current * 1.2)}
              className="w-6 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
              title="Zoom in"
            >
              <Plus className="w-3 h-3 stroke-[1.35]" />
            </button>
            <button
              onClick={resetView}
              className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
              title={t.moodboardResetView}
            >
              <Maximize2 className="w-3 h-3 stroke-[1.35]" />
            </button>
          </div>

          <div
            className="h-4 w-[1px] mx-1"
            style={{ backgroundColor: "var(--rule)" }}
          />

          {/* Delete Board */}
          {confirmDeleteBoard ? (
            <button
              onClick={() => {
                setConfirmDeleteBoard(false);
                void onDeleteBoard(board.id);
              }}
              onBlur={() => setConfirmDeleteBoard(false)}
              className="h-7 px-2.5 rounded-[2px] flex items-center gap-1.5 text-[11px] font-normal cursor-pointer"
              style={{
                backgroundColor: "var(--accent)",
                color: "var(--accent-ink)",
              }}
            >
              <Flame className="w-3 h-3 stroke-[1.5]" />
              <span>{t.moodboardDeleteConfirm}</span>
            </button>
          ) : (
            <button
              onClick={() => setConfirmDeleteBoard(true)}
              className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--accent-soft)] cursor-pointer"
              style={{ color: "var(--ink-faint)" }}
              title={t.moodboardDeleteBoard}
            >
              <Trash2 className="w-3.5 h-3.5 stroke-[1.3]" />
            </button>
          )}
        </div>
      </div>

      {/* Infinite Canvas Area */}
      <div
        ref={canvasRef}
        data-canvas-bg="true"
        onPointerDown={handleCanvasPointerDown}
        onWheel={handleWheel}
        onDoubleClick={(e) => {
          if (e.target !== canvasRef.current && (e.target as HTMLElement).dataset.canvasBg !== "true") {
            return;
          }
          const world = clientToCanvas(e.clientX, e.clientY);
          void addNoteAt(world.x - 130, world.y - 85);
        }}
        onDragOver={handleHtmlDragOver}
        onDragLeave={handleHtmlDragLeave}
        onDrop={handleHtmlDrop}
        className="flex-1 relative overflow-hidden"
        style={{
          cursor: isPanning ? "grabbing" : "grab",
          backgroundImage:
            "radial-gradient(circle, var(--rule-strong) 1px, transparent 1px)",
          backgroundSize: `${gridSize}px ${gridSize}px`,
          backgroundPosition: `${pan.x}px ${pan.y}px`,
        }}
      >
        {/* Empty canvas hint */}
        {items.length === 0 && (
          <div
            data-canvas-bg="true"
            className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-8 text-center"
          >
            <ZineEmptyArt
              variant="moodboard"
              title={t.moodboardEmptyCanvas}
              bilingual={bilingual}
              compact
            />
          </div>
        )}

        {/* World Transform Layer */}
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: "0 0",
            position: "absolute",
            top: 0,
            left: 0,
          }}
        >
          {items.map((item) => {
            const isSelected = selectedId === item.id;
            const assetUrl = toAssetUrl(item.assetPath);
            const ytVideoId =
              item.kind === "link" ? extractYoutubeVideoId(item.content) : null;
            const needsHoverDragHandle =
              item.kind === "video" || item.kind === "text" || Boolean(ytVideoId);
            const isTransparentBg =
              item.kind === "image" ||
              item.kind === "video" ||
              item.kind === "text" ||
              Boolean(ytVideoId);

            return (
              <div
                key={item.id}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setSelectedId(item.id);
                  bringToFront(item.id);
                }}
                style={{
                  position: "absolute",
                  left: item.x,
                  top: item.y,
                  width: item.width,
                  height: item.height,
                  zIndex: item.zIndex,
                  backgroundColor: isTransparentBg ? "transparent" : "var(--bg-elevated)",
                  outline: isSelected ? "1.5px solid var(--accent)" : "none",
                }}
                className="group rounded-[2px] flex flex-col overflow-hidden"
              >
                {/* Minimal hover drag handle only for interactive items (video/youtube/text) */}
                {needsHoverDragHandle && (
                  <div
                    onPointerDown={(e) => startItemDrag(item, e)}
                    className="absolute top-1.5 left-1.5 h-5 px-1.5 rounded-[2px] flex items-center cursor-grab active:cursor-grabbing opacity-0 group-hover:opacity-100 transition-opacity z-20 backdrop-blur-sm"
                    style={{
                      backgroundColor: "color-mix(in srgb, var(--bg-canvas) 82%, transparent)",
                      color: "var(--ink-secondary)",
                    }}
                    title="Drag"
                  >
                    <GripHorizontal className="w-3 h-3 stroke-[1.5]" />
                  </div>
                )}

                {/* Frameless Body */}
                <div className="flex-1 min-h-0 flex flex-col relative overflow-hidden">
                  {item.kind === "text" && (
                    <textarea
                      value={item.content}
                      placeholder={t.moodboardNotePlaceholder}
                      onPointerDown={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        handleItemTextChange(item.id, { content: e.target.value })
                      }
                      className="flex-1 w-full h-full p-2 text-[13px] leading-relaxed font-light bg-transparent resize-none outline-none select-text"
                      style={{ color: "var(--ink-primary)" }}
                    />
                  )}

                  {item.kind === "image" && (
                    <div
                      onPointerDown={(e) => startItemDrag(item, e)}
                      className="flex-1 w-full h-full overflow-hidden cursor-grab active:cursor-grabbing"
                    >
                      <img
                        src={assetUrl}
                        alt={item.title}
                        draggable={false}
                        onLoad={(e) => {
                          const img = e.currentTarget;
                          if (!img.naturalWidth || !img.naturalHeight) return;
                          const naturalRatio = img.naturalWidth / img.naturalHeight;
                          const currentRatio = item.width / Math.max(1, item.height);
                          if (Math.abs(naturalRatio - currentRatio) > 0.03) {
                            const fittedH = Math.max(60, Math.round(item.width / naturalRatio));
                            setItems((prev) =>
                              prev.map((it) =>
                                it.id === item.id ? { ...it, height: fittedH } : it
                              )
                            );
                            void updateMoodboardItem(item.id, { height: fittedH }).catch(
                              console.error
                            );
                          }
                        }}
                        className="w-full h-full object-cover pointer-events-none block"
                      />
                    </div>
                  )}

                  {item.kind === "video" && (
                    <div className="flex-1 w-full h-full flex items-center justify-center overflow-hidden">
                      <video
                        src={assetUrl}
                        controls
                        preload="metadata"
                        onPointerDown={(e) => e.stopPropagation()}
                        onLoadedMetadata={(e) => {
                          const vid = e.currentTarget;
                          if (!vid.videoWidth || !vid.videoHeight) return;
                          const naturalRatio = vid.videoWidth / vid.videoHeight;
                          const currentRatio = item.width / Math.max(1, item.height);
                          if (Math.abs(naturalRatio - currentRatio) > 0.03) {
                            const fittedH = Math.max(80, Math.round(item.width / naturalRatio));
                            setItems((prev) =>
                              prev.map((it) =>
                                it.id === item.id ? { ...it, height: fittedH } : it
                              )
                            );
                            void updateMoodboardItem(item.id, { height: fittedH }).catch(
                              console.error
                            );
                          }
                        }}
                        className="w-full h-full object-contain"
                      />
                    </div>
                  )}

                  {item.kind === "audio" && (
                    <div
                      onPointerDown={(e) => startItemDrag(item, e)}
                      className="flex-1 p-3 flex flex-col justify-center gap-2 cursor-grab active:cursor-grabbing"
                    >
                      <div
                        className="text-[11.5px] font-light truncate"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {item.title}
                      </div>
                      <audio
                        src={assetUrl}
                        controls
                        preload="metadata"
                        onPointerDown={(e) => e.stopPropagation()}
                        className="w-full h-8"
                      />
                    </div>
                  )}

                  {item.kind === "link" && ytVideoId && (
                    <div className="flex-1 w-full h-full relative overflow-hidden">
                      <iframe
                        src={getYoutubeEmbedUrl(ytVideoId)}
                        title={item.title || `YouTube (${ytVideoId})`}
                        className="w-full h-full border-0"
                        style={{
                          pointerEvents: isPanning || isInteractingItem ? "none" : "auto",
                        }}
                        loading="lazy"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        allowFullScreen
                      />
                    </div>
                  )}

                  {item.kind === "link" && !ytVideoId && (
                    <div
                      onPointerDown={(e) => startItemDrag(item, e)}
                      className="flex-1 p-2.5 flex flex-col justify-between gap-1.5 overflow-hidden cursor-grab active:cursor-grabbing"
                    >
                      <input
                        value={item.title}
                        placeholder="Label..."
                        onPointerDown={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          handleItemTextChange(item.id, { title: e.target.value })
                        }
                        className="text-[12px] font-normal bg-transparent outline-none truncate select-text"
                        style={{ color: "var(--ink-primary)" }}
                      />
                      <button
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => void openInBrowser(item.content).catch(console.error)}
                        className="text-left font-mono-tech text-[10.5px] truncate hover:underline cursor-pointer"
                        style={{ color: "var(--accent)" }}
                        title={item.content}
                      >
                        {item.content}
                      </button>
                    </div>
                  )}

                  {item.kind === "file" && (
                    <div
                      onPointerDown={(e) => startItemDrag(item, e)}
                      onDoubleClick={() => {
                        if (item.assetPath) {
                          void openWithDefault(item.assetPath).catch(console.error);
                        }
                      }}
                      className="flex-1 p-3 flex items-center gap-3 cursor-grab active:cursor-grabbing"
                    >
                      <div
                        className="w-9 h-9 rounded-[2px] border flex items-center justify-center font-mono-tech text-[9.5px] shrink-0"
                        style={{
                          borderColor: "var(--rule-strong)",
                          color: "var(--accent)",
                          backgroundColor: "var(--bg-canvas)",
                        }}
                      >
                        {item.ext.slice(0, 4)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div
                          className="text-[12px] font-light truncate"
                          style={{ color: "var(--ink-primary)" }}
                        >
                          {item.title}
                        </div>
                        <div
                          className="font-mono-tech text-[10px]"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {item.sizeLabel}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Bottom-Right Resize Handle */}
                <div
                  onPointerDown={(e) => startItemResize(item, e)}
                  className="absolute bottom-0 right-0 w-3.5 h-3.5 cursor-nwse-resize opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-end p-[2px] z-20"
                  title="Resize"
                >
                  <span
                    className="w-2 h-2 border-r-[1.5px] border-b-[1.5px]"
                    style={{ borderColor: isSelected ? "var(--accent)" : "var(--ink-faint)" }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Drag-Over Overlay */}
        {isDragOver && (
          <div
            className="absolute inset-3 rounded-[3px] border-2 border-dashed flex items-center justify-center pointer-events-none z-30"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "var(--accent-soft)",
            }}
          >
            <span
              className="font-mono-tech text-[11px] tracking-[0.2em] uppercase px-3 py-1.5 rounded-[2px]"
              style={{
                backgroundColor: "var(--bg-elevated)",
                color: "var(--accent)",
              }}
            >
              {t.moodboardDropHint}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
