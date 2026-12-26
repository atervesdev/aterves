export interface StickyNotePayload {
  noteId?: string;
  title?: string;
  content?: string;
  colorId?: string;
  pinned?: boolean;
}

export interface StickyNoteInstance {
  instanceId: string;
  noteId?: string;
  initialTitle: string;
  initialContent: string;
  initialColorId?: string;
  initialPinned?: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: number;
}

type Listener = (notes: StickyNoteInstance[]) => void;

const DEFAULT_W = 320;
const DEFAULT_H = 340;
const CASCADE_X = 38;
const CASCADE_Y = 34;

let instances: StickyNoteInstance[] = [];
let nextZ = 50;
let seq = 0;
const listeners = new Set<Listener>();

function emit() {
  const snap = [...instances];
  for (const fn of listeners) {
    fn(snap);
  }
}

function clampPosition(x: number, y: number, w: number, h: number) {
  const maxX = Math.max(12, window.innerWidth - w - 12);
  const maxY = Math.max(36, window.innerHeight - h - 12);
  return {
    x: Math.max(12, Math.min(maxX, x)),
    y: Math.max(36, Math.min(maxY, y)),
  };
}

function computeNextSpawnPosition(w: number, h: number): { x: number; y: number } {
  const centerX = Math.round((window.innerWidth - w) / 2);
  const centerY = Math.round((window.innerHeight - h) / 2);

  if (instances.length === 0) {
    return clampPosition(centerX, centerY, w, h);
  }

  // Cascade close to the most recently spawned sticky note without stacking directly on top
  const anchor = instances[instances.length - 1];
  let nextX = anchor.x + CASCADE_X;
  let nextY = anchor.y + CASCADE_Y;

  const maxX = window.innerWidth - w - 16;
  const maxY = window.innerHeight - h - 16;

  // If cascading would hit the right/bottom edge, wrap back near center-left with a slight offset
  if (nextX > maxX || nextY > maxY) {
    const slot = instances.length % 5;
    nextX = centerX - 80 + slot * CASCADE_X;
    nextY = centerY - 60 + slot * CASCADE_Y;
  }

  return clampPosition(nextX, nextY, w, h);
}

export function spawnStickyNote(payload?: StickyNotePayload): string {
  // If this note is already detached in a floating window, focus it instead of duplicating.
  if (payload?.noteId) {
    const existing = instances.find((n) => n.noteId === payload.noteId);
    if (existing) {
      bringStickyNoteToFront(existing.instanceId);
      return existing.instanceId;
    }
  }

  seq += 1;
  nextZ += 1;
  const id = `sticky-${Date.now().toString(36)}-${seq}`;
  const pos = computeNextSpawnPosition(DEFAULT_W, DEFAULT_H);

  instances = [
    ...instances,
    {
      instanceId: id,
      noteId: payload?.noteId,
      initialTitle: payload?.title ?? "",
      initialContent: payload?.content ?? "",
      initialColorId: payload?.colorId,
      initialPinned: payload?.pinned,
      x: pos.x,
      y: pos.y,
      w: DEFAULT_W,
      h: DEFAULT_H,
      zIndex: nextZ,
    },
  ];
  emit();
  return id;
}

export function closeStickyNote(instanceId: string): void {
  const next = instances.filter((n) => n.instanceId !== instanceId);
  if (next.length === instances.length) return;
  instances = next;
  emit();
}

export function bringStickyNoteToFront(instanceId: string): void {
  const target = instances.find((n) => n.instanceId === instanceId);
  if (!target) return;
  const maxZ = instances.reduce((m, n) => Math.max(m, n.zIndex), 0);
  if (target.zIndex === maxZ && instances.length > 1) return;
  nextZ += 1;
  instances = instances.map((n) =>
    n.instanceId === instanceId ? { ...n, zIndex: nextZ } : n
  );
  emit();
}

export function updateStickyNoteBounds(
  instanceId: string,
  patch: Partial<Pick<StickyNoteInstance, "x" | "y" | "w" | "h">>
): void {
  instances = instances.map((n) =>
    n.instanceId === instanceId ? { ...n, ...patch } : n
  );
  emit();
}

export function getStickyNotes(): StickyNoteInstance[] {
  return instances;
}

export function subscribeStickyNotes(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
