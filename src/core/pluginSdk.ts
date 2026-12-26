import React from "react";
import ReactDOM from "react-dom";
import * as jsxRuntime from "react/jsx-runtime";
import { convertFileSrc } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";
import * as UI from "./ui";
import { ZineKanjiStamp } from "./components/ZineArt";
import { resolvePluginIcon } from "./pluginIcons";
import { isTauriRuntime, tauriInvoke } from "./ipc";
import {
  notify,
  notifyError,
  notifyInfo,
  notifySuccess,
  notifyWarning,
} from "./notifications";
import {
  formatDateTime,
  formatUserDateTime,
  timeZoneForCity,
} from "./formatting";
import {
  isCityPreference,
  isCurrencyPreference,
  REGIONAL_CITIES,
  REGIONAL_CURRENCIES,
} from "./regional";
import { computeLineDiff, formatUnifiedPatch } from "./diff";
import {
  checkMediaTools,
  probeMedia,
  type JobProgressPayload,
  type MediaToolsStatus,
} from "./mediaApi";
import {
  clearPluginExplorerDecorations,
  setPluginExplorerBadges,
  setPluginExplorerBanner,
  type ExplorerBanner,
  type ExplorerFileBadge,
} from "./explorerDecorations";
import { isModuleEnabled } from "./registry";
import { fetchHomeCurrency } from "../modules/home/api";
import { addMoodboardTextItem, listMoodboards } from "../modules/moodboard/api";
import { flickToAshtray } from "../modules/ashtray/api";
import type { AtervesPlugin, WorkspaceEntry } from "./types";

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

export interface PluginDialogFilter {
  name: string;
  extensions: string[];
}

export interface PluginDialogReadResult {
  path: string;
  name: string;
  content: string;
}

export interface PluginDialogSaveResult {
  path: string;
  sizeBytes: number;
}

export interface PluginNetFetchResponse {
  status: number;
  finalUrl: string;
  contentType: string;
  body: string;
}

export interface PluginWalkedFile {
  name: string;
  relPath: string;
  path: string;
  ext: string;
  category: string;
  bytes: number;
  modifiedUnix: number;
  modified: string;
}

export interface PluginWalkWorkspaceResult {
  totalFolders: number;
  files: PluginWalkedFile[];
}

export interface PluginDirEntry {
  name: string;
  relPath: string;
  isDir: boolean;
  sizeBytes: number;
}

export interface PluginPathStat {
  exists: boolean;
  isFile: boolean;
  isDir: boolean;
  sizeBytes: number;
}

export interface PluginWriteUniqueResult {
  relPath: string;
  fullPath: string;
}

export interface PluginProcessCwd {
  mode: "none" | "workspace" | "workspacesRoot" | "binaryDir";
  workspaceId?: string;
  relDir?: string;
  enclosingMarker?: string;
}

export interface PluginProcessExecResult {
  success: boolean;
  exitCode: number;
  stdout: string;
  stderr: string;
  binaryFound: boolean;
}

export interface PluginProcessStreamEvent {
  streamId: string;
  pluginId: string;
  kind: "stdout" | "stderr" | "exit" | "error";
  line?: string;
  success?: boolean;
  exitCode?: number;
  message?: string;
}

export interface PluginBinariesInfo {
  tools: MediaToolsStatus;
  waifu2xDir: string | null;
}

