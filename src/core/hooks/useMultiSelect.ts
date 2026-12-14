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
  count: number;
  isSelected: (key: K) => boolean;
  selectOne: (key: K) => void;
  toggleKey: (key: K) => void;
  handleItemClick: (key: K, orderedKeys: K[], e: MultiSelectClickEvent) => void;
  selectAll: (orderedKeys: K[]) => void;
  clearSelection: () => void;
  setSelection: (keys: K[], anchor?: K | null) => void;
}

export function useMultiSelect<K extends string = string>(): MultiSelectController<K> {
  const [selectedKeys, setSelectedKeys] = useState<K[]>([]);
  const [anchorKey, setAnchorKey] = useState<K | null>(null);

  const selectedSet = useMemo(() => new Set<K>(selectedKeys), [selectedKeys]);

  const setSelection = useCallback((keys: K[], anchor?: K | null) => {
    const unique = Array.from(new Set(keys));
    setSelectedKeys(unique);
    if (anchor !== undefined) {
      setAnchorKey(anchor);
    } else if (unique.length === 0) {
      setAnchorKey(null);
    }
  }, []);

  const selectOne = useCallback((key: K) => {
    setSelectedKeys([key]);
    setAnchorKey(key);
  }, []);

  const toggleKey = useCallback((key: K) => {
    setSelectedKeys((prev) => {
      if (prev.includes(key)) {
        const next = prev.filter((k) => k !== key);
        if (next.length === 0) setAnchorKey(null);
        return next;
      }
      setAnchorKey(key);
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
        return;
      }

      if (e.ctrlKey || e.metaKey) {
        toggleKey(key);
        return;
      }

      setSelectedKeys([key]);
      setAnchorKey(key);
    },
    [anchorKey, toggleKey]
  );

  const selectAll = useCallback((orderedKeys: K[]) => {
    setSelectedKeys(Array.from(new Set(orderedKeys)));
    setAnchorKey(orderedKeys[0] ?? null);
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedKeys([]);
    setAnchorKey(null);
  }, []);

  const isSelected = useCallback((key: K) => selectedSet.has(key), [selectedSet]);

  return {
    selectedKeys,
    selectedSet,
    anchorKey,
    count: selectedKeys.length,
    isSelected,
    selectOne,
    toggleKey,
    handleItemClick,
    selectAll,
    clearSelection,
    setSelection,
  };
}
