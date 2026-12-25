import React from "react";
import ReactDOM from "react-dom";
import { open, save } from "@tauri-apps/plugin-dialog";
import * as UI from "./ui";
import { tauriInvoke } from "./ipc";
import { notifyError, notifyInfo, notifySuccess } from "./notifications";
import type { AtervesPlugin } from "./types";

export interface PluginDbExecResult {
  rowsAffected: number;
  lastInsertRowid: number;
}

export interface PluginDbStatement {
  sql: string;
  params?: unknown[];
}

export interface PluginEventBus {
  on: (event: string, handler: (payload?: unknown) => void) => () => void;
  emit: (event: string, payload?: unknown) => void;
}

export interface AtervesHostSdk {
  apiVersion: 1;
  React: typeof React;
  ReactDOM: typeof ReactDOM;
  ui: typeof UI;
  definePlugin: (plugin: AtervesPlugin) => AtervesPlugin;
  notifications: {
    info: typeof notifyInfo;
    success: typeof notifySuccess;
    error: typeof notifyError;
  };
  dialogs: {
    open: typeof open;
    save: typeof save;
  };
  clipboard: {
    writeText: (text: string) => Promise<void>;
  };
  events: PluginEventBus;
  createPluginStorage: (pluginId: string) => {
    get: <T = unknown>(key: string) => Promise<T | null>;
    set: (key: string, value: unknown) => Promise<void>;
    remove: (key: string) => Promise<void>;
  };
  createPluginDataFs: (pluginId: string) => {
    readText: (relPath: string) => Promise<string>;
    writeText: (relPath: string, content: string) => Promise<void>;
    readBytes: (relPath: string) => Promise<Uint8Array>;
    writeBytes: (relPath: string, data: Uint8Array) => Promise<void>;
    remove: (relPath: string) => Promise<void>;
    list: (relDir?: string) => Promise<string[]>;
  };
  createPluginDb: (pluginId: string) => {
    execute: (sql: string, params?: unknown[]) => Promise<PluginDbExecResult>;
    query: <T extends Record<string, unknown> = Record<string, unknown>>(
      sql: string,
      params?: unknown[]
    ) => Promise<T[]>;
    transaction: (statements: PluginDbStatement[]) => Promise<PluginDbExecResult[]>;
  };
  createPluginFs: (pluginId: string) => {
    readText: (workspaceId: string, relPath: string) => Promise<string>;
    writeText: (workspaceId: string, relPath: string, content: string) => Promise<void>;
    readBytes: (workspaceId: string, relPath: string) => Promise<Uint8Array>;
    writeBytes: (workspaceId: string, relPath: string, data: Uint8Array) => Promise<void>;
  };
}

function bytesToBase64(data: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < data.length; i += chunkSize) {
    binary += String.fromCharCode(...data.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

const sdkEventListeners = new Map<string, Set<(payload?: unknown) => void>>();
const defaultEventBus: PluginEventBus = {
  emit: (event, payload) => {
    const set = sdkEventListeners.get(event);
    if (!set) return;
    for (const handler of set) {
      try {
        handler(payload);
      } catch (err) {
        console.error(`[sdk:event:${event}] handler failed:`, err);
      }
    }
  },
  on: (event, handler) => {
    let set = sdkEventListeners.get(event);
    if (!set) {
      set = new Set();
      sdkEventListeners.set(event, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
    };
  },
};

declare global {
  interface Window {
    __ATERVES_SDK__?: AtervesHostSdk;
  }
}

export function initAtervesHostSdk(): AtervesHostSdk {
  if (window.__ATERVES_SDK__) {
    return window.__ATERVES_SDK__;
  }

  const sdk: AtervesHostSdk = Object.freeze({
    apiVersion: 1,
    React,
    ReactDOM,
    ui: UI,
    definePlugin: (plugin: AtervesPlugin) => plugin,
    notifications: {
      info: notifyInfo,
      success: notifySuccess,
      error: notifyError,
    },
    dialogs: {
      open,
      save,
    },
    clipboard: {
      writeText: (text: string) => navigator.clipboard.writeText(text),
    },
    events: defaultEventBus,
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
    createPluginDataFs: (pluginId: string) => ({
      readText: (relPath: string) =>
        tauriInvoke<string>("plugin_data_read_text", { pluginId, relPath }),
      writeText: (relPath: string, content: string) =>
        tauriInvoke<void>("plugin_data_write_text", { pluginId, relPath, content }),
      readBytes: async (relPath: string) => {
        const b64 = await tauriInvoke<string>("plugin_data_read_bytes", { pluginId, relPath });
        return base64ToBytes(b64);
      },
      writeBytes: (relPath: string, data: Uint8Array) =>
        tauriInvoke<void>("plugin_data_write_bytes", {
          pluginId,
          relPath,
          base64Data: bytesToBase64(data),
        }),
      remove: (relPath: string) =>
        tauriInvoke<void>("plugin_data_delete", { pluginId, relPath }),
      list: (relDir?: string) =>
        tauriInvoke<string[]>("plugin_data_list", { pluginId, relDir: relDir ?? null }),
    }),
    createPluginDb: (pluginId: string) => ({
      execute: (sql: string, params?: unknown[]) =>
        tauriInvoke<PluginDbExecResult>("plugin_db_execute", {
          pluginId,
          sql,
          params: params ?? [],
        }),
      query: <T extends Record<string, unknown> = Record<string, unknown>>(
        sql: string,
        params?: unknown[]
      ) =>
        tauriInvoke<T[]>("plugin_db_query", {
          pluginId,
          sql,
          params: params ?? [],
        }),
      transaction: (statements: PluginDbStatement[]) =>
        tauriInvoke<PluginDbExecResult[]>("plugin_db_transaction", {
          pluginId,
          statements: statements.map((s) => ({ sql: s.sql, params: s.params ?? [] })),
        }),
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
      readBytes: async (workspaceId: string, relPath: string) => {
        const b64 = await tauriInvoke<string>("plugin_fs_read_bytes", {
          pluginId,
          workspaceId,
          relPath,
        });
        return base64ToBytes(b64);
      },
      writeBytes: (workspaceId: string, relPath: string, data: Uint8Array) =>
        tauriInvoke<void>("plugin_fs_write_bytes", {
          pluginId,
          workspaceId,
          relPath,
          base64Data: bytesToBase64(data),
        }),
    }),
  });

  window.__ATERVES_SDK__ = sdk;
  return sdk;
}
