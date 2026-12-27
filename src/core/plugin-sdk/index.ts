import {
  createPluginEventBus,
  getHostEventBus,
  type PluginEventBus,
} from "./eventBus";
import {
  createPluginDb,
  createPluginStorage,
  type PluginDbApi,
  type PluginDbExecResult,
  type PluginDbStatement,
  type PluginStorageApi,
} from "./storageApi";
import {
  createPluginDataFs,
  createPluginFs,
  type PluginDataFsApi,
  type PluginDirEntry,
  type PluginPathStat,
  type PluginWalkWorkspaceResult,
  type PluginWalkedFile,
  type PluginWorkspaceFsApi,
  type PluginWriteUniqueResult,
} from "./fsApi";
import {
  createPluginJobsApi,
  createPluginMediaApi,
  createPluginNetApi,
  createPluginProcessApi,
  createPluginShellApi,
  type PluginBinariesInfo,
  type PluginJobsApi,
  type PluginMediaApi,
  type PluginNetApi,
  type PluginNetFetchResponse,
  type PluginProcessApi,
  type PluginProcessCwd,
  type PluginProcessExecResult,
  type PluginProcessStreamEvent,
  type PluginShellApi,
} from "./processAndShellApi";
import {
  createPluginUiHostSurface,
  type PluginDialogFilter,
  type PluginDialogReadResult,
  type PluginDialogSaveResult,
  type PluginDialogsApi,
  type PluginUiHostSurface,
} from "./uiAndDialogsApi";

export { createPluginEventBus, getHostEventBus };

export type {
  PluginBinariesInfo,
  PluginDataFsApi,
  PluginDbApi,
  PluginDbExecResult,
  PluginDbStatement,
  PluginDialogFilter,
  PluginDialogReadResult,
  PluginDialogSaveResult,
  PluginDialogsApi,
  PluginDirEntry,
  PluginEventBus,
  PluginJobsApi,
  PluginMediaApi,
  PluginNetApi,
  PluginNetFetchResponse,
  PluginPathStat,
  PluginProcessApi,
  PluginProcessCwd,
  PluginProcessExecResult,
  PluginProcessStreamEvent,
  PluginShellApi,
  PluginStorageApi,
  PluginUiHostSurface,
  PluginWalkWorkspaceResult,
  PluginWalkedFile,
  PluginWorkspaceFsApi,
  PluginWriteUniqueResult,
};

export interface AtervesHostSdk extends PluginUiHostSurface {
  apiVersion: 1;
  net: PluginNetApi;
  process: PluginProcessApi;
  shell: PluginShellApi;
  jobs: PluginJobsApi;
  media: PluginMediaApi;
  events: PluginEventBus;
  createPluginStorage: (pluginId: string) => PluginStorageApi;
  createPluginDataFs: (pluginId: string) => PluginDataFsApi;
  createPluginDb: (pluginId: string) => PluginDbApi;
  createPluginFs: (pluginId: string) => PluginWorkspaceFsApi;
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
    apiVersion: 1,
    ...createPluginUiHostSurface(),
    net: createPluginNetApi(),
    process: createPluginProcessApi(),
    shell: createPluginShellApi(),
    jobs: createPluginJobsApi(),
    media: createPluginMediaApi(),
    events: getHostEventBus(),
    createPluginStorage,
    createPluginDataFs,
    createPluginDb,
    createPluginFs,
  });

  window.__ATERVES_SDK__ = sdk;
  return sdk;
}
