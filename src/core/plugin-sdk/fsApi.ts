import { tauriInvoke } from "../ipc";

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

export interface PluginDataFsApi {
  readText: (relPath: string) => Promise<string>;
  writeText: (relPath: string, content: string) => Promise<void>;
  readBytes: (relPath: string) => Promise<Uint8Array>;
  writeBytes: (relPath: string, data: Uint8Array) => Promise<void>;
  remove: (relPath: string) => Promise<void>;
  list: (relDir?: string) => Promise<string[]>;
}

export interface PluginDirApi {
  getRoot: () => Promise<string>;
  listDir: (relDir?: string) => Promise<PluginDirEntry[]>;
  stat: (relPath: string) => Promise<PluginPathStat>;
  mkdir: (relDir: string) => Promise<string>;
  move: (fromRel: string, toRel: string) => Promise<void>;
  pickCustomRoot: (title?: string) => Promise<string | null>;
  open: (relPath?: string) => Promise<void>;
  reveal: (relPath?: string) => Promise<void>;
}

export interface PluginWorkspaceFsApi {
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
}

export function bytesToBase64(data: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < data.length; i += chunkSize) {
    binary += String.fromCharCode(...data.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function createPluginDataFs(pluginId: string): PluginDataFsApi {
  return {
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
  };
}

export function createPluginDir(pluginId: string): PluginDirApi {
  return {
    getRoot: () => tauriInvoke<string>("plugin_dir_get_root", { pluginId }),
    listDir: (relDir?: string) =>
      tauriInvoke<PluginDirEntry[]>("plugin_dir_list", {
        pluginId,
        relDir: relDir ?? null,
      }),
    stat: (relPath: string) =>
      tauriInvoke<PluginPathStat>("plugin_dir_stat", { pluginId, relPath }),
    mkdir: (relDir: string) =>
      tauriInvoke<string>("plugin_dir_mkdir", { pluginId, relDir }),
    move: (fromRel: string, toRel: string) =>
      tauriInvoke<void>("plugin_dir_move", { pluginId, fromRel, toRel }),
    pickCustomRoot: (title?: string) =>
      tauriInvoke<string | null>("plugin_dir_pick_custom_root", {
        pluginId,
        title: title ?? null,
      }),
    open: (relPath?: string) =>
      tauriInvoke<void>("plugin_dir_open", {
        pluginId,
        relPath: relPath ?? null,
      }),
    reveal: (relPath?: string) =>
      tauriInvoke<void>("plugin_dir_reveal", {
        pluginId,
        relPath: relPath ?? null,
      }),
  };
}

export function createPluginFs(pluginId: string): PluginWorkspaceFsApi {
  return {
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
  };
}
