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
  createPluginDir,
  createPluginFs,
  type PluginDataFsApi,
  type PluginDirApi,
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
  createPluginOsApi,
  createPluginProcessApi,
  createPluginShellApi,
  createPluginSidecarApi,
  type OsAssociationStatus,
  type PluginBinariesInfo,
  type PluginJobsApi,
  type PluginMediaApi,
  type PluginNetApi,
  type PluginNetFetchResponse,
  type PluginOsApi,
  type PluginProcessApi,
  type PluginProcessCwd,
  type PluginProcessExecResult,
  type PluginProcessStreamEvent,
  type PluginShellApi,
  type PluginSidecarApi,
  type PluginSidecarEvent,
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
  OsAssociationStatus,
  PluginBinariesInfo,
  PluginDataFsApi,
  PluginDbApi,
  PluginDbExecResult,
  PluginDbStatement,
  PluginDialogFilter,
  PluginDialogReadResult,
  PluginDialogSaveResult,
  PluginDialogsApi,
  PluginDirApi,
  PluginDirEntry,
  PluginEventBus,
  PluginJobsApi,
  PluginMediaApi,
  PluginNetApi,
  PluginNetFetchResponse,
  PluginOsApi,
  PluginPathStat,
  PluginProcessApi,
  PluginProcessCwd,
  PluginProcessExecResult,
  PluginProcessStreamEvent,
  PluginShellApi,
  PluginSidecarApi,
  PluginSidecarEvent,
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
  sidecar: PluginSidecarApi;
  os: PluginOsApi;
  shell: PluginShellApi;
  jobs: PluginJobsApi;
  media: PluginMediaApi;
  events: PluginEventBus;
  createPluginStorage: (pluginId: string) => PluginStorageApi;
  createPluginDataFs: (pluginId: string) => PluginDataFsApi;
  createPluginDir: (pluginId: string) => PluginDirApi;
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
    sidecar: createPluginSidecarApi(),
    os: createPluginOsApi(),
    shell: createPluginShellApi(),
    jobs: createPluginJobsApi(),
    media: createPluginMediaApi(),
    events: getHostEventBus(),
    createPluginStorage,
    createPluginDataFs,
    createPluginDir,
    createPluginDb,
    createPluginFs,
  });

  window.__ATERVES_SDK__ = sdk;
  return sdk;
}
