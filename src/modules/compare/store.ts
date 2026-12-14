import type { WorkspaceItem } from "../../core/types";

interface CompareStoreState {
  leftItem: WorkspaceItem | null;
  rightItem: WorkspaceItem | null;
  version: number;
}

let state: CompareStoreState = {
  leftItem: null,
  rightItem: null,
  version: 0,
};

const listeners = new Set<() => void>();

function emit() {
  state = { ...state, version: state.version + 1 };
  listeners.forEach((fn) => fn());
}

export function subscribeCompare(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getCompareState(): CompareStoreState {
  return state;
}

export function setCompareItems(left: WorkspaceItem | null, right: WorkspaceItem | null): void {
  state = { ...state, leftItem: left, rightItem: right };
  emit();
}

export function setCompareSlot(side: "left" | "right", item: WorkspaceItem | null): void {
  state = side === "left" ? { ...state, leftItem: item } : { ...state, rightItem: item };
  emit();
}
