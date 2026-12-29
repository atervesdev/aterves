import { useEffect, type MutableRefObject } from "react";
import { listen } from "@tauri-apps/api/event";
import { isTauriRuntime, tauriInvoke } from "../ipc";
import { getModulesSnapshot } from "../registry";
import type { PluginEventBus } from "../plugin-sdk/eventBus";
import type { ModuleRuntimeContext } from "../types";

export interface ExternalOpenEventPayload {
  kind: "uri" | "file";
  scheme?: string | null;
  ext?: string | null;
  value: string;
}

function dispatchExternalOpen(
  payload: ExternalOpenEventPayload,
  ctx: ModuleRuntimeContext | null
): void {
  if (!ctx || !payload?.value) return;

  const modules = getModulesSnapshot().filter((m) => m.enabled && m.onExternalOpen);
  const normScheme = payload.scheme?.trim().toLowerCase() ?? "";
  const normExt = payload.ext?.trim().toLowerCase() ?? "";

  const matched = modules.find((m) => {
    if (payload.kind === "uri" && normScheme) {
      return m.protocolHandlers?.some((s) => s.trim().toLowerCase() === normScheme);
    }
    if (payload.kind === "file" && normExt) {
      return m.fileHandlers?.some((e) => e.trim().toLowerCase() === normExt);
    }
    return false;
  });

  if (!matched || !matched.onExternalOpen) {
    const label =
      payload.kind === "uri"
        ? `${normScheme || "link"}:`
        : normExt || "file";
    ctx.notify({
      level: "warning",
      title: `No active plugin handles ${label}`,
      message: "Install or enable a compatible plugin (e.g. Torrent) in Settings → Plugins.",
    });
    return;
  }

  const normalizedPayload =
    payload.kind === "uri"
      ? { kind: "uri" as const, scheme: normScheme, value: payload.value }
      : { kind: "file" as const, ext: normExt, path: payload.value };

  ctx.openPluginTab(matched.id);
  void Promise.resolve(matched.onExternalOpen(normalizedPayload, ctx)).catch((err) => {
    ctx.notify({
      level: "error",
      title: `Failed to open ${labelFromPayload(payload)}`,
      message: err instanceof Error ? err.message : String(err),
    });
  });
}

function labelFromPayload(payload: ExternalOpenEventPayload): string {
  if (payload.kind === "uri") return `${payload.scheme ?? "link"}:`;
  return payload.ext ?? "file";
}

export function useExternalOpenRouter(
  pluginEvents: PluginEventBus,
  ctxRef: MutableRefObject<ModuleRuntimeContext | null>,
  ready: boolean
): void {
  useEffect(() => {
    const unsubBus = pluginEvents.on("plugin:external-open", (raw) => {
      if (!raw || typeof raw !== "object") return;
      const obj = raw as Partial<ExternalOpenEventPayload>;
      if ((obj.kind === "uri" || obj.kind === "file") && typeof obj.value === "string") {
        dispatchExternalOpen(
          {
            kind: obj.kind,
            scheme: obj.scheme ?? null,
            ext: obj.ext ?? null,
            value: obj.value,
          },
          ctxRef.current
        );
      }
    });

    if (!isTauriRuntime()) {
      return () => unsubBus();
    }

    let cancelled = false;
    let unlistenTauri: (() => void) | null = null;
    void listen<ExternalOpenEventPayload>("aterves://external-open", (ev) => {
      if (!cancelled && ev.payload) {
        dispatchExternalOpen(ev.payload, ctxRef.current);
      }
    }).then((fn) => {
      if (cancelled) fn();
      else unlistenTauri = fn;
    });

    return () => {
      cancelled = true;
      unsubBus();
      unlistenTauri?.();
    };
  }, [pluginEvents, ctxRef]);

  useEffect(() => {
    if (!ready || !isTauriRuntime()) return;
    const seen = new Set<string>();
    void tauriInvoke<ExternalOpenEventPayload[]>("consume_pending_external_opens")
      .then((items) => {
        for (const item of items) {
          if (seen.has(item.value)) continue;
          seen.add(item.value);
          dispatchExternalOpen(item, ctxRef.current);
        }
      })
      .catch(() => {
        // ignore startup drain errors
      });
  }, [ready, ctxRef]);
}
