import { listen } from "@tauri-apps/api/event";
import { isTauriRuntime, tauriInvoke } from "../ipc";
import {
  checkMediaTools,
  probeMedia,
  type JobProgressPayload,
  type MediaToolsStatus,
} from "../mediaApi";

export interface PluginNetFetchResponse {
  status: number;
  finalUrl: string;
  contentType: string;
  body: string;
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

export interface PluginNetApi {
  fetchText: (
    pluginId: string,
    url: string,
    opts?: { timeoutMs?: number }
  ) => Promise<PluginNetFetchResponse>;
}

export interface PluginProcessApi {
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
}

export interface PluginShellApi {
  openExternal: (pluginId: string, url: string) => Promise<void>;
  openTerminal: (
    pluginId: string,
    workspaceId: string,
    tool: string,
    args: string[],
    opts?: { relDir?: string; enclosingMarker?: string }
  ) => Promise<string>;
}

export interface PluginJobsApi {
  emit: (pluginId: string, event: JobProgressPayload) => Promise<void>;
}

export interface PluginMediaApi {
  probe: typeof probeMedia;
  checkTools: typeof checkMediaTools;
}

export interface PluginSidecarEvent {
  pluginId: string;
  sidecar: string;
  kind: "stdout" | "stderr" | "exit" | "error";
  line?: string;
  exitCode?: number;
  message?: string;
}

export interface PluginSidecarApi {
  start: (pluginId: string, name: string, args?: string[]) => Promise<void>;
  send: (pluginId: string, name: string, line: string) => Promise<void>;
  stop: (pluginId: string, name: string) => Promise<void>;
  onEvent: (
    pluginId: string,
    name: string,
    handler: (ev: PluginSidecarEvent) => void
  ) => () => void;
}

export interface OsAssociationStatus {
  magnetRegistered: boolean;
  torrentRegistered: boolean;
  supported: boolean;
}

export interface PluginOsApi {
  getAssociationStatus: () => Promise<OsAssociationStatus>;
  setMagnetAssociation: (enabled: boolean) => Promise<OsAssociationStatus>;
  setTorrentAssociation: (enabled: boolean) => Promise<OsAssociationStatus>;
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

export function createPluginNetApi(): PluginNetApi {
  return {
    fetchText: (pluginId: string, url: string, opts?: { timeoutMs?: number }) =>
      tauriInvoke<PluginNetFetchResponse>("plugin_net_fetch_text", {
        pluginId,
        url,
        timeoutMs: opts?.timeoutMs ?? null,
      }),
  };
}

export function createPluginProcessApi(): PluginProcessApi {
  return {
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
  };
}

export function createPluginShellApi(): PluginShellApi {
  return {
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
  };
}

export function createPluginJobsApi(): PluginJobsApi {
  return {
    emit: (pluginId: string, event: JobProgressPayload) =>
      tauriInvoke<void>("plugin_emit_job_progress", { pluginId, event }),
  };
}

export function createPluginMediaApi(): PluginMediaApi {
  return {
    probe: probeMedia,
    checkTools: checkMediaTools,
  };
}

const sidecarEventHandlers = new Map<string, Set<(ev: PluginSidecarEvent) => void>>();
let sidecarListenerPromise: Promise<void> | null = null;

function ensureSidecarListener(): Promise<void> {
  if (!isTauriRuntime()) return Promise.resolve();
  if (!sidecarListenerPromise) {
    sidecarListenerPromise = listen<PluginSidecarEvent>(
      "aterves://plugin-sidecar-event",
      (event) => {
        const payload = event.payload;
        if (!payload?.pluginId || !payload?.sidecar) return;
        const key = `${payload.pluginId}::${payload.sidecar}`;
        const set = sidecarEventHandlers.get(key);
        if (!set) return;
        for (const handler of set) {
          handler(payload);
        }
      }
    )
      .then(() => undefined)
      .catch((err) => {
        sidecarListenerPromise = null;
        console.error("[sdk:sidecar] failed to listen to sidecar events:", err);
      });
  }
  return sidecarListenerPromise;
}

export function createPluginSidecarApi(): PluginSidecarApi {
  return {
    start: async (pluginId: string, name: string, args?: string[]) => {
      await ensureSidecarListener();
      await tauriInvoke<void>("plugin_sidecar_start", {
        pluginId,
        name,
        args: args ?? null,
      });
    },
    send: (pluginId: string, name: string, line: string) =>
      tauriInvoke<void>("plugin_sidecar_send", { pluginId, name, line }),
    stop: (pluginId: string, name: string) =>
      tauriInvoke<void>("plugin_sidecar_stop", { pluginId, name }),
    onEvent: (
      pluginId: string,
      name: string,
      handler: (ev: PluginSidecarEvent) => void
    ) => {
      void ensureSidecarListener();
      const key = `${pluginId}::${name}`;
      let set = sidecarEventHandlers.get(key);
      if (!set) {
        set = new Set();
        sidecarEventHandlers.set(key, set);
      }
      set.add(handler);
      return () => {
        set?.delete(handler);
        if (set && set.size === 0) {
          sidecarEventHandlers.delete(key);
        }
      };
    },
  };
}

export function createPluginOsApi(): PluginOsApi {
  return {
    getAssociationStatus: () =>
      tauriInvoke<OsAssociationStatus>("get_os_association_status"),
    setMagnetAssociation: (enabled: boolean) =>
      tauriInvoke<OsAssociationStatus>("set_magnet_association", { enabled }),
    setTorrentAssociation: (enabled: boolean) =>
      tauriInvoke<OsAssociationStatus>("set_torrent_association", { enabled }),
  };
}
