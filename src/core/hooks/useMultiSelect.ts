import { useCallback, useMemo, useState } from "react";

export interface MultiSelectClickEvent {
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

export interface MultiSelectController<K extends string = string> {
  selectedKeys: K[];
  selectedSet: Set<K>;
  anchorKey: K | null;
  focusKey: K | null;
  count: number;
  isSelected: (key: K) => boolean;
  selectOne: (key: K) => void;
  toggleKey: (key: K) => void;
  handleItemClick: (key: K, orderedKeys: K[], e: MultiSelectClickEvent) => void;
  navigateByDelta: (orderedKeys: K[], delta: number, extendRange: boolean) => K | null;
  selectAll: (orderedKeys: K[]) => void;
  clearSelection: () => void;
  setSelection: (keys: K[], anchor?: K | null, focus?: K | null) => void;
}

export function useMultiSelect<K extends string = string>(): MultiSelectController<K> {
  const [selectedKeys, setSelectedKeys] = useState<K[]>([]);
  const [anchorKey, setAnchorKey] = useState<K | null>(null);
  const [focusKey, setFocusKey] = useState<K | null>(null);

  const selectedSet = useMemo(() => new Set<K>(selectedKeys), [selectedKeys]);

  const setSelection = useCallback((keys: K[], anchor?: K | null, focus?: K | null) => {
    const unique = Array.from(new Set(keys));
    setSelectedKeys(unique);
    if (anchor !== undefined) {
      setAnchorKey(anchor);
    } else if (unique.length === 0) {
      setAnchorKey(null);
    }
    if (focus !== undefined) {
      setFocusKey(focus);
    } else if (unique.length === 0) {
      setFocusKey(null);
    } else {
      setFocusKey(unique[unique.length - 1] ?? null);
    }
  }, []);

  const selectOne = useCallback((key: K) => {
    setSelectedKeys([key]);
    setAnchorKey(key);
    setFocusKey(key);
  }, []);

  const toggleKey = useCallback((key: K) => {
    setSelectedKeys((prev) => {
      if (prev.includes(key)) {
        const next = prev.filter((k) => k !== key);
        if (next.length === 0) {
          setAnchorKey(null);
          setFocusKey(null);
        } else {
          setFocusKey(next[next.length - 1] ?? null);
        }
        return next;
      }
      setAnchorKey(key);
      setFocusKey(key);
      return [...prev, key];
    });
  }, []);

  const handleItemClick = useCallback(
    (key: K, orderedKeys: K[], e: MultiSelectClickEvent) => {
      const idx = orderedKeys.indexOf(key);
      if (idx === -1) return;

      if (e.shiftKey) {
        const anchorIdx = anchorKey ? orderedKeys.indexOf(anchorKey) : -1;
        const start = anchorIdx === -1 ? idx : Math.min(anchorIdx, idx);
        const end = anchorIdx === -1 ? idx : Math.max(anchorIdx, idx);
        const range = orderedKeys.slice(start, end + 1);
        const nextAnchor = anchorKey ?? orderedKeys[start] ?? key;

        if (e.ctrlKey || e.metaKey) {
          setSelectedKeys((prev) => Array.from(new Set([...prev, ...range])));
        } else {
          setSelectedKeys(range);
        }
        setAnchorKey(nextAnchor);
        setFocusKey(key);
        return;
      }

      if (e.ctrlKey || e.metaKey) {
        toggleKey(key);
        return;
      }

      setSelectedKeys([key]);
      setAnchorKey(key);
      setFocusKey(key);
    },
    [anchorKey, toggleKey]
  );

  const navigateByDelta = useCallback(
    (orderedKeys: K[], delta: number, extendRange: boolean): K | null => {
      if (orderedKeys.length === 0) return null;
      const activeKey = focusKey ?? selectedKeys[selectedKeys.length - 1] ?? null;
      const currentIdx = activeKey ? orderedKeys.indexOf(activeKey) : -1;
      const nextIdx =
        currentIdx < 0
          ? delta > 0
            ? 0
            : orderedKeys.length - 1
          : Math.max(0, Math.min(orderedKeys.length - 1, currentIdx + delta));
      const nextKey = orderedKeys[nextIdx];
      if (!nextKey) return null;

      if (extendRange) {
        const baseAnchor = anchorKey ?? (currentIdx >= 0 ? orderedKeys[currentIdx] : nextKey);
        const anchorIdx = orderedKeys.indexOf(baseAnchor);
        const start = Math.min(anchorIdx >= 0 ? anchorIdx : nextIdx, nextIdx);
        const end = Math.max(anchorIdx >= 0 ? anchorIdx : nextIdx, nextIdx);
        const range = orderedKeys.slice(start, end + 1);
        setSelectedKeys(range);
        setAnchorKey(baseAnchor);
        setFocusKey(nextKey);
      } else {
        setSelectedKeys([nextKey]);
        setAnchorKey(nextKey);
        setFocusKey(nextKey);
      }
      return nextKey;
    },
    [anchorKey, focusKey, selectedKeys]
  );

  const selectAll = useCallback((orderedKeys: K[]) => {
    const unique = Array.from(new Set(orderedKeys));
    setSelectedKeys(unique);
    setAnchorKey(unique[0] ?? null);
    setFocusKey(unique[unique.length - 1] ?? null);
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedKeys([]);
    setAnchorKey(null);
    setFocusKey(null);
  }, []);

  const isSelected = useCallback((key: K) => selectedSet.has(key), [selectedSet]);

  return useMemo(
    () => ({
      selectedKeys,
      selectedSet,
      anchorKey,
      focusKey,
      count: selectedKeys.length,
      isSelected,
      selectOne,
      toggleKey,
      handleItemClick,
      navigateByDelta,
      selectAll,
      clearSelection,
      setSelection,
    }),
    [
      selectedKeys,
      selectedSet,
      anchorKey,
      focusKey,
      isSelected,
      selectOne,
      toggleKey,
      handleItemClick,
      navigateByDelta,
      selectAll,
      clearSelection,
      setSelection,
    ]
  );
}
