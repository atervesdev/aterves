import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
  ArrowLeft,
  Check,
  Flame,
  Maximize2,
  Minus,
  Pencil,
  Plus,
  RotateCw,
  Trash2,
} from "lucide-react";
import type { Dictionary, Locale } from "../../core/i18n";
import { getSubLabel } from "../../core/i18n";
import { isTauriRuntime } from "../../core/ipc";
import type { MoodboardEntry, MoodboardItem } from "../../core/types";
import { Modal } from "../../core/ui";
import { useMultiSelect } from "../../core/hooks/useMultiSelect";
import { ZineEmptyArt, ZineKanjiStamp } from "../../core/components/ZineArt";
import { retrieveAshtrayToMoodboard } from "../ashtray/api";
import { getLastNoteColor, setLastNoteColor } from "../notes/colors";
import { extractYoutubeVideoId } from "../youtube/api";
import {
  addMoodboardBytesItem,
  addMoodboardFileItem,
  addMoodboardTextItem,
  deleteMoodboardItemPermanent,
  duplicateMoodboardItem,
  flickMoodboardItemToAshtray,
  listMoodboardItems,
  pickMoodboardFilesDialog,
  updateMoodboardItem,
  updateMoodboardViewport,
} from "./api";
import {
  buildSmoothSvgPath,
  computeStrokeGeometry,
  pointHitsDrawItem,
  type WorldPoint,
} from "./drawing";
import { FloatingToolbar, type AlignMode } from "./FloatingToolbar";
import { MoodboardCanvasItem, type ResizeCorner } from "./MoodboardCanvasItem";
import {
  GRID_SNAP_STEP,
  getRotatedItemBounds,
  normalizeDegrees,
  parseItemMeta,
  patchItemMeta,
  resolveStrokeColor,
  serializeItemMeta,
  type MoodboardItemMeta,
  type MoodboardTool,
  type ShapeKind,
} from "./types";
import { useMoodboardHistory } from "./useMoodboardHistory";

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

interface MarqueeBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ActiveStrokePreview {
  points: WorldPoint[];
  color: string;
  width: number;
  opacity: number;
}

interface ActiveShapePreview {
  startX: number;
  startY: number;
  curX: number;
  curY: number;
  kind: ShapeKind;
  color: string;
  strokeWidth: number;
  filled: boolean;
}

interface CanvasContextMenuState {
  x: number;
  y: number;
  worldX: number;
  worldY: number;
  itemId: string | null;
}

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 2.5;
const INTERNAL_CLIPBOARD_MARKER = "__atelier_moodboard_copy__";

function isLikelyUrl(text: string): boolean {
  const trimmed = text.trim();
  return /^https?:\/\/\S+$/i.test(trimmed);
}

function isVectorOrTextKind(kind: MoodboardItem["kind"]): boolean {
  return (
    kind === "text" ||
    kind === "note" ||
    kind === "link" ||
    kind === "draw" ||
    kind === "shape"
  );
}

