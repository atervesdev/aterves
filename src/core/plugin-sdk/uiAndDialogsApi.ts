import React from "react";
import ReactDOM from "react-dom";
import * as jsxRuntime from "react/jsx-runtime";
import { convertFileSrc } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import * as UI from "../ui";
import { ZineKanjiStamp } from "../components/ZineArt";
import { resolvePluginIcon } from "../pluginIcons";
import { isTauriRuntime, tauriInvoke } from "../ipc";
import {
  notify,
  notifyError,
  notifyInfo,
  notifySuccess,
  notifyWarning,
} from "../notifications";
import {
  formatDateTime,
  formatUserDateTime,
  timeZoneForCity,
} from "../formatting";
import {
  isCityPreference,
  isCurrencyPreference,
  REGIONAL_CITIES,
  REGIONAL_CURRENCIES,
} from "../regional";
import { computeLineDiff, formatUnifiedPatch } from "../diff";
import {
  clearPluginExplorerDecorations,
  setPluginExplorerBadges,
  setPluginExplorerBanner,
  type ExplorerBanner,
  type ExplorerFileBadge,
} from "../explorerDecorations";
import { isModuleEnabled } from "../registry";
import { fetchHomeCurrency } from "../../modules/home/api";
import { addMoodboardTextItem, listMoodboards } from "../../modules/moodboard/api";
import { flickToAshtray } from "../../modules/ashtray/api";
import type { AtervesPlugin, WorkspaceEntry } from "../types";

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

export interface PluginDialogsApi {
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
}

export interface PluginUiHostSurface {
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
  dialogs: PluginDialogsApi;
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
}

export function createPluginDialogsApi(): PluginDialogsApi {
  return {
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
  };
}

export function createPluginUiHostSurface(): PluginUiHostSurface {
  return {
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
    dialogs: createPluginDialogsApi(),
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
    explorer: {
      setFileBadges: setPluginExplorerBadges,
      setBanner: setPluginExplorerBanner,
      clear: clearPluginExplorerDecorations,
    },
  };
}
