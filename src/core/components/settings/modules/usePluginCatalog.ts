import { useCallback, useEffect, useState } from "react";
import {
  fetchPluginRegistry,
  installRegistryPlugin,
  type CatalogPluginItemDto,
  type PluginCatalogResponseDto,
} from "../../../pluginLoader";
import { isTauriRuntime } from "../../../ipc";

interface UsePluginCatalogOptions {
  onError: (msg: string | null) => void;
  onNotice: (msg: string | null) => void;
  onDataUsageChanged: () => Promise<void>;
}

export function usePluginCatalog({
  onError,
  onNotice,
  onDataUsageChanged,
}: UsePluginCatalogOptions) {
  const [catalog, setCatalog] = useState<PluginCatalogResponseDto | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogBusyIds, setCatalogBusyIds] = useState<Record<string, boolean>>(
    {}
  );
  const [catalogUpdatingAll, setCatalogUpdatingAll] = useState(false);

  const refreshCatalog = useCallback(async (force = false) => {
    if (!isTauriRuntime()) return;
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const res = await fetchPluginRegistry(force);
      setCatalog(res);
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : String(err));
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isTauriRuntime()) {
      void refreshCatalog(false);
    }
  }, [refreshCatalog]);

  const installCatalogPlugin = useCallback(
    async (item: CatalogPluginItemDto) => {
      onError(null);
      onNotice(null);
      setCatalogBusyIds((prev) => ({ ...prev, [item.id]: true }));
      try {
        const dto = await installRegistryPlugin(item.id);
        const verb =
          item.status === "update_available" ? "Updated" : "Installed";
        onNotice(
          `${verb} "${dto.manifest.name}" (v${dto.manifest.version}) — active immediately, no restart needed.`
        );
        await Promise.all([refreshCatalog(false), onDataUsageChanged()]);
      } catch (err) {
        onError(err instanceof Error ? err.message : String(err));
      } finally {
        setCatalogBusyIds((prev) => {
          const next = { ...prev };
          delete next[item.id];
          return next;
        });
      }
    },
    [onError, onNotice, onDataUsageChanged, refreshCatalog]
  );

  const updateAllCatalogPlugins = useCallback(async () => {
    const updatable = (catalog?.plugins ?? []).filter(
      (p) => p.status === "update_available"
    );
    if (updatable.length === 0) return;
    setCatalogUpdatingAll(true);
    onError(null);
    onNotice(null);
    let okCount = 0;
    const errors: string[] = [];
    for (const item of updatable) {
      try {
        await installRegistryPlugin(item.id);
        okCount += 1;
      } catch (err) {
        errors.push(
          `${item.name}: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
    await Promise.all([refreshCatalog(false), onDataUsageChanged()]);
    setCatalogUpdatingAll(false);
    if (okCount > 0) {
      onNotice(
        `Updated ${okCount} plugin${okCount === 1 ? "" : "s"} with zero restart.`
      );
    }
    if (errors.length > 0) {
      onError(errors.join(" · "));
    }
  }, [catalog, onError, onNotice, onDataUsageChanged, refreshCatalog]);

  return {
    catalog,
    catalogLoading,
    catalogError,
    catalogBusyIds,
    catalogUpdatingAll,
    refreshCatalog,
    installCatalogPlugin,
    updateAllCatalogPlugins,
  };
}
