import { useCallback, useRef, useState } from "react";
import { probeMedia } from "../mediaApi";
import type { WorkspaceItem } from "../types";

export interface ExternalDossierState {
  ownerTabId: string;
  item: WorkspaceItem | null;
}

export function useExternalDossier() {
  const [externalDossier, setExternalDossier] = useState<ExternalDossierState | null>(null);
  const probedExternalIdsRef = useRef<Set<string>>(new Set());

  const handleExternalDossierSelection = useCallback(
    (ownerTabId: string, item: WorkspaceItem | null) => {
      setExternalDossier((current) => {
        if (
          current?.ownerTabId === ownerTabId &&
          current.item?.id === item?.id &&
          current.item?.path === item?.path
        ) {
          return current;
        }
        return { ownerTabId, item };
      });

      if (!item || item.category !== "video" || item.media?.codec) return;
      const probeKey = `${item.id}|${item.path}`;
      if (probedExternalIdsRef.current.has(probeKey)) return;
      probedExternalIdsRef.current.add(probeKey);

      void probeMedia(item.id, item.path)
        .then((result) => {
          if (!result) return;
          setExternalDossier((current) =>
            current?.ownerTabId === ownerTabId && current.item?.id === item.id
              ? { ...current, item: { ...current.item, media: result.media } }
              : current
          );
        })
        .catch((err) => {
          probedExternalIdsRef.current.delete(probeKey);
          console.info("[inspector] video metadata probe failed:", err);
        });
    },
    []
  );

  return {
    externalDossier,
    handleExternalDossierSelection,
  };
}
