import { useCallback, useEffect, useRef } from "react";
import { isTauriRuntime } from "../../ipc";
import { probeMedia } from "../../mediaApi";
import { notifyError } from "../../notifications";
import type { MediaSpecs, WorkspaceItem } from "../../types";
import { saveFileMetadata } from "../../../modules/metadata/api";

interface UseFileMetadataOptions {
  items: WorkspaceItem[];
  selectedId: string | null;
  setItems: React.Dispatch<React.SetStateAction<WorkspaceItem[]>>;
  swapMaterializedItemId: (oldId: string, persistedId: string) => void;
}

export function useFileMetadata({
  items,
  selectedId,
  setItems,
  swapMaterializedItemId,
}: UseFileMetadataOptions) {
  const metaSaveTimer = useRef<number | null>(null);
  const pendingMetaRef = useRef<WorkspaceItem | null>(null);
  const probedIdsRef = useRef<Set<string>>(new Set());

  // Auto-probe media telemetry via ffprobe when selecting a media file with empty codec
  useEffect(() => {
    if (!isTauriRuntime() || !selectedId) return;
    const item = items.find((i) => i.id === selectedId);
    if (!item) return;
    if (
      item.category !== "video" &&
      item.category !== "audio" &&
      item.category !== "image"
    ) {
      return;
    }
    if (item.media?.codec || probedIdsRef.current.has(item.id)) return;
    probedIdsRef.current.add(item.id);

    void probeMedia(item.id, item.path)
      .then((res) => {
        if (!res) return;
        setItems((prev) =>
          prev.map((it) => (it.id === item.id ? { ...it, media: res.media } : it))
        );
      })
      .catch(console.error);
  }, [selectedId, items, setItems]);

  const persistFileMeta = useCallback(
    (item: WorkspaceItem, immediate = false) => {
      if (!isTauriRuntime()) return;
      pendingMetaRef.current = item;
      const run = () => {
        const latest = pendingMetaRef.current ?? item;
        pendingMetaRef.current = null;
        void saveFileMetadata(latest.id, latest.tags, latest.note, latest.media ?? null)
          .then((persistedId) => {
            if (persistedId && persistedId !== latest.id) {
              if (pendingMetaRef.current?.id === latest.id) {
                pendingMetaRef.current = {
                  ...pendingMetaRef.current,
                  id: persistedId,
                };
              }
              swapMaterializedItemId(latest.id, persistedId);
            }
          })
          .catch((err) => {
            console.error(err);
            notifyError("Failed to save file metadata", err, {
              category: "files",
              source: "Metadata",
              message: latest.name,
            });
          });
      };
      if (metaSaveTimer.current) {
        window.clearTimeout(metaSaveTimer.current);
        metaSaveTimer.current = null;
      }
      if (immediate) {
        run();
      } else {
        metaSaveTimer.current = window.setTimeout(run, 300);
      }
    },
    [swapMaterializedItemId]
  );

  // Flush any pending debounced metadata write on unmount
  useEffect(() => {
    return () => {
      if (metaSaveTimer.current) {
        window.clearTimeout(metaSaveTimer.current);
        metaSaveTimer.current = null;
      }
      const latest = pendingMetaRef.current;
      if (latest && isTauriRuntime()) {
        pendingMetaRef.current = null;
        void saveFileMetadata(latest.id, latest.tags, latest.note, latest.media ?? null).catch(
          console.error
        );
      }
    };
  }, []);

  const updateMedia = useCallback(
    (id: string, patch: Partial<MediaSpecs>) => {
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== id || !it.media) return it;
          const next: WorkspaceItem = { ...it, media: { ...it.media, ...patch } };
          persistFileMeta(next, false);
          return next;
        })
      );
    },
    [persistFileMeta, setItems]
  );

  const updateNote = useCallback(
    (id: string, note: string) => {
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== id) return it;
          const next: WorkspaceItem = { ...it, note };
          persistFileMeta(next, false);
          return next;
        })
      );
    },
    [persistFileMeta, setItems]
  );

  const addTag = useCallback(
    (id: string, tag: string) => {
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== id || it.tags.includes(tag)) return it;
          const next: WorkspaceItem = { ...it, tags: [...it.tags, tag] };
          persistFileMeta(next, true);
          return next;
        })
      );
    },
    [persistFileMeta, setItems]
  );

  const removeTag = useCallback(
    (id: string, tag: string) => {
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== id) return it;
          const next: WorkspaceItem = {
            ...it,
            tags: it.tags.filter((tg) => tg !== tag),
          };
          persistFileMeta(next, true);
          return next;
        })
      );
    },
    [persistFileMeta, setItems]
  );

  return {
    updateMedia,
    updateNote,
    addTag,
    removeTag,
  };
}
