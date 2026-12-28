import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import type { Dictionary, Locale } from "../../core/i18n";
import { getSubLabel } from "../../core/i18n";
import { isTauriRuntime } from "../../core/ipc";
import type { MoodboardEntry, MoodboardItem } from "../../core/types";
import { useMultiSelect } from "../../core/hooks/useMultiSelect";
import { ZineEmptyArt } from "../../core/components/ZineArt";
import { getLastNoteColor, setLastNoteColor } from "../notes/colors";
import { extractYoutubeVideoId } from "../../core/youtubeUtils";
import { listMoodboardItems } from "./api";
import {
  computeMultiSelectBounds,
  getCanvasCursor,
  isLikelyUrl,
  snapValue,
  type CanvasContextMenuState,
} from "./canvasHelpers";
import { FloatingToolbar } from "./FloatingToolbar";
import { MoodboardCanvasItem } from "./MoodboardCanvasItem";
import { BoardsListView } from "./components/BoardsListView";
import { CanvasTopBar } from "./components/CanvasTopBar";
import { GroupSelectionOverlay } from "./components/GroupSelectionOverlay";
import { LiveDrawingOverlay } from "./components/LiveDrawingOverlay";
import { MoodboardContextMenu } from "./components/MoodboardContextMenu";
import { useCanvasItemActions } from "./hooks/useCanvasItemActions";
import { useCanvasPointerTools } from "./hooks/useCanvasPointerTools";
import { useCanvasTransforms } from "./hooks/useCanvasTransforms";
import { useCanvasViewport } from "./hooks/useCanvasViewport";
import { useMoodboardShortcuts } from "./hooks/useMoodboardShortcuts";
import {
  GRID_SNAP_STEP,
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
  const [tool, setTool] = useState<MoodboardTool>("select");
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [snapToGrid, setSnapToGrid] = useState(false);

  const [penColor, setPenColor] = useState("auto");
  const [penSize, setPenSize] = useState(4);
  const [markerColor, setMarkerColor] = useState("#e5a93c");
  const [markerSize, setMarkerSize] = useState(18);
  const [noteColor, setNoteColor] = useState<string>(() => getLastNoteColor());
  const [textColor, setTextColor] = useState("auto");
  const [textSize, setTextSize] = useState(20);
  const [shapeKind, setShapeKind] = useState<ShapeKind>("rect");
  const [shapeColor, setShapeColor] = useState("auto");
  const [shapeFilled, setShapeFilled] = useState(false);
  const [shapeStrokeWidth, setShapeStrokeWidth] = useState(2.5);

  const [isDragOver, setIsDragOver] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<CanvasContextMenuState | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [confirmDeleteBoard, setConfirmDeleteBoard] = useState(false);

  const itemSelection = useMultiSelect<string>();
  const history = useMoodboardHistory();
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const itemsRef = useRef(items);
  const selectedIdsRef = useRef<string[]>(itemSelection.selectedKeys);
  itemsRef.current = items;
  selectedIdsRef.current = itemSelection.selectedKeys;

  const dismissContextMenu = useCallback(() => setContextMenu(null), []);
  const effectiveTool: MoodboardTool = spaceHeld ? "hand" : tool;
  const subLabel = getSubLabel("moodboardTitle", locale, bilingual) ?? "";
  const selectedItems = useMemo(
    () => items.filter((it) => itemSelection.selectedSet.has(it.id)),
    [items, itemSelection.selectedSet]
  );

  const viewport = useCanvasViewport({
    board,
    canvasRef,
    itemsRef,
    onDismissContextMenu: dismissContextMenu,
  });

  const actions = useCanvasItemActions({
    board,
    itemsRef,
    setItems,
    selectedIdsRef,
    itemSelection,
    editingItemId,
    setEditingItemId,
    setTool,
    setNoteColor,
    history,
    viewportCenter: viewport.viewportCenter,
    fileInputRef,
    onItemsChanged,
  });

  const transforms = useCanvasTransforms({
    effectiveTool,
    snapToGrid,
    editingItemId,
    setEditingItemId,
    itemsRef,
    setItems,
    selectedIdsRef,
    itemSelection,
    zoomRef: viewport.zoomRef,
    clientToCanvas: viewport.clientToCanvas,
    onDismissContextMenu: dismissContextMenu,
    history,
  });

  const pointerTools = useCanvasPointerTools({
    canvasRef,
    effectiveTool,
    setTool,
    snapToGrid,
    penColor,
    penSize,
    markerColor,
    markerSize,
    noteColor,
    textColor,
    textSize,
    shapeKind,
    shapeColor,
    shapeFilled,
    shapeStrokeWidth,
    itemsRef,
    setItems,
    selectedIdsRef,
    itemSelection,
    zoomRef: viewport.zoomRef,
    clientToCanvas: viewport.clientToCanvas,
    startPanDrag: viewport.startPanDrag,
    setEditingItemId,
    onDismissContextMenu: dismissContextMenu,
    createCanvasItem: actions.createCanvasItem,
    restoreVectorOrTextItem: actions.restoreVectorOrTextItem,
    removeItemPermanent: actions.removeItemPermanent,
    onItemsChanged,
    history,
  });

  useMoodboardShortcuts({
    board,
    isActive,
    tool,
    setTool,
    setSpaceHeld,
    setSnapToGrid,
    setIsDragOver,
    itemsRef,
    setItems,
    selectedIdsRef,
    itemSelection,
    zoomRef: viewport.zoomRef,
    textColor,
    textSize,
    internalClipboardRef: actions.internalClipboardRef,
    clientToCanvas: viewport.clientToCanvas,
    viewportCenter: viewport.viewportCenter,
    addFilePathsAt: actions.addFilePathsAt,
    addBrowserFilesAt: actions.addBrowserFilesAt,
    createCanvasItem: actions.createCanvasItem,
    duplicateItems: actions.duplicateItems,
    deleteItemsToAshtray: actions.deleteItemsToAshtray,
    handleSelectAll: actions.handleSelectAll,
    handleCopySelected: actions.handleCopySelected,
    toggleLockSelected: actions.toggleLockSelected,
    adjustZoom: viewport.adjustZoom,
    fitItemsInView: viewport.fitItemsInView,
    reorderSelectedZ: actions.reorderSelectedZ,
    onDismissContextMenu: dismissContextMenu,
    history,
  });

  // Prune stale selection IDs
  useEffect(() => {
    const valid = new Set(items.map((it) => it.id));
    if (itemSelection.selectedKeys.some((id) => !valid.has(id))) {
      itemSelection.setSelection(itemSelection.selectedKeys.filter((id) => valid.has(id)));
    }
  }, [items, itemSelection]);

  // Load items and viewport on board change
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
      viewport.setPan({ x: 0, y: 0 });
      viewport.setZoom(1);
      return;
    }

    viewport.setPan({ x: board.panX || 0, y: board.panY || 0 });
    viewport.setZoom(board.zoom || 1);
    setTitleDraft(board.name);

    let cancelled = false;
    async function load() {
      if (!board || !isTauriRuntime()) { setItems([]); return; }
      try {
        const loaded = await listMoodboardItems(board.id);
        if (!cancelled) setItems(loaded);
      } catch (err) { console.error("Failed to load moodboard items:", err); }
    }
    void load();
    return () => { cancelled = true; };
  }, [board?.id]);

  // Dismiss context menu on outside click
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [contextMenu]);

  const handleCanvasContextMenu = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (viewport.suppressNextContextMenuRef.current) {
      e.preventDefault();
      viewport.suppressNextContextMenuRef.current = false;
      return;
    }
    if (effectiveTool !== "select") { e.preventDefault(); setTool("select"); return; }
    e.preventDefault();
    const world = viewport.clientToCanvas(e.clientX, e.clientY);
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
      if (viewport.suppressNextContextMenuRef.current) {
        e.preventDefault();
        viewport.suppressNextContextMenuRef.current = false;
        return;
      }
      if (!itemSelection.isSelected(item.id)) itemSelection.selectOne(item.id);
      const world = viewport.clientToCanvas(e.clientX, e.clientY);
      setContextMenu({
        x: Math.min(e.clientX, window.innerWidth - 210),
        y: Math.min(e.clientY, window.innerHeight - 280),
        worldX: world.x,
        worldY: world.y,
        itemId: item.id,
      });
    },
    [itemSelection, viewport]
  );

  const handleHtmlDrop = (e: ReactDragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const world = viewport.clientToCanvas(e.clientX, e.clientY);
    const droppedFiles = Array.from(e.dataTransfer.files ?? []);
    if (droppedFiles.length > 0 && !isTauriRuntime()) {
      void actions.addBrowserFilesAt(droppedFiles, world.x - 140, world.y - 100);
      return;
    }
    const text = e.dataTransfer.getData("text/plain");
    if (text && text.trim()) {
      const trimmed = text.trim();
      const ytId = extractYoutubeVideoId(trimmed);
      if (ytId) void actions.createCanvasItem("link", { x: world.x - 200, y: world.y - 112, width: 400, height: 225, title: `YouTube (${ytId})`, content: trimmed });
      else if (isLikelyUrl(trimmed)) void actions.createCanvasItem("link", { x: world.x - 150, y: world.y - 56, content: trimmed });
      else void actions.createCanvasItem("text", { x: world.x - 110, y: world.y - 24, content: text, meta: { textColor, fontSize: textSize } });
    }
  };

  const commitTitleRename = () => {
    setEditingTitle(false);
    if (!board) return;
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== board.name) void onRenameBoard(board.id, trimmed);
    else setTitleDraft(board.name);
  };

  const multiSelectBounds = useMemo(() => computeMultiSelectBounds(selectedItems), [selectedItems]);

  if (!board) {
    return (
      <BoardsListView
        t={t}
        bilingual={bilingual}
        subLabel={subLabel}
        boards={boards}
        onSelectBoard={onSelectBoard}
        onCreateBoard={onCreateBoard}
        onRenameBoard={onRenameBoard}
        onDeleteBoard={onDeleteBoard}
      />
    );
  }

  const gridSize = GRID_SNAP_STEP * viewport.zoom;
  const canvasCursor = getCanvasCursor(viewport.isPanning, effectiveTool);

  return (
    <section className="flex-1 flex flex-col min-w-0 relative select-none" style={{ backgroundColor: "var(--bg-canvas)" }}>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length > 0) {
            const center = viewport.viewportCenter();
            void actions.addBrowserFilesAt(files, center.x - 140, center.y - 100);
          }
          e.target.value = "";
        }}
      />

      <CanvasTopBar
        t={t}
        board={board}
        subLabel={subLabel}
        itemCount={items.length}
        zoom={viewport.zoom}
        editingTitle={editingTitle}
        titleDraft={titleDraft}
        confirmDeleteBoard={confirmDeleteBoard}
        onBackToList={onBackToList}
        onStartEditTitle={() => { setTitleDraft(board.name); setEditingTitle(true); }}
        onTitleDraftChange={setTitleDraft}
        onCommitTitleRename={commitTitleRename}
        onCancelTitleRename={() => { setTitleDraft(board.name); setEditingTitle(false); }}
        onZoomOut={() => viewport.adjustZoom(viewport.zoomRef.current / 1.2)}
        onZoomReset100={() => viewport.adjustZoom(1)}
        onZoomIn={() => viewport.adjustZoom(viewport.zoomRef.current * 1.2)}
        onResetView={viewport.resetView}
        onRequestDeleteBoard={() => setConfirmDeleteBoard(true)}
        onCancelDeleteBoard={() => setConfirmDeleteBoard(false)}
        onConfirmDeleteBoard={() => { setConfirmDeleteBoard(false); void onDeleteBoard(board.id); }}
      />

      <div
        ref={canvasRef}
        data-canvas-bg="true"
        onPointerDownCapture={viewport.handleCanvasPointerDownCapture}
        onPointerDown={pointerTools.handleCanvasPointerDown}
        onContextMenu={handleCanvasContextMenu}
        onWheel={viewport.handleWheel}
        onDoubleClick={(e) => {
          if (effectiveTool !== "select") return;
          if (e.target !== canvasRef.current && (e.target as HTMLElement).dataset.canvasBg !== "true") return;
          const world = viewport.clientToCanvas(e.clientX, e.clientY);
          void actions.createCanvasItem(
            "text",
            { x: snapValue(world.x - 10, snapToGrid), y: snapValue(world.y - 16, snapToGrid), width: 240, height: Math.max(40, Math.round(textSize * 1.8)), content: "", meta: { textColor, fontSize: textSize } },
            { selectAfter: true, editAfter: true, historyLabel: "Add text" }
          );
        }}
        onDragOver={(e) => { e.preventDefault(); if (!isDragOver) setIsDragOver(true); }}
        onDragLeave={(e) => { if (e.currentTarget === e.target) setIsDragOver(false); }}
        onDrop={handleHtmlDrop}
        className="flex-1 relative overflow-hidden"
        style={{
          cursor: canvasCursor,
          backgroundImage: "radial-gradient(circle, var(--rule-strong) 1px, transparent 1px)",
          backgroundSize: `${gridSize}px ${gridSize}px`,
          backgroundPosition: `${viewport.pan.x}px ${viewport.pan.y}px`,
        }}
      >
        {items.length === 0 && !pointerTools.activeStroke && !pointerTools.activeShape && (
          <div data-canvas-bg="true" className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-8 text-center">
            <ZineEmptyArt variant="moodboard" title={t.moodboardEmptyCanvas} bilingual={bilingual} compact />
          </div>
        )}

        <div
          style={{
            transform: `translate(${viewport.pan.x}px, ${viewport.pan.y}px) scale(${viewport.zoom})`,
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
              isPanning={viewport.isPanning}
              isInteracting={transforms.isInteractingItem}
              zoom={viewport.zoom}
              onItemPointerDown={transforms.handleItemPointerDown}
              onStartResize={transforms.startItemResize}
              onStartRotate={transforms.startItemRotate}
              onResetRotate={(it) => transforms.resetRotationForItems([it.id])}
              onStartEdit={actions.handleStartEdit}
              onEndEdit={actions.handleEndEdit}
              onTextChange={actions.handleItemTextChange}
              onAutoFitHeight={actions.handleAutoFitHeight}
              onContextMenu={handleItemContextMenu}
            />
          ))}

          {multiSelectBounds && (
            <GroupSelectionOverlay
              bounds={multiSelectBounds}
              zoom={viewport.zoom}
              effectiveTool={effectiveTool}
              onStartGroupResize={transforms.startGroupResize}
              onStartGroupRotate={transforms.startGroupRotate}
              onResetGroupRotation={() => transforms.resetRotationForItems(selectedIdsRef.current)}
            />
          )}

          <LiveDrawingOverlay
            zoom={viewport.zoom}
            marqueeBox={pointerTools.marqueeBox}
            activeStroke={pointerTools.activeStroke}
            activeShape={pointerTools.activeShape}
          />
        </div>

        <FloatingToolbar
          t={t}
          tool={effectiveTool}
          onSelectTool={(nextTool) => { setTool(nextTool); setEditingItemId(null); }}
          penColor={penColor}
          onPenColorChange={setPenColor}
          penSize={penSize}
          onPenSizeChange={setPenSize}
          markerColor={markerColor}
          onMarkerColorChange={setMarkerColor}
          markerSize={markerSize}
          onMarkerSizeChange={setMarkerSize}
          noteColor={noteColor}
          onNoteColorChange={(c) => { setNoteColor(c); setLastNoteColor(c); }}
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
          onPatchSelectedMeta={(patch) => actions.patchSelectedMeta(patch)}
          onDuplicateSelected={() => void actions.duplicateItems(selectedItems, 28, 28)}
          onDeleteSelected={() => void actions.deleteItemsToAshtray(selectedIdsRef.current)}
          onBringToFront={() => actions.reorderSelectedZ("front")}
          onSendToBack={() => actions.reorderSelectedZ("back")}
          onToggleLockSelected={actions.toggleLockSelected}
          onRotateSelectedBy={transforms.rotateSelectedBy}
          onResetRotationSelected={() => transforms.resetRotationForItems(selectedIdsRef.current)}
          onAlignSelected={actions.alignSelected}
          canUndo={history.canUndo}
          canRedo={history.canRedo}
          undoLabel={history.undoLabel}
          redoLabel={history.redoLabel}
          onUndo={() => void history.undo()}
          onRedo={() => void history.redo()}
          snapToGrid={snapToGrid}
          onToggleSnapToGrid={() => setSnapToGrid((prev) => !prev)}
          onUpload={() => void actions.handleUploadClick()}
        />

        {contextMenu && (
          <MoodboardContextMenu
            t={t}
            contextMenu={contextMenu}
            selectedItems={selectedItems}
            hasClipboardItems={Boolean(actions.internalClipboardRef.current?.items.length)}
            canUndo={history.canUndo}
            canRedo={history.canRedo}
            onClose={dismissContextMenu}
            onDuplicate={() => void actions.duplicateItems(selectedItems, 28, 28)}
            onCopy={actions.handleCopySelected}
            onPaste={() => {
              const clip = actions.internalClipboardRef.current;
              if (clip) {
                clip.pasteCount += 1;
                const off = 28 * clip.pasteCount;
                void actions.duplicateItems(clip.items, off, off);
              }
            }}
            onBringFront={() => actions.reorderSelectedZ("front")}
            onSendBack={() => actions.reorderSelectedZ("back")}
            onToggleLock={actions.toggleLockSelected}
            onDelete={() => void actions.deleteItemsToAshtray(selectedIdsRef.current)}
            onAddText={(worldX, worldY) =>
              void actions.createCanvasItem(
                "text",
                { x: snapValue(worldX, snapToGrid), y: snapValue(worldY, snapToGrid), width: 240, height: Math.max(40, Math.round(textSize * 1.8)), content: "", meta: { textColor, fontSize: textSize } },
                { selectAfter: true, editAfter: true }
              )
            }
            onAddNote={(worldX, worldY) =>
              void actions.createCanvasItem("note", { x: snapValue(worldX - 120, snapToGrid), y: snapValue(worldY - 90, snapToGrid), width: 240, height: 180, meta: { noteColor } })
            }
            onSelectAll={actions.handleSelectAll}
            onResetView={viewport.resetView}
            onUndo={() => void history.undo()}
            onRedo={() => void history.redo()}
          />
        )}

        {transforms.rotatingAngleHud && (
          <div
            className="fixed z-50 px-2 py-0.5 rounded-[4px] border font-mono-tech text-[11px] pointer-events-none shadow-md"
            style={{
              left: transforms.rotatingAngleHud.x + 16,
              top: transforms.rotatingAngleHud.y - 12,
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--accent)",
              color: "var(--ink-primary)",
            }}
          >
            {transforms.rotatingAngleHud.deg}°
          </div>
        )}

        {isDragOver && (
          <div
            className="absolute inset-3 rounded-[3px] border-2 border-dashed flex items-center justify-center pointer-events-none z-30"
            style={{ borderColor: "var(--accent)", backgroundColor: "var(--accent-soft)" }}
          >
            <span
              className="font-mono-tech text-[11px] tracking-[0.2em] uppercase px-3 py-1.5 rounded-[2px]"
              style={{ backgroundColor: "var(--bg-elevated)", color: "var(--accent)" }}
            >
              {t.moodboardDropHint}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
