import React from "react";
import ReactDOM from "react-dom";
import * as UI from "./ui";
import { tauriInvoke } from "./ipc";
import type { AtelierPlugin } from "./types";

export interface PluginDbExecResult {
  rowsAffected: number;
  lastInsertRowid: number;
}

export interface PluginDbStatement {
  sql: string;
  params?: unknown[];
}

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
  createPluginDataFs: (pluginId: string) => {
    readText: (relPath: string) => Promise<string>;
    writeText: (relPath: string, content: string) => Promise<void>;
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
    createPluginDataFs: (pluginId: string) => ({
      readText: (relPath: string) =>
        tauriInvoke<string>("plugin_data_read_text", { pluginId, relPath }),
      writeText: (relPath: string, content: string) =>
        tauriInvoke<void>("plugin_data_write_text", { pluginId, relPath, content }),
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
    }),
  });

  window.__ATELIER_SDK__ = sdk;
  return sdk;
}