function snapValue(v: number, enabled: boolean): number {
  if (!enabled) return v;
  return Math.round(v / GRID_SNAP_STEP) * GRID_SNAP_STEP;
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
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState<number>(1);
  const [tool, setTool] = useState<MoodboardTool>("select");
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [snapToGrid, setSnapToGrid] = useState(false);

  // Tool preferences
  const [penColor, setPenColor] = useState<string>("auto");
  const [penSize, setPenSize] = useState<number>(4);
  const [markerColor, setMarkerColor] = useState<string>("#e5a93c");
  const [markerSize, setMarkerSize] = useState<number>(18);
  const [noteColor, setNoteColor] = useState<string>(() => getLastNoteColor());
  const [textColor, setTextColor] = useState<string>("auto");
  const [textSize, setTextSize] = useState<number>(20);
  const [shapeKind, setShapeKind] = useState<ShapeKind>("rect");
  const [shapeColor, setShapeColor] = useState<string>("auto");
  const [shapeFilled, setShapeFilled] = useState<boolean>(false);
  const [shapeStrokeWidth, setShapeStrokeWidth] = useState<number>(2.5);

  // Interaction states
  const [isPanning, setIsPanning] = useState(false);
  const [isInteractingItem, setIsInteractingItem] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [marqueeBox, setMarqueeBox] = useState<MarqueeBox | null>(null);
  const [activeStroke, setActiveStroke] = useState<ActiveStrokePreview | null>(null);
  const [activeShape, setActiveShape] = useState<ActiveShapePreview | null>(null);
  const [rotatingAngleHud, setRotatingAngleHud] = useState<{
    deg: number;
    x: number;
    y: number;
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<CanvasContextMenuState | null>(null);

  // Board management UI states
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [confirmDeleteBoard, setConfirmDeleteBoard] = useState(false);
  const [confirmDeleteListId, setConfirmDeleteListId] = useState<string | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newBoardName, setNewBoardName] = useState("");
  const [renamingListId, setRenamingListId] = useState<string | null>(null);
  const [listRenameDraft, setListRenameDraft] = useState("");
  const [confirmBatchDeleteBoards, setConfirmBatchDeleteBoards] = useState(false);

  // Reuse existing useMultiSelect hook for both board list AND canvas items
  const boardSelection = useMultiSelect<string>();
  const itemSelection = useMultiSelect<string>();
  const history = useMoodboardHistory();

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const panRef = useRef(pan);
  const zoomRef = useRef(zoom);
  const itemsRef = useRef(items);
  const selectedIdsRef = useRef<string[]>(itemSelection.selectedKeys);
  const viewportSaveTimer = useRef<number | null>(null);
  const textSaveTimers = useRef<Map<string, number>>(new Map());
  const editOriginRef = useRef<{ id: string; title: string; content: string } | null>(
    null
  );
  const internalClipboardRef = useRef<{
    items: MoodboardItem[];
    pasteCount: number;
  } | null>(null);
  const nudgeSessionRef = useRef<{
    before: Map<string, { x: number; y: number }>;
    timer: number | null;
  } | null>(null);
  const suppressNextContextMenuRef = useRef(false);
  const suppressContextTimerRef = useRef<number | null>(null);

  panRef.current = pan;
  zoomRef.current = zoom;
  itemsRef.current = items;
  selectedIdsRef.current = itemSelection.selectedKeys;

  const effectiveTool: MoodboardTool = spaceHeld ? "hand" : tool;
  const subLabel = getSubLabel("moodboardTitle", locale, bilingual);

  const selectedItems = useMemo(
    () => items.filter((it) => itemSelection.selectedSet.has(it.id)),
    [items, itemSelection.selectedSet]
  );

  // Keep item selection pruned when items are removed
  useEffect(() => {
    const valid = new Set(items.map((it) => it.id));
    if (itemSelection.selectedKeys.some((id) => !valid.has(id))) {
      itemSelection.setSelection(
        itemSelection.selectedKeys.filter((id) => valid.has(id))
      );
    }
  }, [items, itemSelection]);

  // Load items and viewport when active board changes
  useEffect(() => {
    itemSelection.clearSelection();
    history.clear();
    setEditingItemId(null);
    setConfirmDeleteBoard(false);
    setEditingTitle(false);
    setContextMenu(null);
    setTool("select");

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

  // Dismiss context menu on outside click
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [contextMenu]);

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

  // Helper to re-create a non-asset item with exact snapshot (used by Undo/Redo)
  const restoreVectorOrTextItem = useCallback(
    async (snapshot: MoodboardItem) => {
      if (!board) return;
      if (!isTauriRuntime()) {
        setItems((prev) =>
          prev.some((i) => i.id === snapshot.id) ? prev : [...prev, snapshot]
        );
        return;
      }
      const kind = (
        isVectorOrTextKind(snapshot.kind) ? snapshot.kind : "text"
      ) as "text" | "note" | "link" | "draw" | "shape";
      const restored = await addMoodboardTextItem(
        board.id,
        kind,
        snapshot.title,
        snapshot.content,
        snapshot.x,
        snapshot.y,
        snapshot.width,
        snapshot.height,
        {
          metaJson: snapshot.metaJson,
          id: snapshot.id,
          zIndex: snapshot.zIndex,
        }
      );
      setItems((prev) =>
        prev.some((i) => i.id === restored.id) ? prev : [...prev, restored]
      );
      onItemsChanged();
    },
    [board, onItemsChanged]
  );

  // Helper to permanently remove a non-asset item (used by Undo of Add & Eraser)
  const removeItemPermanent = useCallback(
    async (itemId: string) => {
      setItems((prev) => prev.filter((it) => it.id !== itemId));
      if (isTauriRuntime()) {
        await deleteMoodboardItemPermanent(itemId);
        onItemsChanged();
      }
    },
    [onItemsChanged]
  );

  // Create a vector/text/note/link item with full Undo/Redo support
  const createCanvasItem = useCallback(
    async (
      kind: "text" | "note" | "link" | "draw" | "shape",
      params: {
        x: number;
        y: number;
        width?: number;
        height?: number;
        title?: string;
        content?: string;
        meta?: MoodboardItemMeta;
      },
      options?: {
        selectAfter?: boolean;
        editAfter?: boolean;
        historyLabel?: string;
      }
    ): Promise<MoodboardItem | null> => {
      if (!board) return null;
      const metaJson = params.meta ? serializeItemMeta(params.meta) : "{}";
      const title = params.title ?? "";
      const content = params.content ?? "";

      let created: MoodboardItem;
      if (!isTauriRuntime()) {
        const defaultW =
          kind === "link"
            ? 300
            : kind === "note"
            ? 240
            : kind === "text"
            ? 220
            : kind === "shape"
            ? 180
            : 120;
        const defaultH =
          kind === "link"
            ? 112
            : kind === "note"
            ? 180
            : kind === "text"
            ? 44
            : kind === "shape"
            ? 120
            : 120;
        created = {
          id: `MBI-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          boardId: board.id,
          workspaceId: board.workspaceId,
          kind,
          title,
          content,
          assetPath: "",
          ext:
            kind === "link"
              ? "URL"
              : kind === "note"
              ? "NOTE"
              : kind === "draw"
              ? "INK"
              : kind === "shape"
              ? "SVG"
              : "TXT",
          sizeBytes: content.length + metaJson.length,
          sizeLabel: `${content.length} B`,
          x: params.x,
          y: params.y,
          width: params.width ?? defaultW,
          height: params.height ?? defaultH,
          zIndex: itemsRef.current.reduce((m, i) => Math.max(m, i.zIndex), 0) + 1,
          metaJson,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        setItems((prev) => [...prev, created]);
      } else {
        try {
          created = await addMoodboardTextItem(
            board.id,
            kind,
            title,
            content,
            params.x,
            params.y,
            params.width,
            params.height,
            { metaJson }
          );
          setItems((prev) => [...prev, created]);
          onItemsChanged();
        } catch (err) {
          console.error("Failed to create moodboard item:", err);
          return null;
        }
      }

      if (options?.selectAfter !== false) {
        itemSelection.selectOne(created.id);
      }
      if (options?.editAfter) {
        editOriginRef.current = {
          id: created.id,
          title: created.title,
          content: created.content,
        };
        setEditingItemId(created.id);
      }

      const snapshot = { ...created };
      const label =
        options?.historyLabel ??
        (kind === "draw"
          ? "Draw stroke"
          : kind === "note"
          ? "Add note"
          : kind === "text"
          ? "Add text"
          : kind === "shape"
          ? "Add shape"
          : "Add link");

      history.push({
        label,
        undo: async () => {
          await removeItemPermanent(snapshot.id);
        },
        redo: async () => {
          await restoreVectorOrTextItem(snapshot);
          if (options?.selectAfter !== false) {
            itemSelection.selectOne(snapshot.id);
          }
        },
      });

      return created;
    },
    [board, history, itemSelection, onItemsChanged, removeItemPermanent, restoreVectorOrTextItem]
  );

  // Add OS file paths (with Ashtray-backed undo/redo so asset files are preserved)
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
      if (added.length === 0) return;
      setItems((prev) => [...prev, ...added]);
      itemSelection.setSelection(added.map((a) => a.id));
      onItemsChanged();

      const boardId = board.id;
      const addedSnapshots = added.map((a) => ({ ...a }));
      let ashIds: string[] = [];

      history.push({
        label: added.length > 1 ? `Add ${added.length} files` : "Add file",
        undo: async () => {
          const ids = new Set(addedSnapshots.map((a) => a.id));
          setItems((prev) => prev.filter((it) => !ids.has(it.id)));
          if (isTauriRuntime()) {
            ashIds = [];
            for (const snap of addedSnapshots) {
              try {
                const ash = await flickMoodboardItemToAshtray(snap.id);
                ashIds.push(ash.id);
              } catch (err) {
                console.error("Undo file add failed:", err);
              }
            }
            onItemsChanged();
          }
        },
        redo: async () => {
          if (isTauriRuntime()) {
            for (const ashId of ashIds) {
              await retrieveAshtrayToMoodboard(ashId, boardId);
            }
            const reloaded = await listMoodboardItems(boardId);
            setItems(reloaded);
            onItemsChanged();
          } else {
            setItems((prev) => [...prev, ...addedSnapshots]);
          }
        },
      });
    },
    [board, history, itemSelection, onItemsChanged]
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
              zIndex:
                itemsRef.current.reduce((m, it) => Math.max(m, it.zIndex), 0) +
                1 +
                i,
              metaJson: "{}",
              createdAt: Date.now(),
              updatedAt: Date.now(),
            });
          }
        } catch (err) {
          console.error("Failed to add uploaded file:", f.name, err);
        }
      }
      if (added.length === 0) return;
      setItems((prev) => [...prev, ...added]);
      itemSelection.setSelection(added.map((a) => a.id));
      onItemsChanged();

      const boardId = board.id;
      const addedSnapshots = added.map((a) => ({ ...a }));
      let ashIds: string[] = [];

      history.push({
        label: added.length > 1 ? `Add ${added.length} files` : "Add file",
        undo: async () => {
          const ids = new Set(addedSnapshots.map((a) => a.id));
          setItems((prev) => prev.filter((it) => !ids.has(it.id)));
          if (isTauriRuntime()) {
            ashIds = [];
            for (const snap of addedSnapshots) {
              try {
                const ash = await flickMoodboardItemToAshtray(snap.id);
                ashIds.push(ash.id);
              } catch (err) {
                console.error("Undo upload failed:", err);
              }
            }
            onItemsChanged();
          }
        },
        redo: async () => {
          if (isTauriRuntime()) {
            for (const ashId of ashIds) {
              await retrieveAshtrayToMoodboard(ashId, boardId);
            }
            const reloaded = await listMoodboardItems(boardId);
            setItems(reloaded);
            onItemsChanged();
          } else {
            setItems((prev) => [...prev, ...addedSnapshots]);
          }
        },
      });
    },
    [board, history, itemSelection, onItemsChanged]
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

  // Delete selected (or specified) items to Ashtray with lossless Undo/Redo!
  const deleteItemsToAshtray = useCallback(
    async (idsToDelete: string[]) => {
      if (!board || idsToDelete.length === 0) return;
      const targetSet = new Set(idsToDelete);
      const snapshots = itemsRef.current
        .filter((it) => targetSet.has(it.id))
        .map((it) => ({ ...it }));
      if (snapshots.length === 0) return;

      setItems((prev) => prev.filter((it) => !targetSet.has(it.id)));
      itemSelection.clearSelection();
      if (editingItemId && targetSet.has(editingItemId)) {
        setEditingItemId(null);
      }

      const boardId = board.id;
      let ashIds: string[] = [];

      if (isTauriRuntime()) {
        for (const snap of snapshots) {
          try {
            const ash = await flickMoodboardItemToAshtray(snap.id);
            ashIds.push(ash.id);
          } catch (err) {
            console.error("Failed to flick moodboard item to ashtray:", err);
          }
        }
        onItemsChanged();
      }

      history.push({
        label:
          snapshots.length > 1
            ? `Delete ${snapshots.length} items`
            : "Delete item",
        undo: async () => {
          if (isTauriRuntime()) {
            for (const ashId of ashIds) {
              try {
                await retrieveAshtrayToMoodboard(ashId, boardId);
              } catch (err) {
                console.error("Failed to undo delete from ashtray:", err);
              }
            }
            const reloaded = await listMoodboardItems(boardId);
            setItems(reloaded);
            itemSelection.setSelection(snapshots.map((s) => s.id));
            onItemsChanged();
          } else {
            setItems((prev) => [...prev, ...snapshots]);
            itemSelection.setSelection(snapshots.map((s) => s.id));
          }
        },
        redo: async () => {
          const ids = new Set(snapshots.map((s) => s.id));
          setItems((prev) => prev.filter((it) => !ids.has(it.id)));
          itemSelection.clearSelection();
          if (isTauriRuntime()) {
            ashIds = [];
            for (const snap of snapshots) {
              try {
                const ash = await flickMoodboardItemToAshtray(snap.id);
                ashIds.push(ash.id);
              } catch (err) {
                console.error("Failed to redo delete to ashtray:", err);
              }
            }
            onItemsChanged();
          }
        },
      });
    },
    [board, editingItemId, history, itemSelection, onItemsChanged]
  );

  // Duplicate items (works for all kinds including image/video/file!)
  const duplicateItems = useCallback(
    async (sourceItems: MoodboardItem[], dx = 28, dy = 28) => {
      if (!board || sourceItems.length === 0) return;
      const createdList: MoodboardItem[] = [];

      for (const src of sourceItems) {
        if (isTauriRuntime()) {
          try {
            const dup = await duplicateMoodboardItem(src.id, dx, dy);
            createdList.push(dup);
          } catch (err) {
            // Fallback if source item was deleted before paste
            if (isVectorOrTextKind(src.kind)) {
              const dup = await addMoodboardTextItem(
                board.id,
                src.kind as "text" | "note" | "link" | "draw" | "shape",
                src.title,
                src.content,
                src.x + dx,
                src.y + dy,
                src.width,
                src.height,
                { metaJson: src.metaJson }
              );
              createdList.push(dup);
            } else {
              console.error("Failed to duplicate item:", err);
            }
          }
        } else {
          const maxZ = itemsRef.current.reduce((m, it) => Math.max(m, it.zIndex), 0);
          createdList.push({
            ...src,
            id: `MBI-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            x: src.x + dx,
            y: src.y + dy,
            zIndex: maxZ + 1 + createdList.length,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          });
        }
      }

      if (createdList.length === 0) return;
      setItems((prev) => [...prev, ...createdList]);
      itemSelection.setSelection(createdList.map((c) => c.id));
      onItemsChanged();

      const boardId = board.id;
      const snapshots = createdList.map((c) => ({ ...c }));
      let ashIds: string[] = [];

      history.push({
        label:
          snapshots.length > 1
            ? `Duplicate ${snapshots.length} items`
            : "Duplicate item",
        undo: async () => {
          const ids = new Set(snapshots.map((s) => s.id));
          setItems((prev) => prev.filter((it) => !ids.has(it.id)));
          itemSelection.clearSelection();
          if (isTauriRuntime()) {
            ashIds = [];
            for (const snap of snapshots) {
              if (isVectorOrTextKind(snap.kind)) {
                await deleteMoodboardItemPermanent(snap.id);
              } else {
                const ash = await flickMoodboardItemToAshtray(snap.id);
                ashIds.push(ash.id);
              }
            }
            onItemsChanged();
          }
        },
        redo: async () => {
          if (isTauriRuntime()) {
            for (const snap of snapshots) {
              if (isVectorOrTextKind(snap.kind)) {
                await restoreVectorOrTextItem(snap);
              }
            }
            for (const ashId of ashIds) {
              await retrieveAshtrayToMoodboard(ashId, boardId);
            }
            const reloaded = await listMoodboardItems(boardId);
            setItems(reloaded);
            itemSelection.setSelection(snapshots.map((s) => s.id));
            onItemsChanged();
          } else {
            setItems((prev) => [...prev, ...snapshots]);
            itemSelection.setSelection(snapshots.map((s) => s.id));
          }
        },
      });
    },
    [board, history, itemSelection, onItemsChanged, restoreVectorOrTextItem]
  );

  // Patch metadata on selected items (color, font size, stroke, lock, etc.) with Undo/Redo
  const patchSelectedMeta = useCallback(
    (patch: Partial<MoodboardItemMeta>, label = "Update style") => {
      const ids = selectedIdsRef.current;
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const before = new Map<string, string>();
      const after = new Map<string, string>();

      for (const it of itemsRef.current) {
        if (!idSet.has(it.id)) continue;
        before.set(it.id, it.metaJson);
        after.set(it.id, patchItemMeta(it.metaJson, patch));
      }

      if (patch.noteColor) {
        setNoteColor(patch.noteColor);
        setLastNoteColor(patch.noteColor);
      }

      const applyMap = (map: Map<string, string>) => {
        setItems((prev) =>
          prev.map((it) => {
            const nextMeta = map.get(it.id);
            return nextMeta !== undefined ? { ...it, metaJson: nextMeta } : it;
          })
        );
        for (const [id, metaJson] of map.entries()) {
          void updateMoodboardItem(id, { metaJson }).catch(console.error);
        }
      };

      applyMap(after);
      history.push({
        label,
        undo: () => applyMap(before),
        redo: () => applyMap(after),
      });
    },
    [history]
  );

  // Layer ordering: Bring to Front / Send to Back
  const reorderSelectedZ = useCallback(
    (direction: "front" | "back") => {
      const ids = selectedIdsRef.current;
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const targets = itemsRef.current
        .filter((it) => idSet.has(it.id))
        .sort((a, b) => a.zIndex - b.zIndex);
      if (targets.length === 0) return;

      const before = new Map<string, number>();
      const after = new Map<string, number>();

      if (direction === "front") {
        const maxZ = itemsRef.current.reduce((m, it) => Math.max(m, it.zIndex), 0);
        targets.forEach((it, idx) => {
          before.set(it.id, it.zIndex);
          after.set(it.id, maxZ + 1 + idx);
        });
      } else {
        const minZ = itemsRef.current.reduce(
          (m, it) => Math.min(m, it.zIndex),
          Infinity
        );
        const baseZ = Math.min(0, minZ) - targets.length;
        targets.forEach((it, idx) => {
          before.set(it.id, it.zIndex);
          after.set(it.id, baseZ + idx);
        });
      }

      const applyZ = (map: Map<string, number>) => {
        setItems((prev) =>
          prev.map((it) => {
            const z = map.get(it.id);
            return z !== undefined ? { ...it, zIndex: z } : it;
          })
        );
        for (const [id, zIndex] of map.entries()) {
          void updateMoodboardItem(id, { zIndex }).catch(console.error);
        }
      };

      applyZ(after);
      history.push({
        label: direction === "front" ? "Bring to front" : "Send to back",
        undo: () => applyZ(before),
        redo: () => applyZ(after),
      });
    },
    [history]
  );

  // Toggle lock on selected items
  const toggleLockSelected = useCallback(() => {
    const ids = selectedIdsRef.current;
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const targets = itemsRef.current.filter((it) => idSet.has(it.id));
    const allLocked = targets.every((it) => Boolean(parseItemMeta(it.metaJson).locked));
    patchSelectedMeta(
      { locked: !allLocked },
      allLocked ? "Unlock items" : "Lock items"
    );
  }, [patchSelectedMeta]);

  // Align & distribute selected unlocked items
  const alignSelected = useCallback(
    (mode: AlignMode) => {
      const ids = selectedIdsRef.current;
      const idSet = new Set(ids);
      const targets = itemsRef.current.filter(
        (it) => idSet.has(it.id) && !parseItemMeta(it.metaJson).locked
      );
      if (targets.length < 2) return;

      const before = new Map<string, { x: number; y: number }>();
      const after = new Map<string, { x: number; y: number }>();
      for (const it of targets) {
        before.set(it.id, { x: it.x, y: it.y });
      }

      const minX = Math.min(...targets.map((i) => i.x));
      const maxX = Math.max(...targets.map((i) => i.x + i.width));
      const minY = Math.min(...targets.map((i) => i.y));
      const maxY = Math.max(...targets.map((i) => i.y + i.height));
      const midX = (minX + maxX) / 2;
      const midY = (minY + maxY) / 2;

      if (mode === "distributeH" && targets.length >= 3) {
        const sorted = [...targets].sort((a, b) => a.x - b.x);
        const totalItemW = sorted.reduce((acc, it) => acc + it.width, 0);
        const span = maxX - minX;
        const gap = (span - totalItemW) / (sorted.length - 1);
        let cursor = minX;
        for (const it of sorted) {
          after.set(it.id, { x: cursor, y: it.y });
          cursor += it.width + gap;
        }
      } else if (mode === "distributeV" && targets.length >= 3) {
        const sorted = [...targets].sort((a, b) => a.y - b.y);
        const totalItemH = sorted.reduce((acc, it) => acc + it.height, 0);
        const span = maxY - minY;
        const gap = (span - totalItemH) / (sorted.length - 1);
        let cursor = minY;
        for (const it of sorted) {
          after.set(it.id, { x: it.x, y: cursor });
          cursor += it.height + gap;
        }
      } else {
        for (const it of targets) {
          let nx = it.x;
          let ny = it.y;
          if (mode === "left") nx = minX;
          if (mode === "centerX") nx = midX - it.width / 2;
          if (mode === "right") nx = maxX - it.width;
          if (mode === "top") ny = minY;
          if (mode === "centerY") ny = midY - it.height / 2;
          if (mode === "bottom") ny = maxY - it.height;
          after.set(it.id, { x: nx, y: ny });
        }
      }

      const applyPos = (map: Map<string, { x: number; y: number }>) => {
        setItems((prev) =>
          prev.map((it) => {
            const p = map.get(it.id);
            return p ? { ...it, x: p.x, y: p.y } : it;
          })
        );
        for (const [id, p] of map.entries()) {
          void updateMoodboardItem(id, { x: p.x, y: p.y }).catch(console.error);
        }
      };

      applyPos(after);
      history.push({
        label: "Align items",
        undo: () => applyPos(before),
        redo: () => applyPos(after),
      });
    },
    [history]
  );

  // Select All unlocked items (or all items if all are locked)
  const handleSelectAll = useCallback(() => {
    if (itemsRef.current.length === 0) return;
    const unlocked = itemsRef.current.filter(
      (it) => !parseItemMeta(it.metaJson).locked
    );
    const list = unlocked.length > 0 ? unlocked : itemsRef.current;
    itemSelection.selectAll(list.map((it) => it.id));
    setTool("select");
  }, [itemSelection]);

  // Copy selected items to internal clipboard
  const handleCopySelected = useCallback(() => {
    const ids = selectedIdsRef.current;
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const copied = itemsRef.current
      .filter((it) => idSet.has(it.id))
      .map((it) => ({ ...it }));
    if (copied.length === 0) return;
    internalClipboardRef.current = { items: copied, pasteCount: 0 };
    void navigator.clipboard?.writeText(INTERNAL_CLIPBOARD_MARKER).catch(() => {});
  }, []);

  // Zoom / Fit View helpers
  const adjustZoom = useCallback(
    (nextZoomRaw: number) => {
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
    },
    [scheduleViewportSave]
  );

  const fitItemsInView = useCallback(
    (targetItems: MoodboardItem[]) => {
      if (targetItems.length === 0) {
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
      for (const it of targetItems) {
        minX = Math.min(minX, it.x);
        minY = Math.min(minY, it.y);
        maxX = Math.max(maxX, it.x + it.width);
        maxY = Math.max(maxY, it.y + it.height);
      }
      const pad = 76;
      const bw = Math.max(1, maxX - minX + pad * 2);
      const bh = Math.max(1, maxY - minY + pad * 2);
      const nextZoom = Math.min(
        1.25,
        Math.max(MIN_ZOOM, Math.min(rect.width / bw, rect.height / bh))
      );
      const nextPan = {
        x: (rect.width - (maxX - minX) * nextZoom) / 2 - minX * nextZoom,
        y: (rect.height - (maxY - minY) * nextZoom) / 2 - minY * nextZoom,
      };
      setZoom(nextZoom);
      setPan(nextPan);
      scheduleViewportSave(nextPan, nextZoom);
    },
    [scheduleViewportSave]
  );

  const resetView = useCallback(() => {
    fitItemsInView(itemsRef.current);
  }, [fitItemsInView]);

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

  // Clipboard paste (Ctrl+V): supports internal copied items + external files/URLs/text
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
      if (
        internalClipboardRef.current &&
        internalClipboardRef.current.items.length > 0 &&
        (text === INTERNAL_CLIPBOARD_MARKER || text.trim() === "")
      ) {
        e.preventDefault();
        internalClipboardRef.current.pasteCount += 1;
        const offset = 28 * internalClipboardRef.current.pasteCount;
        void duplicateItems(internalClipboardRef.current.items, offset, offset);
        return;
      }

      if (text.trim().length > 0) {
        e.preventDefault();
        const trimmed = text.trim();
        const ytId = extractYoutubeVideoId(trimmed);
        if (ytId) {
          void createCanvasItem("link", {
            x: center.x - 200,
            y: center.y - 112,
            width: 400,
            height: 225,
            title: `YouTube (${ytId})`,
            content: trimmed,
          });
        } else if (isLikelyUrl(trimmed)) {
          void createCanvasItem("link", {
            x: center.x - 150,
            y: center.y - 56,
            content: trimmed,
          });
        } else {
          void createCanvasItem("text", {
            x: center.x - 110,
            y: center.y - 24,
            content: text,
            meta: { textColor, fontSize: textSize },
          });
        }
      }
    };

    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [
    board,
    isActive,
    viewportCenter,
    addBrowserFilesAt,
    createCanvasItem,
    duplicateItems,
    textColor,
    textSize,
  ]);

  // Space-key temporary Hand/Pan tool + full keyboard shortcuts
  useEffect(() => {
    if (!board || !isActive) return;

    const isEditingField = (el: HTMLElement | null) => {
      const tag = el?.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || Boolean(el?.isContentEditable);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const targetEl = e.target as HTMLElement | null;
      const inInput = isEditingField(targetEl);
      const mod = e.ctrlKey || e.metaKey;
      const keyLower = e.key.toLowerCase();

      if (inInput) return;

      // Space hold to pan
      if (e.code === "Space" && !e.repeat && !mod && !e.altKey) {
        e.preventDefault();
        setSpaceHeld(true);
        return;
      }

      // Undo: Ctrl+Z
      if (mod && !e.shiftKey && !e.altKey && keyLower === "z") {
        e.preventDefault();
        void history.undo();
        return;
      }

      // Redo: Ctrl+Y or Ctrl+Shift+Z
      if (
        (mod && !e.shiftKey && !e.altKey && keyLower === "y") ||
        (mod && e.shiftKey && !e.altKey && keyLower === "z")
      ) {
        e.preventDefault();
        void history.redo();
        return;
      }

      // Select All: Ctrl+A
      if (mod && !e.shiftKey && !e.altKey && keyLower === "a") {
        e.preventDefault();
        handleSelectAll();
        return;
      }

      // Copy: Ctrl+C
      if (mod && !e.shiftKey && !e.altKey && keyLower === "c") {
        if (selectedIdsRef.current.length > 0) {
          e.preventDefault();
          handleCopySelected();
        }
        return;
      }

      // Duplicate: Ctrl+D
      if (mod && !e.shiftKey && !e.altKey && keyLower === "d") {
        if (selectedIdsRef.current.length > 0) {
          e.preventDefault();
          const idSet = new Set(selectedIdsRef.current);
          const targets = itemsRef.current.filter((it) => idSet.has(it.id));
          void duplicateItems(targets, 28, 28);
        }
        return;
      }

      // Lock / Unlock: Ctrl+L
      if (mod && !e.shiftKey && !e.altKey && keyLower === "l") {
        if (selectedIdsRef.current.length > 0) {
          e.preventDefault();
          toggleLockSelected();
        }
        return;
      }

      // Zoom shortcuts: Ctrl+0, Ctrl+=, Ctrl+-
      if (mod && !e.altKey) {
        if (e.key === "0") {
          e.preventDefault();
          adjustZoom(1);
          return;
        }
        if (e.key === "=" || e.key === "+") {
          e.preventDefault();
          adjustZoom(zoomRef.current * 1.2);
          return;
        }
        if (e.key === "-") {
          e.preventDefault();
          adjustZoom(zoomRef.current / 1.2);
          return;
        }
      }

      // Shift+1: Fit all, Shift+2: Zoom to selection
      if (e.shiftKey && !mod && !e.altKey) {
        if (e.code === "Digit1") {
          e.preventDefault();
          fitItemsInView(itemsRef.current);
          return;
        }
        if (e.code === "Digit2" && selectedIdsRef.current.length > 0) {
          e.preventDefault();
          const idSet = new Set(selectedIdsRef.current);
          fitItemsInView(itemsRef.current.filter((it) => idSet.has(it.id)));
          return;
        }
      }

      // Delete / Backspace -> flick selected items to Ashtray
      if (
        (e.key === "Delete" || e.key === "Backspace") &&
        selectedIdsRef.current.length > 0
      ) {
        e.preventDefault();
        void deleteItemsToAshtray(selectedIdsRef.current);
        return;
      }

      // Escape: clear selection or return to Select tool
      if (e.key === "Escape") {
        setContextMenu(null);
        if (tool !== "select") {
          setTool("select");
        } else if (selectedIdsRef.current.length > 0) {
          itemSelection.clearSelection();
        }
        return;
      }

      // Layer ordering: ] bring front, [ send back
      if (!mod && !e.altKey && selectedIdsRef.current.length > 0) {
        if (e.key === "]") {
          e.preventDefault();
          reorderSelectedZ("front");
          return;
        }
        if (e.key === "[") {
          e.preventDefault();
          reorderSelectedZ("back");
          return;
        }
      }

      // Arrow keys nudge selected unlocked items (1px or 10px with Shift)
      if (
        !mod &&
        !e.altKey &&
        selectedIdsRef.current.length > 0 &&
        (e.key === "ArrowLeft" ||
          e.key === "ArrowRight" ||
          e.key === "ArrowUp" ||
          e.key === "ArrowDown")
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        const idSet = new Set(selectedIdsRef.current);
        const unlockedTargets = itemsRef.current.filter(
          (it) => idSet.has(it.id) && !parseItemMeta(it.metaJson).locked
        );
        if (unlockedTargets.length === 0) return;

        if (!nudgeSessionRef.current) {
          const before = new Map<string, { x: number; y: number }>();
          for (const it of unlockedTargets) {
            before.set(it.id, { x: it.x, y: it.y });
          }
          nudgeSessionRef.current = { before, timer: null };
        }
        if (nudgeSessionRef.current.timer) {
          window.clearTimeout(nudgeSessionRef.current.timer);
        }

        const unlockedSet = new Set(unlockedTargets.map((it) => it.id));
        setItems((prev) =>
          prev.map((it) =>
            unlockedSet.has(it.id) ? { ...it, x: it.x + dx, y: it.y + dy } : it
          )
        );

        nudgeSessionRef.current.timer = window.setTimeout(() => {
          const session = nudgeSessionRef.current;
          nudgeSessionRef.current = null;
          if (!session) return;
          const after = new Map<string, { x: number; y: number }>();
          for (const id of session.before.keys()) {
            const cur = itemsRef.current.find((it) => it.id === id);
            if (cur) {
              after.set(id, { x: cur.x, y: cur.y });
              void updateMoodboardItem(id, { x: cur.x, y: cur.y }).catch(
                console.error
              );
            }
          }
          const applyNudge = (map: Map<string, { x: number; y: number }>) => {
            setItems((prev) =>
              prev.map((it) => {
                const p = map.get(it.id);
                return p ? { ...it, x: p.x, y: p.y } : it;
              })
            );
            for (const [id, p] of map.entries()) {
              void updateMoodboardItem(id, { x: p.x, y: p.y }).catch(console.error);
            }
          };
          history.push({
            label: "Nudge items",
            undo: () => applyNudge(session.before),
            redo: () => applyNudge(after),
          });
        }, 380);
        return;
      }

      // Single-key tool shortcuts (when no modifiers)
      if (!mod && !e.shiftKey && !e.altKey) {
        switch (keyLower) {
          case "v":
            setTool("select");
            break;
          case "h":
            setTool("hand");
            break;
          case "t":
            setTool("text");
            break;
          case "n":
            setTool("note");
            break;
          case "p":
            setTool("pen");
            break;
          case "m":
            setTool("marker");
            break;
          case "e":
            setTool("eraser");
            break;
          case "s":
            setTool("shape");
            break;
          case "g":
            setSnapToGrid((prev) => !prev);
            break;
          default:
            break;
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        setSpaceHeld(false);
      }
    };

    const onBlur = () => {
      setSpaceHeld(false);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [
    board,
    isActive,
    tool,
    history,
    handleSelectAll,
    handleCopySelected,
    duplicateItems,
    toggleLockSelected,
    adjustZoom,
    fitItemsInView,
    deleteItemsToAshtray,
    itemSelection,
    reorderSelectedZ,
  ]);

  // Right-click drag or hold pans the canvas (works over items & in any tool);
  // quick right-click without dragging still opens the context menu.
  const handleCanvasPointerDownCapture = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 2) return;
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('[data-mb-ui="true"]')) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const origPan = { ...panRef.current };
    let panning = false;
    let moved = false;

    const enterRightPan = () => {
      if (panning) return;
      panning = true;
      suppressNextContextMenuRef.current = true;
      setContextMenu(null);
      setIsPanning(true);
    };

    const holdTimer = window.setTimeout(() => {
      enterRightPan();
    }, 220);

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!panning && Math.hypot(dx, dy) < 4) return;
      window.clearTimeout(holdTimer);
      enterRightPan();
      moved = true;
      setPan({
        x: origPan.x + dx,
        y: origPan.y + dy,
      });
    };

    const cleanup = (ev: PointerEvent) => {
      window.clearTimeout(holdTimer);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", cleanup);
      window.removeEventListener("pointercancel", cleanup);

      if (panning) {
        setIsPanning(false);
        suppressNextContextMenuRef.current = true;
        if (suppressContextTimerRef.current) {
          window.clearTimeout(suppressContextTimerRef.current);
        }
        suppressContextTimerRef.current = window.setTimeout(() => {
          suppressNextContextMenuRef.current = false;
          suppressContextTimerRef.current = null;
        }, 80);

        if (moved) {
          const finalPan = {
            x: origPan.x + (ev.clientX - startX),
            y: origPan.y + (ev.clientY - startY),
          };
          scheduleViewportSave(finalPan, zoomRef.current);
        }
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", cleanup);
    window.addEventListener("pointercancel", cleanup);
  };

  // Canvas pointer down: handles Pan, Marquee Drag-Select, Pen/Marker, Eraser, Shape, Text/Note placement
  const handleCanvasPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    setContextMenu(null);

    // Middle-mouse button always pans
    if (e.button === 1 || (e.button === 0 && effectiveTool === "hand")) {
      e.preventDefault();
      setIsPanning(true);
      const startX = e.clientX;
      const startY = e.clientY;
      const origPan = { ...panRef.current };

      const onMove = (ev: PointerEvent) => {
        setPan({
          x: origPan.x + (ev.clientX - startX),
          y: origPan.y + (ev.clientY - startY),
        });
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
      return;
    }

    if (e.button !== 0) return;

    const worldStart = clientToCanvas(e.clientX, e.clientY);

    // Text placement tool
    if (effectiveTool === "text") {
      e.preventDefault();
      const x = snapValue(worldStart.x - 10, snapToGrid);
      const y = snapValue(worldStart.y - 16, snapToGrid);
      void createCanvasItem(
        "text",
        {
          x,
          y,
          width: 240,
          height: Math.max(40, Math.round(textSize * 1.8)),
          content: "",
          meta: { textColor, fontSize: textSize },
        },
        { selectAfter: true, editAfter: true, historyLabel: "Add text" }
      );
      setTool("select");
      return;
    }

    // Sticky Note placement tool
    if (effectiveTool === "note") {
      e.preventDefault();
      const x = snapValue(worldStart.x - 120, snapToGrid);
      const y = snapValue(worldStart.y - 90, snapToGrid);
      setLastNoteColor(noteColor);
      void createCanvasItem(
        "note",
        {
          x,
          y,
          width: 240,
          height: 180,
          title: "",
          content: "",
          meta: { noteColor },
        },
        { selectAfter: true, historyLabel: "Add sticky note" }
      );
      setTool("select");
      return;
    }

    // Freehand Pen / Marker drawing
    if (effectiveTool === "pen" || effectiveTool === "marker") {
      e.preventDefault();
      setEditingItemId(null);
      itemSelection.clearSelection();
      const isMarker = effectiveTool === "marker";
      const strokeColor = isMarker ? markerColor : penColor;
      const strokeWidth = isMarker ? markerSize : penSize;
      const strokeOpacity = isMarker ? 0.42 : 1;

      const pts: WorldPoint[] = [worldStart];
      setActiveStroke({
        points: pts,
        color: strokeColor,
        width: strokeWidth,
        opacity: strokeOpacity,
      });

      const onMove = (ev: PointerEvent) => {
        const pt = clientToCanvas(ev.clientX, ev.clientY);
        const last = pts[pts.length - 1];
        if (Math.hypot(pt.x - last.x, pt.y - last.y) >= 1.5 / zoomRef.current) {
          pts.push(pt);
          setActiveStroke({
            points: [...pts],
            color: strokeColor,
            width: strokeWidth,
            opacity: strokeOpacity,
          });
        }
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        setActiveStroke(null);
        if (pts.length === 0) return;
        const geom = computeStrokeGeometry(pts, strokeWidth);
        void createCanvasItem(
          "draw",
          {
            x: geom.x,
            y: geom.y,
            width: geom.width,
            height: geom.height,
            meta: {
              drawTool: isMarker ? "marker" : "pen",
              strokeColor,
              strokeWidth,
              strokeOpacity,
              pad: geom.pad,
              points: geom.normalizedPoints,
            },
          },
          {
            selectAfter: false,
            historyLabel: isMarker ? "Marker stroke" : "Pen stroke",
          }
        );
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      return;
    }

    // Eraser sweep over drawn strokes
    if (effectiveTool === "eraser") {
      e.preventDefault();
      setEditingItemId(null);
      const erasedSnapshots: MoodboardItem[] = [];
      const erasedIds = new Set<string>();

      const sweepAt = (wx: number, wy: number) => {
        const hitRadius = 12 / zoomRef.current;
        for (const it of itemsRef.current) {
          if (it.kind !== "draw" || erasedIds.has(it.id)) continue;
          const meta = parseItemMeta(it.metaJson);
          if (meta.locked) continue;
          if (pointHitsDrawItem(wx, wy, it, meta, hitRadius)) {
            erasedIds.add(it.id);
            erasedSnapshots.push({ ...it });
          }
        }
        if (erasedIds.size > 0) {
          setItems((prev) => prev.filter((it) => !erasedIds.has(it.id)));
        }
      };

      sweepAt(worldStart.x, worldStart.y);

      const onMove = (ev: PointerEvent) => {
        const pt = clientToCanvas(ev.clientX, ev.clientY);
        sweepAt(pt.x, pt.y);
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        if (erasedSnapshots.length === 0) return;

        for (const snap of erasedSnapshots) {
          void deleteMoodboardItemPermanent(snap.id).catch(console.error);
        }
        onItemsChanged();

        history.push({
          label:
            erasedSnapshots.length > 1
              ? `Erase ${erasedSnapshots.length} strokes`
              : "Erase stroke",
          undo: async () => {
            for (const snap of erasedSnapshots) {
              await restoreVectorOrTextItem(snap);
            }
          },
          redo: async () => {
            const ids = new Set(erasedSnapshots.map((s) => s.id));
            setItems((prev) => prev.filter((it) => !ids.has(it.id)));
            for (const snap of erasedSnapshots) {
              await removeItemPermanent(snap.id);
            }
          },
        });
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      return;
    }

    // Shape drag-to-draw tool
    if (effectiveTool === "shape") {
      e.preventDefault();
      setEditingItemId(null);
      itemSelection.clearSelection();
      const sx = snapValue(worldStart.x, snapToGrid);
      const sy = snapValue(worldStart.y, snapToGrid);
      let cx = sx;
      let cy = sy;

      setActiveShape({
        startX: sx,
        startY: sy,
        curX: cx,
        curY: cy,
        kind: shapeKind,
        color: shapeColor,
        strokeWidth: shapeStrokeWidth,
        filled: shapeFilled,
      });

      const onMove = (ev: PointerEvent) => {
        const pt = clientToCanvas(ev.clientX, ev.clientY);
        cx = snapValue(pt.x, snapToGrid);
        cy = snapValue(pt.y, snapToGrid);
        setActiveShape({
          startX: sx,
          startY: sy,
          curX: cx,
          curY: cy,
          kind: shapeKind,
          color: shapeColor,
          strokeWidth: shapeStrokeWidth,
          filled: shapeFilled,
        });
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        setActiveShape(null);

        const dragDist = Math.hypot(cx - sx, cy - sy);
        const x = dragDist < 8 ? sx - 80 : Math.min(sx, cx);
        const y = dragDist < 8 ? sy - 50 : Math.min(sy, cy);
        const width = dragDist < 8 ? 160 : Math.max(24, Math.abs(cx - sx));
        const height = dragDist < 8 ? 100 : Math.max(24, Math.abs(cy - sy));
        const flipX = dragDist >= 8 && cx < sx;
        const flipY = dragDist >= 8 && cy < sy;

        void createCanvasItem(
          "shape",
          {
            x,
            y,
            width,
            height,
            meta: {
              shapeKind,
              strokeColor: shapeColor,
              strokeWidth: shapeStrokeWidth,
              fillColor: shapeFilled
                ? shapeColor === "auto"
                  ? "var(--accent)"
                  : shapeColor
                : "transparent",
              flipX,
              flipY,
            },
          },
          { selectAfter: true, historyLabel: "Add shape" }
        );
        setTool("select");
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      return;
    }

    // Select mode on empty canvas: Marquee drag-select!
    const targetEl = e.target as HTMLElement | null;
    const isEmptyCanvas =
      e.target === canvasRef.current || targetEl?.dataset.canvasBg === "true";
    if (!isEmptyCanvas) return;

    e.preventDefault();
    setEditingItemId(null);

    const additive = e.ctrlKey || e.metaKey || e.shiftKey;
    const initialIds = [...selectedIdsRef.current];
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    let marqueeActive = false;

    if (!additive) {
      itemSelection.clearSelection();
    }

    const onMove = (ev: PointerEvent) => {
      if (
        !marqueeActive &&
        Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY) < 4
      ) {
        return;
      }
      marqueeActive = true;
      const curWorld = clientToCanvas(ev.clientX, ev.clientY);
      const box: MarqueeBox = {
        x: Math.min(worldStart.x, curWorld.x),
        y: Math.min(worldStart.y, curWorld.y),
        width: Math.abs(curWorld.x - worldStart.x),
        height: Math.abs(curWorld.y - worldStart.y),
      };
      setMarqueeBox(box);

      const boxRight = box.x + box.width;
      const boxBottom = box.y + box.height;
      const hits: string[] = [];
      for (const it of itemsRef.current) {
        if (parseItemMeta(it.metaJson).locked) continue;
        const b = getRotatedItemBounds(it);
        const intersects = !(
          b.maxX < box.x ||
          b.minX > boxRight ||
          b.maxY < box.y ||
          b.minY > boxBottom
        );
        if (intersects) hits.push(it.id);
      }

      if (additive) {
        itemSelection.setSelection([...initialIds, ...hits]);
      } else {
        itemSelection.setSelection(hits);
      }
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setMarqueeBox(null);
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

  // Item pointer down: handles Ctrl/Shift multi-select + single/group dragging with Undo!
  const handleItemPointerDown = useCallback(
    (item: MoodboardItem, e: ReactPointerEvent) => {
      if (e.button !== 0 || effectiveTool !== "select") return;
      e.stopPropagation();
      setContextMenu(null);

      if (editingItemId && editingItemId !== item.id) {
        setEditingItemId(null);
      }

      const isModToggle = e.ctrlKey || e.metaKey || e.shiftKey;
      const alreadySelected = itemSelection.isSelected(item.id);

      if (isModToggle) {
        itemSelection.toggleKey(item.id);
        return;
      }

      let activeSelectionIds: string[];
      if (alreadySelected && selectedIdsRef.current.length > 1) {
        activeSelectionIds = [...selectedIdsRef.current];
      } else {
        itemSelection.selectOne(item.id);
        activeSelectionIds = [item.id];
      }

      const activeSet = new Set(activeSelectionIds);
      const movableItems = itemsRef.current.filter(
        (it) => activeSet.has(it.id) && !parseItemMeta(it.metaJson).locked
      );
      if (movableItems.length === 0) return;

      const startX = e.clientX;
      const startY = e.clientY;
      const origins = new Map<string, { x: number; y: number }>();
      for (const it of movableItems) {
        origins.set(it.id, { x: it.x, y: it.y });
      }
      const primaryOrigin = origins.get(item.id) ?? { x: item.x, y: item.y };

      let moved = false;
      setIsInteractingItem(true);

      const onMove = (ev: PointerEvent) => {
        const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
        if (!moved && dist < 3) return;
        moved = true;

        const z = zoomRef.current;
        const rawDx = (ev.clientX - startX) / z;
        const rawDy = (ev.clientY - startY) / z;
        const dx = snapToGrid
          ? snapValue(primaryOrigin.x + rawDx, true) - primaryOrigin.x
          : rawDx;
        const dy = snapToGrid
          ? snapValue(primaryOrigin.y + rawDy, true) - primaryOrigin.y
          : rawDy;

        setItems((prev) =>
          prev.map((it) => {
            const orig = origins.get(it.id);
            return orig ? { ...it, x: orig.x + dx, y: orig.y + dy } : it;
          })
        );
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        setIsInteractingItem(false);

        if (!moved) {
          // Plain click without dragging on a multi-selected item narrows to that item
          if (alreadySelected && activeSelectionIds.length > 1) {
            itemSelection.selectOne(item.id);
          }
          return;
        }

        const finals = new Map<string, { x: number; y: number }>();
        for (const id of origins.keys()) {
          const cur = itemsRef.current.find((it) => it.id === id);
          if (cur) {
            finals.set(id, { x: cur.x, y: cur.y });
            void updateMoodboardItem(id, { x: cur.x, y: cur.y }).catch(
              console.error
            );
          }
        }

        const applyPositions = (map: Map<string, { x: number; y: number }>) => {
          setItems((prev) =>
            prev.map((it) => {
              const p = map.get(it.id);
              return p ? { ...it, x: p.x, y: p.y } : it;
            })
          );
          for (const [id, p] of map.entries()) {
            void updateMoodboardItem(id, { x: p.x, y: p.y }).catch(console.error);
          }
        };

        history.push({
          label: finals.size > 1 ? `Move ${finals.size} items` : "Move item",
          undo: () => applyPositions(origins),
          redo: () => applyPositions(finals),
        });
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [effectiveTool, editingItemId, itemSelection, snapToGrid, history]
  );

  // 4-corner item resize with Undo/Redo
  const startItemResize = useCallback(
    (item: MoodboardItem, corner: ResizeCorner, e: ReactPointerEvent) => {
      if (e.button !== 0 || effectiveTool !== "select") return;
      if (parseItemMeta(item.metaJson).locked) return;
      e.stopPropagation();
      e.preventDefault();
      itemSelection.selectOne(item.id);
      setIsInteractingItem(true);

      const startX = e.clientX;
      const startY = e.clientY;
      const orig = {
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height,
      };
      const minW =
        item.kind === "draw" || item.kind === "shape" || item.kind === "text"
          ? 24
          : 80;
      const minH =
        item.kind === "draw" || item.kind === "shape" || item.kind === "text"
          ? 24
          : 60;
      const naturalAspect = orig.height > 0 ? orig.width / orig.height : 1;
      const rotation = parseItemMeta(item.metaJson).rotation ?? 0;
      const rad = (rotation * Math.PI) / 180;
      const cosR = Math.cos(rad);
      const sinR = Math.sin(rad);
      const sx = corner === "nw" || corner === "sw" ? -1 : 1;
      const sy = corner === "nw" || corner === "ne" ? -1 : 1;
      const origCx = orig.x + orig.width / 2;
      const origCy = orig.y + orig.height / 2;
      let latest = { ...orig };

      const onMove = (ev: PointerEvent) => {
        const z = zoomRef.current;
        const dx = (ev.clientX - startX) / z;
        const dy = (ev.clientY - startY) / z;
        const lockAspect = item.kind === "image" || ev.shiftKey;

        // Project world delta into item's rotated local space
        const localDx = dx * cosR + dy * sinR;
        const localDy = -dx * sinR + dy * cosR;

        let nw = Math.max(minW, orig.width + sx * localDx);
        let nh = lockAspect
          ? Math.max(minH, nw / naturalAspect)
          : Math.max(minH, orig.height + sy * localDy);

        if (snapToGrid && !lockAspect && !rotation) {
          nw = Math.max(minW, snapValue(nw, true));
          nh = Math.max(minH, snapValue(nh, true));
        }

        // Shift center so the opposite corner stays anchored in world space
        const lcx = (sx * (nw - orig.width)) / 2;
        const lcy = (sy * (nh - orig.height)) / 2;
        const wcx = lcx * cosR - lcy * sinR;
        const wcy = lcx * sinR + lcy * cosR;
        const nx = origCx + wcx - nw / 2;
        const ny = origCy + wcy - nh / 2;

        latest = { x: nx, y: ny, width: nw, height: nh };
        setItems((prev) =>
          prev.map((it) => (it.id === item.id ? { ...it, ...latest } : it))
        );
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        setIsInteractingItem(false);

        if (
          latest.x === orig.x &&
          latest.y === orig.y &&
          latest.width === orig.width &&
          latest.height === orig.height
        ) {
          return;
        }

        const finalBounds = { ...latest };
        void updateMoodboardItem(item.id, finalBounds).catch(console.error);

        history.push({
          label: "Resize item",
          undo: () => {
            setItems((prev) =>
              prev.map((it) => (it.id === item.id ? { ...it, ...orig } : it))
            );
            void updateMoodboardItem(item.id, orig).catch(console.error);
          },
          redo: () => {
            setItems((prev) =>
              prev.map((it) =>
                it.id === item.id ? { ...it, ...finalBounds } : it
              )
            );
            void updateMoodboardItem(item.id, finalBounds).catch(console.error);
          },
        });
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [effectiveTool, itemSelection, snapToGrid, history]
  );

  // Multi-selection group scale / resize from any of the 4 bounding-box corners
  const startGroupResize = useCallback(
    (corner: ResizeCorner, e: ReactPointerEvent) => {
      if (e.button !== 0 || effectiveTool !== "select") return;
      const idSet = new Set(selectedIdsRef.current);
      const targets = itemsRef.current.filter(
        (it) => idSet.has(it.id) && !parseItemMeta(it.metaJson).locked
      );
      if (targets.length < 2) return;

      e.stopPropagation();
      e.preventDefault();
      setIsInteractingItem(true);

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const it of targets) {
        minX = Math.min(minX, it.x);
        minY = Math.min(minY, it.y);
        maxX = Math.max(maxX, it.x + it.width);
        maxY = Math.max(maxY, it.y + it.height);
      }

      const origBoxW = Math.max(1, maxX - minX);
      const origBoxH = Math.max(1, maxY - minY);
      const anchorX = corner === "nw" || corner === "sw" ? maxX : minX;
      const anchorY = corner === "nw" || corner === "ne" ? maxY : minY;
      const signX = corner === "nw" || corner === "sw" ? -1 : 1;
      const signY = corner === "nw" || corner === "ne" ? -1 : 1;

      interface ItemResizeSnapshot {
        x: number;
        y: number;
        width: number;
        height: number;
        metaJson: string;
        kind: MoodboardItem["kind"];
        origFontSize?: number;
        origStrokeWidth?: number;
      }

      const origins = new Map<string, ItemResizeSnapshot>();
      let minItemDim = Infinity;
      for (const it of targets) {
        const meta = parseItemMeta(it.metaJson);
        minItemDim = Math.min(minItemDim, it.width, it.height);
        origins.set(it.id, {
          x: it.x,
          y: it.y,
          width: it.width,
          height: it.height,
          metaJson: it.metaJson,
          kind: it.kind,
          origFontSize: it.kind === "text" ? (meta.fontSize ?? 18) : undefined,
          origStrokeWidth:
            it.kind === "draw" || it.kind === "shape"
              ? (meta.strokeWidth ?? (it.kind === "draw" ? 4 : 2.5))
              : undefined,
        });
      }

      const minScale = Math.max(
        0.08,
        Math.min(0.5, 16 / Math.max(16, minItemDim))
      );
      const maxScale = 12;
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      let changed = false;

      const onMove = (ev: PointerEvent) => {
        const z = zoomRef.current;
        const dx = (ev.clientX - startClientX) / z;
        const dy = (ev.clientY - startClientY) / z;

        const rawW = origBoxW + signX * dx;
        const rawH = origBoxH + signY * dy;
        const rawScaleX = Math.max(minScale, Math.min(maxScale, rawW / origBoxW));
        const rawScaleY = Math.max(minScale, Math.min(maxScale, rawH / origBoxH));

        // Proportional uniform scaling by default; hold Shift for free X/Y stretch
        let scaleX = rawScaleX;
        let scaleY = rawScaleY;
        if (!ev.shiftKey) {
          const uniform =
            Math.abs(rawScaleX - 1) >= Math.abs(rawScaleY - 1)
              ? rawScaleX
              : rawScaleY;
          scaleX = uniform;
          scaleY = uniform;
        }

        const avgScale = (scaleX + scaleY) / 2;
        changed = true;

        setItems((prev) =>
          prev.map((it) => {
            const orig = origins.get(it.id);
            if (!orig) return it;
            const nx = anchorX + (orig.x - anchorX) * scaleX;
            const ny = anchorY + (orig.y - anchorY) * scaleY;
            const nw = Math.max(16, orig.width * scaleX);
            const nh = Math.max(16, orig.height * scaleY);

            let nextMeta = orig.metaJson;
            if (orig.kind === "text" && orig.origFontSize !== undefined) {
              const scaledFont = Math.max(
                8,
                Math.min(160, Math.round(orig.origFontSize * avgScale))
              );
              nextMeta = patchItemMeta(orig.metaJson, { fontSize: scaledFont });
            } else if (
              (orig.kind === "draw" || orig.kind === "shape") &&
              orig.origStrokeWidth !== undefined
            ) {
              const scaledStroke = Math.max(
                1,
                Math.min(72, Number((orig.origStrokeWidth * avgScale).toFixed(2)))
              );
              nextMeta = patchItemMeta(orig.metaJson, {
                strokeWidth: scaledStroke,
              });
            }

            return {
              ...it,
              x: nx,
              y: ny,
              width: nw,
              height: nh,
              metaJson: nextMeta,
            };
          })
        );
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        setIsInteractingItem(false);
        if (!changed) return;

        const beforeMap = new Map<
          string,
          { x: number; y: number; width: number; height: number; metaJson: string }
        >();
        const afterMap = new Map<
          string,
          { x: number; y: number; width: number; height: number; metaJson: string }
        >();

        for (const [id, orig] of origins.entries()) {
          const cur = itemsRef.current.find((it) => it.id === id);
          if (!cur) continue;
          beforeMap.set(id, {
            x: orig.x,
            y: orig.y,
            width: orig.width,
            height: orig.height,
            metaJson: orig.metaJson,
          });
          afterMap.set(id, {
            x: cur.x,
            y: cur.y,
            width: cur.width,
            height: cur.height,
            metaJson: cur.metaJson,
          });
          void updateMoodboardItem(id, {
            x: cur.x,
            y: cur.y,
            width: cur.width,
            height: cur.height,
            metaJson: cur.metaJson,
          }).catch(console.error);
        }

        const applyGroupMap = (
          map: Map<
            string,
            { x: number; y: number; width: number; height: number; metaJson: string }
          >
        ) => {
          setItems((prev) =>
            prev.map((it) => {
              const s = map.get(it.id);
              return s ? { ...it, ...s } : it;
            })
          );
          for (const [id, s] of map.entries()) {
            void updateMoodboardItem(id, s).catch(console.error);
          }
        };

        history.push({
          label: `Scale ${afterMap.size} items`,
          undo: () => applyGroupMap(beforeMap),
          redo: () => applyGroupMap(afterMap),
        });
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [effectiveTool, history]
  );

  // Single-item free rotation (Shift snaps to 15°; magnetic snap within ±2° of cardinals)
  const startItemRotate = useCallback(
    (item: MoodboardItem, e: ReactPointerEvent) => {
      if (e.button !== 0 || effectiveTool !== "select") return;
      const origMeta = parseItemMeta(item.metaJson);
      if (origMeta.locked) return;
      e.stopPropagation();
      e.preventDefault();
      itemSelection.selectOne(item.id);
      setIsInteractingItem(true);

      const cx = item.x + item.width / 2;
      const cy = item.y + item.height / 2;
      const startWorld = clientToCanvas(e.clientX, e.clientY);
      const startPointerAngle =
        (Math.atan2(startWorld.y - cy, startWorld.x - cx) * 180) / Math.PI;
      const origRot = origMeta.rotation ?? 0;
      const origMetaJson = item.metaJson;
      let latestRot = origRot;
      let latestMetaJson = origMetaJson;

      setRotatingAngleHud({ deg: Math.round(origRot), x: e.clientX, y: e.clientY });

      const onMove = (ev: PointerEvent) => {
        const curWorld = clientToCanvas(ev.clientX, ev.clientY);
        const curAngle =
          (Math.atan2(curWorld.y - cy, curWorld.x - cx) * 180) / Math.PI;
        let nextRot = normalizeDegrees(origRot + (curAngle - startPointerAngle));

        if (ev.shiftKey) {
          nextRot = normalizeDegrees(Math.round(nextRot / 15) * 15);
        } else {
          // Gentle magnetic snap to 0°, ±90°, 180°
          for (const cardinal of [0, 90, -90, 180, -180]) {
            if (Math.abs(nextRot - cardinal) <= 2.5) {
              nextRot = cardinal === -180 ? 180 : cardinal;
              break;
            }
          }
          nextRot = Number(nextRot.toFixed(1));
        }

        latestRot = nextRot;
        latestMetaJson = patchItemMeta(origMetaJson, { rotation: nextRot });
        setRotatingAngleHud({
          deg: Math.round(nextRot),
          x: ev.clientX,
          y: ev.clientY,
        });
        setItems((prev) =>
          prev.map((it) =>
            it.id === item.id ? { ...it, metaJson: latestMetaJson } : it
          )
        );
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        setIsInteractingItem(false);
        setRotatingAngleHud(null);

        if (latestRot === origRot) return;

        const finalMeta = latestMetaJson;
        void updateMoodboardItem(item.id, { metaJson: finalMeta }).catch(
          console.error
        );
        history.push({
          label: "Rotate item",
          undo: () => {
            setItems((prev) =>
              prev.map((it) =>
                it.id === item.id ? { ...it, metaJson: origMetaJson } : it
              )
            );
            void updateMoodboardItem(item.id, { metaJson: origMetaJson }).catch(
              console.error
            );
          },
          redo: () => {
            setItems((prev) =>
              prev.map((it) =>
                it.id === item.id ? { ...it, metaJson: finalMeta } : it
              )
            );
            void updateMoodboardItem(item.id, { metaJson: finalMeta }).catch(
              console.error
            );
          },
        });
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [effectiveTool, itemSelection, clientToCanvas, history]
  );

  // Multi-selection group rotation around combined group center
  const startGroupRotate = useCallback(
    (e: ReactPointerEvent) => {
      if (e.button !== 0 || effectiveTool !== "select") return;
      const idSet = new Set(selectedIdsRef.current);
      const targets = itemsRef.current.filter(
        (it) => idSet.has(it.id) && !parseItemMeta(it.metaJson).locked
      );
      if (targets.length < 2) return;

      e.stopPropagation();
      e.preventDefault();
      setIsInteractingItem(true);

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const it of targets) {
        const b = getRotatedItemBounds(it);
        minX = Math.min(minX, b.minX);
        minY = Math.min(minY, b.minY);
        maxX = Math.max(maxX, b.maxX);
        maxY = Math.max(maxY, b.maxY);
      }
      const groupCx = (minX + maxX) / 2;
      const groupCy = (minY + maxY) / 2;

      const startWorld = clientToCanvas(e.clientX, e.clientY);
      const startPointerAngle =
        (Math.atan2(startWorld.y - groupCy, startWorld.x - groupCx) * 180) /
        Math.PI;

      const origins = new Map<
        string,
        { x: number; y: number; width: number; height: number; rot: number; metaJson: string }
      >();
      for (const it of targets) {
        origins.set(it.id, {
          x: it.x,
          y: it.y,
          width: it.width,
          height: it.height,
          rot: parseItemMeta(it.metaJson).rotation ?? 0,
          metaJson: it.metaJson,
        });
      }

      let latestDelta = 0;
      setRotatingAngleHud({ deg: 0, x: e.clientX, y: e.clientY });

      const onMove = (ev: PointerEvent) => {
        const curWorld = clientToCanvas(ev.clientX, ev.clientY);
        const curAngle =
          (Math.atan2(curWorld.y - groupCy, curWorld.x - groupCx) * 180) /
          Math.PI;
        let deltaDeg = normalizeDegrees(curAngle - startPointerAngle);
        if (ev.shiftKey) {
          deltaDeg = Math.round(deltaDeg / 15) * 15;
        } else {
          for (const cardinal of [0, 90, -90, 180, -180]) {
            if (Math.abs(deltaDeg - cardinal) <= 2.5) {
              deltaDeg = cardinal === -180 ? 180 : cardinal;
              break;
            }
          }
          deltaDeg = Number(deltaDeg.toFixed(1));
        }

        latestDelta = deltaDeg;
        const rad = (deltaDeg * Math.PI) / 180;
        const cosA = Math.cos(rad);
        const sinA = Math.sin(rad);

        setRotatingAngleHud({
          deg: Math.round(deltaDeg),
          x: ev.clientX,
          y: ev.clientY,
        });

        setItems((prev) =>
          prev.map((it) => {
            const orig = origins.get(it.id);
            if (!orig) return it;
            const icx = orig.x + orig.width / 2;
            const icy = orig.y + orig.height / 2;
            const relX = icx - groupCx;
            const relY = icy - groupCy;
            const newCx = groupCx + relX * cosA - relY * sinA;
            const newCy = groupCy + relX * sinA + relY * cosA;
            const nextRot = normalizeDegrees(orig.rot + deltaDeg);
            return {
              ...it,
              x: newCx - orig.width / 2,
              y: newCy - orig.height / 2,
              metaJson: patchItemMeta(orig.metaJson, { rotation: nextRot }),
            };
          })
        );
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        setIsInteractingItem(false);
        setRotatingAngleHud(null);
        if (latestDelta === 0) return;

        const beforeMap = new Map<
          string,
          { x: number; y: number; metaJson: string }
        >();
        const afterMap = new Map<
          string,
          { x: number; y: number; metaJson: string }
        >();
        for (const [id, orig] of origins.entries()) {
          const cur = itemsRef.current.find((it) => it.id === id);
          if (!cur) continue;
          beforeMap.set(id, { x: orig.x, y: orig.y, metaJson: orig.metaJson });
          afterMap.set(id, { x: cur.x, y: cur.y, metaJson: cur.metaJson });
          void updateMoodboardItem(id, {
            x: cur.x,
            y: cur.y,
            metaJson: cur.metaJson,
          }).catch(console.error);
        }

        const applyMap = (
          map: Map<string, { x: number; y: number; metaJson: string }>
        ) => {
          setItems((prev) =>
            prev.map((it) => {
              const s = map.get(it.id);
              return s ? { ...it, ...s } : it;
            })
          );
          for (const [id, s] of map.entries()) {
            void updateMoodboardItem(id, s).catch(console.error);
          }
        };

        history.push({
          label: `Rotate ${afterMap.size} items`,
          undo: () => applyMap(beforeMap),
          redo: () => applyMap(afterMap),
        });
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [effectiveTool, clientToCanvas, history]
  );

  // Quick rotate selected unlocked item(s) by a fixed step (e.g. +90° / -90°)
  const rotateSelectedBy = useCallback(
    (deltaDeg: number) => {
      const idSet = new Set(selectedIdsRef.current);
      const targets = itemsRef.current.filter(
        (it) => idSet.has(it.id) && !parseItemMeta(it.metaJson).locked
      );
      if (targets.length === 0) return;

      const beforeMap = new Map<
        string,
        { x: number; y: number; metaJson: string }
      >();
      const afterMap = new Map<
        string,
        { x: number; y: number; metaJson: string }
      >();

      if (targets.length === 1) {
        const it = targets[0];
        const curRot = parseItemMeta(it.metaJson).rotation ?? 0;
        const nextRot = normalizeDegrees(curRot + deltaDeg);
        beforeMap.set(it.id, { x: it.x, y: it.y, metaJson: it.metaJson });
        afterMap.set(it.id, {
          x: it.x,
          y: it.y,
          metaJson: patchItemMeta(it.metaJson, { rotation: nextRot }),
        });
      } else {
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const it of targets) {
          const b = getRotatedItemBounds(it);
          minX = Math.min(minX, b.minX);
          minY = Math.min(minY, b.minY);
          maxX = Math.max(maxX, b.maxX);
          maxY = Math.max(maxY, b.maxY);
        }
        const gcx = (minX + maxX) / 2;
        const gcy = (minY + maxY) / 2;
        const rad = (deltaDeg * Math.PI) / 180;
        const cosA = Math.cos(rad);
        const sinA = Math.sin(rad);

        for (const it of targets) {
          const curRot = parseItemMeta(it.metaJson).rotation ?? 0;
          const icx = it.x + it.width / 2;
          const icy = it.y + it.height / 2;
          const rx = icx - gcx;
          const ry = icy - gcy;
          const nx = gcx + rx * cosA - ry * sinA - it.width / 2;
          const ny = gcy + rx * sinA + ry * cosA - it.height / 2;
          const nextRot = normalizeDegrees(curRot + deltaDeg);
          beforeMap.set(it.id, { x: it.x, y: it.y, metaJson: it.metaJson });
          afterMap.set(it.id, {
            x: nx,
            y: ny,
            metaJson: patchItemMeta(it.metaJson, { rotation: nextRot }),
          });
        }
      }

      const applyMap = (
        map: Map<string, { x: number; y: number; metaJson: string }>
      ) => {
        setItems((prev) =>
          prev.map((it) => {
            const s = map.get(it.id);
            return s ? { ...it, ...s } : it;
          })
        );
        for (const [id, s] of map.entries()) {
          void updateMoodboardItem(id, s).catch(console.error);
        }
      };

      applyMap(afterMap);
      history.push({
        label: `Rotate ${deltaDeg > 0 ? "+" : ""}${deltaDeg}°`,
        undo: () => applyMap(beforeMap),
        redo: () => applyMap(afterMap),
      });
    },
    [history]
  );

  const resetRotationForItems = useCallback(
    (targetIds: string[]) => {
      const idSet = new Set(targetIds);
      const targets = itemsRef.current.filter(
        (it) =>
          idSet.has(it.id) &&
          !parseItemMeta(it.metaJson).locked &&
          Math.abs(parseItemMeta(it.metaJson).rotation ?? 0) > 0.01
      );
      if (targets.length === 0) return;

      const beforeMap = new Map<string, string>();
      const afterMap = new Map<string, string>();
      for (const it of targets) {
        beforeMap.set(it.id, it.metaJson);
        afterMap.set(it.id, patchItemMeta(it.metaJson, { rotation: 0 }));
      }

      const applyMeta = (map: Map<string, string>) => {
        setItems((prev) =>
          prev.map((it) => {
            const m = map.get(it.id);
            return m !== undefined ? { ...it, metaJson: m } : it;
          })
        );
        for (const [id, metaJson] of map.entries()) {
          void updateMoodboardItem(id, { metaJson }).catch(console.error);
        }
      };

      applyMeta(afterMap);
      history.push({
        label: "Reset rotation",
        undo: () => applyMeta(beforeMap),
        redo: () => applyMeta(afterMap),
      });
    },
    [history]
  );

  // Text / Note editing with Undo commit on blur
  const handleStartEdit = useCallback((itemId: string) => {
    const found = itemsRef.current.find((it) => it.id === itemId);
    if (!found) return;
    if (editOriginRef.current?.id !== itemId) {
      editOriginRef.current = {
        id: found.id,
        title: found.title,
        content: found.content,
      };
    }
    setEditingItemId(itemId);
  }, []);

  const handleEndEdit = useCallback(
    (itemId: string) => {
      setEditingItemId((cur) => (cur === itemId ? null : cur));
      const origin = editOriginRef.current;
      if (!origin || origin.id !== itemId) return;
      editOriginRef.current = null;

      const cur = itemsRef.current.find((it) => it.id === itemId);
      if (!cur) return;
      if (cur.title === origin.title && cur.content === origin.content) return;

      const before = { title: origin.title, content: origin.content };
      const after = { title: cur.title, content: cur.content };

      history.push({
        label: "Edit text",
        undo: () => {
          setItems((prev) =>
            prev.map((it) => (it.id === itemId ? { ...it, ...before } : it))
          );
          void updateMoodboardItem(itemId, before).catch(console.error);
        },
        redo: () => {
          setItems((prev) =>
            prev.map((it) => (it.id === itemId ? { ...it, ...after } : it))
          );
          void updateMoodboardItem(itemId, after).catch(console.error);
        },
      });
    },
    [history]
  );

  const handleItemTextChange = useCallback(
    (itemId: string, patch: { title?: string; content?: string }) => {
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
    },
    []
  );

  const handleAutoFitHeight = useCallback((itemId: string, height: number) => {
    setItems((prev) =>
      prev.map((it) => (it.id === itemId ? { ...it, height } : it))
    );
    void updateMoodboardItem(itemId, { height }).catch(console.error);
  }, []);

  // Context Menu handlers
  const handleCanvasContextMenu = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (suppressNextContextMenuRef.current) {
      e.preventDefault();
      suppressNextContextMenuRef.current = false;
      return;
    }
    if (effectiveTool !== "select") {
      e.preventDefault();
      setTool("select");
      return;
    }
    e.preventDefault();
    const world = clientToCanvas(e.clientX, e.clientY);
    setContextMenu({
      x: Math.min(e.clientX, window.innerWidth - 210),
      y: Math.min(e.clientY, window.innerHeight - 280),
      worldX: world.x,
      worldY: world.y,
      itemId: null,
    });
  };

  const handleItemContextMenu = useCallback(
    (item: MoodboardItem, e: ReactMouseEvent) => {
      if (suppressNextContextMenuRef.current) {
        e.preventDefault();
        suppressNextContextMenuRef.current = false;
        return;
      }
      if (!itemSelection.isSelected(item.id)) {
        itemSelection.selectOne(item.id);
      }
      const world = clientToCanvas(e.clientX, e.clientY);
      setContextMenu({
        x: Math.min(e.clientX, window.innerWidth - 210),
        y: Math.min(e.clientY, window.innerHeight - 280),
        worldX: world.x,
        worldY: world.y,
        itemId: item.id,
      });
    },
    [clientToCanvas, itemSelection]
  );

  // HTML5 drag & drop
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
        void createCanvasItem("link", {
          x: world.x - 200,
          y: world.y - 112,
          width: 400,
          height: 225,
          title: `YouTube (${ytId})`,
          content: trimmed,
        });
      } else if (isLikelyUrl(trimmed)) {
        void createCanvasItem("link", {
          x: world.x - 150,
          y: world.y - 56,
          content: trimmed,
        });
      } else {
        void createCanvasItem("text", {
          x: world.x - 110,
          y: world.y - 24,
          content: text,
          meta: { textColor, fontSize: textSize },
        });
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

  // Multi-selection group bounding frame
  const multiSelectBounds = useMemo(() => {
    if (selectedItems.length < 2) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let unlockedCount = 0;
    for (const it of selectedItems) {
      const b = getRotatedItemBounds(it);
      minX = Math.min(minX, b.minX);
      minY = Math.min(minY, b.minY);
      maxX = Math.max(maxX, b.maxX);
      maxY = Math.max(maxY, b.maxY);
      if (!parseItemMeta(it.metaJson).locked) unlockedCount += 1;
    }
    return {
      x: minX - 6,
      y: minY - 6,
      width: maxX - minX + 12,
      height: maxY - minY + 12,
      canResize: unlockedCount >= 2,
    };
  }, [selectedItems]);

  // =========================================================================
  // BOARDS LIST VIEW
  // =========================================================================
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
                      onClick={() =>
                        boardSelection.selectAll(boards.map((b) => b.id))
                      }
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
                        {isBoardSelected && (
                          <Check className="w-2.5 h-2.5 stroke-[2]" />
                        )}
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
                  <span className="text-[11.5px] font-light">
                    {t.moodboardNew}
                  </span>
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

  // =========================================================================
  // ACTIVE BOARD CANVAS VIEW
  // =========================================================================
  const gridSize = GRID_SNAP_STEP * zoom;

  const canvasCursor = isPanning
    ? "grabbing"
    : effectiveTool === "hand"
    ? "grab"
    : effectiveTool === "text"
    ? "text"
    : effectiveTool === "pen" ||
      effectiveTool === "marker" ||
      effectiveTool === "eraser" ||
      effectiveTool === "shape" ||
      effectiveTool === "note"
    ? "crosshair"
    : "default";

  // Live stroke SVG preview path in world coordinates
  const liveStrokeD = activeStroke
    ? buildSmoothSvgPath(activeStroke.points.map((p) => [p.x, p.y]))
    : "";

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

      {/* Minimal Top Bar */}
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

        {/* Right: Zoom + Fit + Delete Board */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center gap-0.5">
            <button
              onClick={() => adjustZoom(zoomRef.current / 1.2)}
              className="w-6 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
              title="Zoom out (Ctrl+-)"
            >
              <Minus className="w-3 h-3 stroke-[1.35]" />
            </button>
            <button
              onClick={() => adjustZoom(1)}
              className="h-7 px-1.5 rounded-[2px] font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer min-w-[42px] text-center"
              style={{ color: "var(--ink-secondary)" }}
              title="100% (Ctrl+0)"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              onClick={() => adjustZoom(zoomRef.current * 1.2)}
              className="w-6 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
              title="Zoom in (Ctrl++)"
            >
              <Plus className="w-3 h-3 stroke-[1.35]" />
            </button>
            <button
              onClick={resetView}
              className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
              title={`${t.moodboardResetView} (Shift+1)`}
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
        onPointerDownCapture={handleCanvasPointerDownCapture}
        onPointerDown={handleCanvasPointerDown}
        onContextMenu={handleCanvasContextMenu}
        onWheel={handleWheel}
        onDoubleClick={(e) => {
          if (effectiveTool !== "select") return;
          if (
            e.target !== canvasRef.current &&
            (e.target as HTMLElement).dataset.canvasBg !== "true"
          ) {
            return;
          }
          const world = clientToCanvas(e.clientX, e.clientY);
          void createCanvasItem(
            "text",
            {
              x: snapValue(world.x - 10, snapToGrid),
              y: snapValue(world.y - 16, snapToGrid),
              width: 240,
              height: Math.max(40, Math.round(textSize * 1.8)),
              content: "",
              meta: { textColor, fontSize: textSize },
            },
            { selectAfter: true, editAfter: true, historyLabel: "Add text" }
          );
        }}
        onDragOver={handleHtmlDragOver}
        onDragLeave={handleHtmlDragLeave}
        onDrop={handleHtmlDrop}
        className="flex-1 relative overflow-hidden"
        style={{
          cursor: canvasCursor,
          backgroundImage:
            "radial-gradient(circle, var(--rule-strong) 1px, transparent 1px)",
          backgroundSize: `${gridSize}px ${gridSize}px`,
          backgroundPosition: `${pan.x}px ${pan.y}px`,
        }}
      >
        {/* Empty canvas hint */}
        {items.length === 0 && !activeStroke && !activeShape && (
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
          {items.map((item) => (
            <MoodboardCanvasItem
              key={item.id}
              item={item}
              t={t}
              isSelected={itemSelection.isSelected(item.id)}
              isMultiSelected={selectedItems.length > 1}
              isEditing={editingItemId === item.id}
              activeTool={effectiveTool}
              isPanning={isPanning}
              isInteracting={isInteractingItem}
              zoom={zoom}
              onItemPointerDown={handleItemPointerDown}
              onStartResize={startItemResize}
              onStartRotate={startItemRotate}
              onResetRotate={(it) => resetRotationForItems([it.id])}
              onStartEdit={handleStartEdit}
              onEndEdit={handleEndEdit}
              onTextChange={handleItemTextChange}
              onAutoFitHeight={handleAutoFitHeight}
              onContextMenu={handleItemContextMenu}
            />
          ))}

          {/* Multi-selection combined group bounding box + 4-corner scale handles */}
          {multiSelectBounds && (
            <div
              className="pointer-events-none rounded-[2px]"
              style={{
                position: "absolute",
                left: multiSelectBounds.x,
                top: multiSelectBounds.y,
                width: multiSelectBounds.width,
                height: multiSelectBounds.height,
                border: `${1.25 / zoom}px dashed var(--accent)`,
                zIndex: 999990,
              }}
            >
              {multiSelectBounds.canResize &&
                effectiveTool === "select" &&
                (
                  [
                    {
                      corner: "nw" as ResizeCorner,
                      cursor: "nwse-resize",
                      pos: { top: -5.5 / zoom, left: -5.5 / zoom },
                    },
                    {
                      corner: "ne" as ResizeCorner,
                      cursor: "nesw-resize",
                      pos: { top: -5.5 / zoom, right: -5.5 / zoom },
                    },
                    {
                      corner: "sw" as ResizeCorner,
                      cursor: "nesw-resize",
                      pos: { bottom: -5.5 / zoom, left: -5.5 / zoom },
                    },
                    {
                      corner: "se" as ResizeCorner,
                      cursor: "nwse-resize",
                      pos: { bottom: -5.5 / zoom, right: -5.5 / zoom },
                    },
                  ]
                ).map(({ corner, cursor, pos }) => (
                  <div
                    key={corner}
                    onPointerDown={(e) => startGroupResize(corner, e)}
                    title="Scale selection (hold Shift to stretch freely)"
                    style={{
                      position: "absolute",
                      ...pos,
                      width: 11 / zoom,
                      height: 11 / zoom,
                      borderRadius: 2 / zoom,
                      backgroundColor: "var(--bg-elevated)",
                      border: `${1.75 / zoom}px solid var(--accent)`,
                      cursor,
                      pointerEvents: "auto",
                      boxShadow: "0 1px 4px rgba(0,0,0,0.22)",
                    }}
                  />
                ))}

              {/* Group Top-Center Rotate Handle */}
              {multiSelectBounds.canResize && effectiveTool === "select" && (
                <div
                  className="absolute left-1/2 -translate-x-1/2 flex flex-col items-center pointer-events-none"
                  style={{ bottom: "100%" }}
                >
                  <button
                    type="button"
                    onPointerDown={startGroupRotate}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      resetRotationForItems(selectedIdsRef.current);
                    }}
                    title="Rotate selection (Shift to snap 15° · Double-click to reset)"
                    className="rounded-full flex items-center justify-center cursor-grab active:cursor-grabbing shadow-md hover:scale-110 transition-transform"
                    style={{
                      width: 24 / zoom,
                      height: 24 / zoom,
                      border: `${1.5 / zoom}px solid var(--accent)`,
                      backgroundColor: "var(--bg-elevated)",
                      color: "var(--accent)",
                      pointerEvents: "auto",
                    }}
                  >
                    <RotateCw
                      style={{
                        width: 12 / zoom,
                        height: 12 / zoom,
                        strokeWidth: 1.8,
                      }}
                    />
                  </button>
                  <div
                    style={{
                      width: 1.25 / zoom,
                      height: 14 / zoom,
                      backgroundColor: "var(--accent)",
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {/* Marquee Drag-Select Rectangle */}
          {marqueeBox && (
            <div
              className="pointer-events-none rounded-[1px]"
              style={{
                position: "absolute",
                left: marqueeBox.x,
                top: marqueeBox.y,
                width: marqueeBox.width,
                height: marqueeBox.height,
                border: `${1.25 / zoom}px solid var(--accent)`,
                backgroundColor: "var(--accent-soft)",
                zIndex: 999995,
              }}
            />
          )}

          {/* Live Pen / Marker Stroke Preview */}
          {activeStroke && liveStrokeD && (
            <svg
              className="overflow-visible pointer-events-none"
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                width: 1,
                height: 1,
                zIndex: 999998,
              }}
            >
              <path
                d={liveStrokeD}
                fill="none"
                stroke={resolveStrokeColor(activeStroke.color)}
                strokeWidth={activeStroke.width}
                strokeOpacity={activeStroke.opacity}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}

          {/* Live Shape Preview */}
          {activeShape && (() => {
            const x = Math.min(activeShape.startX, activeShape.curX);
            const y = Math.min(activeShape.startY, activeShape.curY);
            const w = Math.max(2, Math.abs(activeShape.curX - activeShape.startX));
            const h = Math.max(2, Math.abs(activeShape.curY - activeShape.startY));
            const stroke = resolveStrokeColor(activeShape.color);
            const fill = activeShape.filled
              ? activeShape.color === "auto"
                ? "var(--accent)"
                : activeShape.color
              : "none";
            return (
              <svg
                className="overflow-visible pointer-events-none"
                style={{
                  position: "absolute",
                  left: x,
                  top: y,
                  width: w,
                  height: h,
                  zIndex: 999998,
                }}
                viewBox={`0 0 ${w} ${h}`}
              >
                {activeShape.kind === "rect" && (
                  <rect
                    x={0}
                    y={0}
                    width={w}
                    height={h}
                    rx={3}
                    stroke={stroke}
                    strokeWidth={activeShape.strokeWidth}
                    fill={fill}
                    fillOpacity={0.16}
                  />
                )}
                {activeShape.kind === "ellipse" && (
                  <ellipse
                    cx={w / 2}
                    cy={h / 2}
                    rx={w / 2}
                    ry={h / 2}
                    stroke={stroke}
                    strokeWidth={activeShape.strokeWidth}
                    fill={fill}
                    fillOpacity={0.16}
                  />
                )}
                {(activeShape.kind === "line" ||
                  activeShape.kind === "arrow") && (
                  <line
                    x1={activeShape.startX - x}
                    y1={activeShape.startY - y}
                    x2={activeShape.curX - x}
                    y2={activeShape.curY - y}
                    stroke={stroke}
                    strokeWidth={activeShape.strokeWidth}
                    strokeLinecap="round"
                  />
                )}
              </svg>
            );
          })()}
        </div>

        {/* Floating Bottom Toolbar */}
        <FloatingToolbar
          t={t}
          tool={effectiveTool}
          onSelectTool={(nextTool) => {
            setTool(nextTool);
            setEditingItemId(null);
          }}
          penColor={penColor}
          onPenColorChange={setPenColor}
          penSize={penSize}
          onPenSizeChange={setPenSize}
          markerColor={markerColor}
          onMarkerColorChange={setMarkerColor}
          markerSize={markerSize}
          onMarkerSizeChange={setMarkerSize}
          noteColor={noteColor}
          onNoteColorChange={(c) => {
            setNoteColor(c);
            setLastNoteColor(c);
          }}
          textColor={textColor}
          onTextColorChange={setTextColor}
          textSize={textSize}
          onTextSizeChange={setTextSize}
          shapeKind={shapeKind}
          onShapeKindChange={setShapeKind}
          shapeColor={shapeColor}
          onShapeColorChange={setShapeColor}
          shapeFilled={shapeFilled}
          onShapeFilledChange={setShapeFilled}
          shapeStrokeWidth={shapeStrokeWidth}
          onShapeStrokeWidthChange={setShapeStrokeWidth}
          selectedItems={selectedItems}
          onPatchSelectedMeta={(patch) => patchSelectedMeta(patch)}
          onDuplicateSelected={() => void duplicateItems(selectedItems, 28, 28)}
          onDeleteSelected={() => void deleteItemsToAshtray(selectedIdsRef.current)}
          onBringToFront={() => reorderSelectedZ("front")}
          onSendToBack={() => reorderSelectedZ("back")}
          onToggleLockSelected={toggleLockSelected}
          onRotateSelectedBy={rotateSelectedBy}
          onResetRotationSelected={() =>
            resetRotationForItems(selectedIdsRef.current)
          }
          onAlignSelected={alignSelected}
          canUndo={history.canUndo}
          canRedo={history.canRedo}
          undoLabel={history.undoLabel}
          redoLabel={history.redoLabel}
          onUndo={() => void history.undo()}
          onRedo={() => void history.redo()}
          snapToGrid={snapToGrid}
          onToggleSnapToGrid={() => setSnapToGrid((prev) => !prev)}
          onUpload={() => void handleUploadClick()}
        />

        {/* Right-Click Canvas / Item Context Menu */}
        {contextMenu && (
          <div
            data-mb-ui="true"
            onPointerDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            className="fixed z-50 w-[204px] border rounded-[3px] py-1.5 backdrop-blur-xl shadow-xl"
            style={{
              left: contextMenu.x,
              top: contextMenu.y,
              backgroundColor: "var(--bg-glass)",
              borderColor: "var(--rule-strong)",
            }}
          >
            {contextMenu.itemId ? (
              <>
                <ContextMenuItem
                  label={t.moodboardDuplicate}
                  shortcut="ctrl+d"
                  onClick={() => {
                    setContextMenu(null);
                    void duplicateItems(selectedItems, 28, 28);
                  }}
                />
                <ContextMenuItem
                  label={t.ctxCopy}
                  shortcut="ctrl+c"
                  onClick={() => {
                    setContextMenu(null);
                    handleCopySelected();
                  }}
                />
                <div
                  className="my-1 mx-2 border-t"
                  style={{ borderColor: "var(--rule)" }}
                />
                <ContextMenuItem
                  label={t.moodboardBringFront}
                  shortcut="]"
                  onClick={() => {
                    setContextMenu(null);
                    reorderSelectedZ("front");
                  }}
                />
                <ContextMenuItem
                  label={t.moodboardSendBack}
                  shortcut="["
                  onClick={() => {
                    setContextMenu(null);
                    reorderSelectedZ("back");
                  }}
                />
                <ContextMenuItem
                  label={
                    selectedItems.every((it) =>
                      Boolean(parseItemMeta(it.metaJson).locked)
                    )
                      ? t.moodboardUnlock
                      : t.moodboardLock
                  }
                  shortcut="ctrl+l"
                  onClick={() => {
                    setContextMenu(null);
                    toggleLockSelected();
                  }}
                />
                <div
                  className="my-1 mx-2 border-t"
                  style={{ borderColor: "var(--rule)" }}
                />
                <ContextMenuItem
                  label={t.moodboardDeleteItems}
                  shortcut="del"
                  accent
                  onClick={() => {
                    setContextMenu(null);
                    void deleteItemsToAshtray(selectedIdsRef.current);
                  }}
                />
              </>
            ) : (
              <>
                <ContextMenuItem
                  label={t.moodboardAddText}
                  shortcut="t"
                  onClick={() => {
                    const { worldX, worldY } = contextMenu;
                    setContextMenu(null);
                    void createCanvasItem(
                      "text",
                      {
                        x: snapValue(worldX, snapToGrid),
                        y: snapValue(worldY, snapToGrid),
                        width: 240,
                        height: Math.max(40, Math.round(textSize * 1.8)),
                        content: "",
                        meta: { textColor, fontSize: textSize },
                      },
                      { selectAfter: true, editAfter: true }
                    );
                  }}
                />
                <ContextMenuItem
                  label={t.moodboardAddNote}
                  shortcut="n"
                  onClick={() => {
                    const { worldX, worldY } = contextMenu;
                    setContextMenu(null);
                    void createCanvasItem("note", {
                      x: snapValue(worldX - 120, snapToGrid),
                      y: snapValue(worldY - 90, snapToGrid),
                      width: 240,
                      height: 180,
                      meta: { noteColor },
                    });
                  }}
                />
                {internalClipboardRef.current &&
                  internalClipboardRef.current.items.length > 0 && (
                    <ContextMenuItem
                      label={t.ctxPaste}
                      shortcut="ctrl+v"
                      onClick={() => {
                        setContextMenu(null);
                        if (internalClipboardRef.current) {
                          internalClipboardRef.current.pasteCount += 1;
                          const off =
                            28 * internalClipboardRef.current.pasteCount;
                          void duplicateItems(
                            internalClipboardRef.current.items,
                            off,
                            off
                          );
                        }
                      }}
                    />
                  )}
                <div
                  className="my-1 mx-2 border-t"
                  style={{ borderColor: "var(--rule)" }}
                />
                <ContextMenuItem
                  label={t.moodboardSelectAll}
                  shortcut="ctrl+a"
                  onClick={() => {
                    setContextMenu(null);
                    handleSelectAll();
                  }}
                />
                <ContextMenuItem
                  label={t.moodboardResetView}
                  shortcut="shift+1"
                  onClick={() => {
                    setContextMenu(null);
                    resetView();
                  }}
                />
                <div
                  className="my-1 mx-2 border-t"
                  style={{ borderColor: "var(--rule)" }}
                />
                <ContextMenuItem
                  label={t.moodboardUndo}
                  shortcut="ctrl+z"
                  disabled={!history.canUndo}
                  onClick={() => {
                    setContextMenu(null);
                    void history.undo();
                  }}
                />
                <ContextMenuItem
                  label={t.moodboardRedo}
                  shortcut="ctrl+y"
                  disabled={!history.canRedo}
                  onClick={() => {
                    setContextMenu(null);
                    void history.redo();
                  }}
                />
              </>
            )}
          </div>
        )}

        {/* Live Rotation Degree HUD */}
        {rotatingAngleHud && (
          <div
            className="fixed z-50 px-2 py-0.5 rounded-[4px] border font-mono-tech text-[11px] pointer-events-none shadow-md"
            style={{
              left: rotatingAngleHud.x + 16,
              top: rotatingAngleHud.y - 12,
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--accent)",
              color: "var(--ink-primary)",
            }}
          >
            {rotatingAngleHud.deg}°
          </div>
        )}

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

function ContextMenuItem({
  label,
  shortcut,
  accent = false,
  disabled = false,
  onClick,
}: {
  label: string;
  shortcut?: string;
  accent?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`w-full px-3 py-1.5 flex items-center justify-between text-left text-[12px] font-light transition-colors duration-75 ${
        disabled
          ? "opacity-35 cursor-not-allowed"
          : "hover:bg-[var(--bg-hover)] cursor-pointer"
      }`}
      style={{ color: accent ? "var(--accent)" : "var(--ink-primary)" }}
    >
      <span className="truncate">{label}</span>
      {shortcut && (
        <span
          className="font-mono-tech text-[9.5px] ml-2 shrink-0"
          style={{ color: "var(--ink-faint)" }}
        >
          {shortcut}
        </span>
      )}
    </button>
  );
}
