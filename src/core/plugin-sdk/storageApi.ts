import { tauriInvoke } from "../ipc";

export interface PluginDbExecResult {
  rowsAffected: number;
  lastInsertRowid: number;
}

export interface PluginDbStatement {
  sql: string;
  params?: unknown[];
}

export interface PluginStorageApi {
  get: <T = unknown>(key: string) => Promise<T | null>;
  set: (key: string, value: unknown) => Promise<void>;
  remove: (key: string) => Promise<void>;
}

export interface PluginDbApi {
  execute: (sql: string, params?: unknown[]) => Promise<PluginDbExecResult>;
  query: <T extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ) => Promise<T[]>;
  transaction: (statements: PluginDbStatement[]) => Promise<PluginDbExecResult[]>;
}

export function createPluginStorage(pluginId: string): PluginStorageApi {
  return {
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
  };
}

export function createPluginDb(pluginId: string): PluginDbApi {
  return {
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
  };
}
