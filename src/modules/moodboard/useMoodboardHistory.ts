import { useCallback, useRef, useState } from "react";

export interface MoodboardHistoryCommand {
  label: string;
  undo: () => Promise<void> | void;
  redo: () => Promise<void> | void;
}

const MAX_HISTORY = 100;

export function useMoodboardHistory() {
  const pastRef = useRef<MoodboardHistoryCommand[]>([]);
  const futureRef = useRef<MoodboardHistoryCommand[]>([]);
  const busyRef = useRef(false);
  const [, bump] = useState(0);

  const notify = useCallback(() => {
    bump((n) => n + 1);
  }, []);

  const push = useCallback(
    (cmd: MoodboardHistoryCommand) => {
      pastRef.current = [...pastRef.current.slice(-(MAX_HISTORY - 1)), cmd];
      futureRef.current = [];
      notify();
    },
    [notify]
  );

  const undo = useCallback(async () => {
    if (busyRef.current || pastRef.current.length === 0) return;
    const cmd = pastRef.current[pastRef.current.length - 1];
    pastRef.current = pastRef.current.slice(0, -1);
    busyRef.current = true;
    notify();
    try {
      await cmd.undo();
      futureRef.current = [...futureRef.current, cmd];
    } catch (err) {
      console.error("Moodboard undo failed:", err);
      pastRef.current = [...pastRef.current, cmd];
    } finally {
      busyRef.current = false;
      notify();
    }
  }, [notify]);

  const redo = useCallback(async () => {
    if (busyRef.current || futureRef.current.length === 0) return;
    const cmd = futureRef.current[futureRef.current.length - 1];
    futureRef.current = futureRef.current.slice(0, -1);
    busyRef.current = true;
    notify();
    try {
      await cmd.redo();
      pastRef.current = [...pastRef.current, cmd];
    } catch (err) {
      console.error("Moodboard redo failed:", err);
      futureRef.current = [...futureRef.current, cmd];
    } finally {
      busyRef.current = false;
      notify();
    }
  }, [notify]);

  const clear = useCallback(() => {
    pastRef.current = [];
    futureRef.current = [];
    busyRef.current = false;
    notify();
  }, [notify]);

  return {
    push,
    undo,
    redo,
    clear,
    canUndo: pastRef.current.length > 0,
    canRedo: futureRef.current.length > 0,
    undoLabel: pastRef.current[pastRef.current.length - 1]?.label ?? null,
    redoLabel: futureRef.current[futureRef.current.length - 1]?.label ?? null,
  };
}
