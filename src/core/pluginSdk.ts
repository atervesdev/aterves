import React from "react";
import ReactDOM from "react-dom";
import * as UI from "./ui";
import { tauriInvoke } from "./ipc";
import type { AtelierPlugin } from "./types";

export interface AtelierHostSdk {
  apiVersion: 1;
  React: typeof React;
  ReactDOM: typeof ReactDOM;
  ui: typeof UI;
  definePlugin: (plugin: AtelierPlugin) => AtelierPlugin;
  createPluginStorage: (pluginId: string) => {
    get: <T = unknown>(key: string) => Promise<T | null>;
    set: (key: string, value: unknown) => Promise<void>;
    remove: (key: string) => Promise<void>;
  };
  createPluginFs: (pluginId: string) => {
    readText: (workspaceId: string, relPath: string) => Promise<string>;
    writeText: (workspaceId: string, relPath: string, content: string) => Promise<void>;
  };
}

declare global {
  interface Window {
    __ATELIER_SDK__?: AtelierHostSdk;
  }
}

export function initAtelierHostSdk(): AtelierHostSdk {
  if (window.__ATELIER_SDK__) {
    return window.__ATELIER_SDK__;
  }

  const sdk: AtelierHostSdk = Object.freeze({
    apiVersion: 1,
    React,
    ReactDOM,
    ui: UI,
    definePlugin: (plugin: AtelierPlugin) => plugin,
    createPluginStorage: (pluginId: string) => ({
      get: async <T = unknown>(key: string): Promise<T | null> => {
        const raw = await tauriInvoke<string | null>("plugin_kv_get", { pluginId, key });
        if (raw === null || raw === undefined) return null;
        return JSON.parse(raw) as T;
      },
      set: async (key: string, value: unknown): Promise<void> => {
        await tauriInvoke("plugin_kv_set", {
          pluginId,
          key,
          valueJson: JSON.stringify(value),
        });
      },
      remove: async (key: string): Promise<void> => {
        await tauriInvoke("plugin_kv_delete", { pluginId, key });
      },
    }),
    createPluginFs: (pluginId: string) => ({
      readText: (workspaceId: string, relPath: string) =>
        tauriInvoke<string>("plugin_fs_read_text", { pluginId, workspaceId, relPath }),
      writeText: (workspaceId: string, relPath: string, content: string) =>
        tauriInvoke<void>("plugin_fs_write_text", {
          pluginId,
          workspaceId,
          relPath,
          content,
        }),
    }),
  });

  window.__ATELIER_SDK__ = sdk;
  return sdk;
}