export interface AtervesHostSdk {
  apiVersion: 3;
  React: typeof React;
  ReactDOM: typeof ReactDOM;
  jsxRuntime: typeof jsxRuntime;
  ui: typeof UI;
  components: {
    ZineKanjiStamp: typeof ZineKanjiStamp;
  };
  icons: {
    resolvePluginIcon: typeof resolvePluginIcon;
  };
  definePlugin: (plugin: AtervesPlugin) => AtervesPlugin;
  runtime: {
    isTauri: typeof isTauriRuntime;
    convertFileSrc: typeof convertFileSrc;
    isPluginEnabled: (pluginId: string) => boolean;
  };
  notifications: {
    notify: typeof notify;
    info: typeof notifyInfo;
    success: typeof notifySuccess;
    warning: typeof notifyWarning;
    error: typeof notifyError;
  };
  dialogs: {
    open: typeof open;
    save: typeof save;
    openTextFile: (
      pluginId: string,
      opts?: { title?: string; filters?: PluginDialogFilter[] }
    ) => Promise<PluginDialogReadResult | null>;
    saveTextFile: (
      pluginId: string,
      content: string,
      opts?: { title?: string; defaultName?: string; filters?: PluginDialogFilter[] }
    ) => Promise<PluginDialogSaveResult | null>;
  };
  clipboard: {
    writeText: (text: string) => Promise<void>;
  };
  formatting: {
    formatUserDateTime: typeof formatUserDateTime;
    formatDateTime: typeof formatDateTime;
    timeZoneForCity: typeof timeZoneForCity;
  };
  regional: {
    REGIONAL_CURRENCIES: typeof REGIONAL_CURRENCIES;
    isCurrencyPreference: typeof isCurrencyPreference;
    REGIONAL_CITIES: typeof REGIONAL_CITIES;
    isCityPreference: typeof isCityPreference;
  };
  currency: {
    fetchRates: typeof fetchHomeCurrency;
  };
  workspace: {
    listMoodboards: typeof listMoodboards;
    addMoodboardTextItem: typeof addMoodboardTextItem;
    flickToAshtray: typeof flickToAshtray;
    registerClonedDir: (pluginId: string, folderName: string) => Promise<WorkspaceEntry>;
  };
  utils: {
    computeLineDiff: typeof computeLineDiff;
    formatUnifiedPatch: typeof formatUnifiedPatch;
  };
  net: {
    fetchText: (
      pluginId: string,
      url: string,
      opts?: { timeoutMs?: number }
    ) => Promise<PluginNetFetchResponse>;
  };
  process: {
    exec: (
      pluginId: string,
      tool: string,
      args: string[],
      cwd?: PluginProcessCwd
    ) => Promise<PluginProcessExecResult>;
    spawnStream: (
      pluginId: string,
      tool: string,
      args: string[],
      handlers: {
        onStdoutLine?: (line: string) => void;
        onStderrLine?: (line: string) => void;
      },
      opts?: { cwd?: PluginProcessCwd; splitCr?: boolean }
    ) => Promise<{ success: boolean; exitCode: number; errorMessage?: string }>;
    getBinariesInfo: (pluginId: string) => Promise<PluginBinariesInfo>;
    siblingOutputPath: (
      pluginId: string,
      inputPath: string,
      outputFilename: string,
      forceUnique?: boolean
    ) => Promise<string>;
    fileSize: (pluginId: string, path: string) => Promise<number | null>;
    tempFilePath: (pluginId: string, filename: string) => Promise<string>;
    removeTempFile: (pluginId: string, filename: string) => Promise<void>;
  };
  shell: {
    openExternal: (pluginId: string, url: string) => Promise<void>;
    openTerminal: (
      pluginId: string,
      workspaceId: string,
      tool: string,
      args: string[],
      opts?: { relDir?: string; enclosingMarker?: string }
    ) => Promise<string>;
  };
  jobs: {
    emit: (pluginId: string, event: JobProgressPayload) => Promise<void>;
  };
  media: {
    probe: typeof probeMedia;
    checkTools: typeof checkMediaTools;
  };
  explorer: {
    setFileBadges: (
      pluginId: string,
      workspaceId: string,
      badges: Record<string, ExplorerFileBadge>
    ) => void;
    setBanner: (
      pluginId: string,
      workspaceId: string,
      banner: ExplorerBanner | null
    ) => void;
    clear: (pluginId: string) => void;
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
    walkWorkspace: (
      workspaceId: string,
      opts?: { includeIgnored?: boolean; maxDepth?: number; maxFiles?: number }
    ) => Promise<PluginWalkWorkspaceResult>;
    hashFiles: (
      workspaceId: string,
      relPaths: string[],
      opts?: { maxBytes?: number }
    ) => Promise<Record<string, string>>;
    listDir: (workspaceId: string, relDir?: string) => Promise<PluginDirEntry[]>;
    stat: (workspaceId: string, relPath: string) => Promise<PluginPathStat>;
    findEnclosing: (
      workspaceId: string,
      marker: string,
      relDir?: string
    ) => Promise<string | null>;
    writeUniqueText: (
      workspaceId: string,
      filename: string,
      content: string,
      opts?: { relDir?: string; fallbackStem?: string }
    ) => Promise<PluginWriteUniqueResult>;
    resolvePath: (
      workspaceId: string,
      relPath?: string,
      opts?: { createDir?: boolean }
    ) => Promise<string>;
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
const sharedHostEventBus: PluginEventBus = {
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

export function getHostEventBus(): PluginEventBus {
  return sharedHostEventBus;
}

const processStreamHandlers = new Map<string, (ev: PluginProcessStreamEvent) => void>();
let processStreamListenerPromise: Promise<void> | null = null;

function ensureProcessStreamListener(): Promise<void> {
  if (!isTauriRuntime()) return Promise.resolve();
  if (!processStreamListenerPromise) {
    processStreamListenerPromise = listen<PluginProcessStreamEvent>(
      "aterves://plugin-process-event",
      (event) => {
        const payload = event.payload;
        if (!payload?.streamId) return;
        const handler = processStreamHandlers.get(payload.streamId);
        if (handler) {
          handler(payload);
        }
      }
    )
      .then(() => undefined)
      .catch((err) => {
        processStreamListenerPromise = null;
        console.error("[sdk:process] failed to listen to stream events:", err);
      });
  }
  return processStreamListenerPromise;
}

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
    apiVersion: 3,
    React,
    ReactDOM,
    jsxRuntime,
    ui: UI,
    components: {
      ZineKanjiStamp,
    },
    icons: {
      resolvePluginIcon,
    },
    definePlugin: (plugin: AtervesPlugin) => plugin,
    runtime: {
      isTauri: isTauriRuntime,
      convertFileSrc,
      isPluginEnabled: isModuleEnabled,
    },
    notifications: {
      notify,
      info: notifyInfo,
      success: notifySuccess,
      warning: notifyWarning,
      error: notifyError,
    },
    dialogs: {
      open,
      save,
      openTextFile: async (
        pluginId: string,
        opts?: { title?: string; filters?: PluginDialogFilter[] }
      ) => {
        if (!isTauriRuntime()) return null;
        return tauriInvoke<PluginDialogReadResult | null>("plugin_dialog_open_text", {
          pluginId,
          title: opts?.title ?? null,
          filters: opts?.filters ?? null,
        });
      },
      saveTextFile: async (
        pluginId: string,
        content: string,
        opts?: { title?: string; defaultName?: string; filters?: PluginDialogFilter[] }
      ) => {
        if (!isTauriRuntime()) return null;
        return tauriInvoke<PluginDialogSaveResult | null>("plugin_dialog_save_text", {
          pluginId,
          title: opts?.title ?? null,
          defaultName: opts?.defaultName ?? null,
          filters: opts?.filters ?? null,
          content,
        });
      },
    },
    clipboard: {
      writeText: (text: string) => navigator.clipboard.writeText(text),
    },
    formatting: {
      formatUserDateTime,
      formatDateTime,
      timeZoneForCity,
    },
    regional: {
      REGIONAL_CURRENCIES,
      isCurrencyPreference,
      REGIONAL_CITIES,
      isCityPreference,
    },
    currency: {
      fetchRates: fetchHomeCurrency,
    },
    workspace: {
      listMoodboards,
      addMoodboardTextItem,
      flickToAshtray,
      registerClonedDir: (pluginId: string, folderName: string) =>
        tauriInvoke<WorkspaceEntry>("plugin_workspace_register_cloned", {
          pluginId,
          folderName,
        }),
    },
    utils: {
      computeLineDiff,
      formatUnifiedPatch,
    },
    net: {
      fetchText: (pluginId: string, url: string, opts?: { timeoutMs?: number }) =>
        tauriInvoke<PluginNetFetchResponse>("plugin_net_fetch_text", {
          pluginId,
          url,
          timeoutMs: opts?.timeoutMs ?? null,
        }),
    },
    process: {
      exec: (
        pluginId: string,
        tool: string,
        args: string[],
        cwd?: PluginProcessCwd
      ) =>
        tauriInvoke<PluginProcessExecResult>("plugin_process_exec", {
          pluginId,
          tool,
          args,
          cwd: cwd ?? null,
        }),
      spawnStream: async (
        pluginId: string,
        tool: string,
        args: string[],
        handlers: {
          onStdoutLine?: (line: string) => void;
          onStderrLine?: (line: string) => void;
        },
        opts?: { cwd?: PluginProcessCwd; splitCr?: boolean }
      ) => {
        await ensureProcessStreamListener();
        const streamId = `ps-${Date.now().toString(36)}-${Math.random()
          .toString(36)
          .slice(2, 8)}`;

        return new Promise<{ success: boolean; exitCode: number; errorMessage?: string }>(
          (resolve, reject) => {
            processStreamHandlers.set(streamId, (ev) => {
              if (ev.kind === "stdout" && ev.line !== undefined) {
                handlers.onStdoutLine?.(ev.line);
              } else if (ev.kind === "stderr" && ev.line !== undefined) {
                handlers.onStderrLine?.(ev.line);
              } else if (ev.kind === "exit") {
                processStreamHandlers.delete(streamId);
                resolve({
                  success: Boolean(ev.success),
                  exitCode: ev.exitCode ?? -1,
                });
              } else if (ev.kind === "error") {
                processStreamHandlers.delete(streamId);
                resolve({
                  success: false,
                  exitCode: ev.exitCode ?? -1,
                  errorMessage: ev.message,
                });
              }
            });

            void tauriInvoke<string>("plugin_process_spawn_stream", {
              pluginId,
              streamId,
              tool,
              args,
              cwd: opts?.cwd ?? null,
              splitCr: opts?.splitCr ?? false,
            }).catch((err) => {
              processStreamHandlers.delete(streamId);
              reject(err);
            });
          }
        );
      },
      getBinariesInfo: (pluginId: string) =>
        tauriInvoke<PluginBinariesInfo>("plugin_binaries_info", { pluginId }),
      siblingOutputPath: (
        pluginId: string,
        inputPath: string,
        outputFilename: string,
        forceUnique = false
      ) =>
        tauriInvoke<string>("plugin_path_sibling_output", {
          pluginId,
          inputPath,
          outputFilename,
          forceUnique,
        }),
      fileSize: (pluginId: string, path: string) =>
        tauriInvoke<number | null>("plugin_path_file_size", { pluginId, path }),
      tempFilePath: (pluginId: string, filename: string) =>
        tauriInvoke<string>("plugin_temp_file_path", { pluginId, filename }),
      removeTempFile: (pluginId: string, filename: string) =>
        tauriInvoke<void>("plugin_temp_file_remove", { pluginId, filename }),
    },
    shell: {
      openExternal: (pluginId: string, url: string) =>
        tauriInvoke<void>("plugin_shell_open_external", { pluginId, url }),
      openTerminal: (
        pluginId: string,
        workspaceId: string,
        tool: string,
        args: string[],
        opts?: { relDir?: string; enclosingMarker?: string }
      ) =>
        tauriInvoke<string>("plugin_shell_open_terminal", {
          pluginId,
          workspaceId,
          relDir: opts?.relDir ?? null,
          enclosingMarker: opts?.enclosingMarker ?? null,
          tool,
          args,
        }),
    },
    jobs: {
      emit: (pluginId: string, event: JobProgressPayload) =>
        tauriInvoke<void>("plugin_emit_job_progress", { pluginId, event }),
    },
    media: {
      probe: probeMedia,
      checkTools: checkMediaTools,
    },
    explorer: {
      setFileBadges: setPluginExplorerBadges,
      setBanner: setPluginExplorerBanner,
      clear: clearPluginExplorerDecorations,
    },
    events: sharedHostEventBus,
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
      walkWorkspace: (
        workspaceId: string,
        opts?: { includeIgnored?: boolean; maxDepth?: number; maxFiles?: number }
      ) =>
        tauriInvoke<PluginWalkWorkspaceResult>("plugin_fs_walk_workspace", {
          pluginId,
          workspaceId,
          includeIgnored: opts?.includeIgnored ?? false,
          maxDepth: opts?.maxDepth ?? null,
          maxFiles: opts?.maxFiles ?? null,
        }),
      hashFiles: (
        workspaceId: string,
        relPaths: string[],
        opts?: { maxBytes?: number }
      ) =>
        tauriInvoke<Record<string, string>>("plugin_fs_hash_files", {
          pluginId,
          workspaceId,
          relPaths,
          maxBytes: opts?.maxBytes ?? null,
        }),
      listDir: (workspaceId: string, relDir?: string) =>
        tauriInvoke<PluginDirEntry[]>("plugin_fs_list_dir", {
          pluginId,
          workspaceId,
          relDir: relDir ?? null,
        }),
      stat: (workspaceId: string, relPath: string) =>
        tauriInvoke<PluginPathStat>("plugin_fs_stat_path", {
          pluginId,
          workspaceId,
          relPath,
        }),
      findEnclosing: (workspaceId: string, marker: string, relDir?: string) =>
        tauriInvoke<string | null>("plugin_fs_find_enclosing", {
          pluginId,
          workspaceId,
          relDir: relDir ?? null,
          marker,
        }),
      writeUniqueText: (
        workspaceId: string,
        filename: string,
        content: string,
        opts?: { relDir?: string; fallbackStem?: string }
      ) =>
        tauriInvoke<PluginWriteUniqueResult>("plugin_fs_write_unique_text", {
          pluginId,
          workspaceId,
          relDir: opts?.relDir ?? null,
          filename,
          fallbackStem: opts?.fallbackStem ?? null,
          content,
        }),
      resolvePath: (
        workspaceId: string,
        relPath?: string,
        opts?: { createDir?: boolean }
      ) =>
        tauriInvoke<string>("plugin_fs_resolve_workspace_path", {
          pluginId,
          workspaceId,
          relPath: relPath ?? null,
          createDir: opts?.createDir ?? false,
        }),
    }),
  });

  window.__ATERVES_SDK__ = sdk;
  return sdk;
}
