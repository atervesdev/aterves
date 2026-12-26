import { listen } from "@tauri-apps/api/event";
import { isTauriRuntime } from "../ipc";
import { savePreference } from "../../modules/preferences/api";
import { notify, notifyError, notifyInfo, notifySuccess } from "../notifications";
import {
  FALLBACK_UPDATER_STATUS,
  updaterApplyNowApi,
  updaterCancelDownloadApi,
  updaterCheckNowApi,
  updaterConsumePostUpdateNoticeApi,
  updaterDownloadUpdateApi,
  updaterGetStatusApi,
  updaterSyncSettingsApi,
  type PostUpdateNotice,
  type UpdateChannel,
  type UpdaterStatusDto,
} from "./api";

export interface UpdaterStoreState {
  status: UpdaterStatusDto;
  hydrated: boolean;
  autoCheck: boolean;
  autoDownload: boolean;
  applyOnQuit: boolean;
  channel: UpdateChannel;
  skippedVersion: string;
  lastPostUpdateNotice: PostUpdateNotice | null;
}

const STARTUP_CHECK_DELAY_MS = 8_000;
const PERIODIC_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

let state: UpdaterStoreState = {
  status: FALLBACK_UPDATER_STATUS,
  hydrated: false,
  autoCheck: true,
  autoDownload: true,
  applyOnQuit: true,
  channel: "prerelease",
  skippedVersion: "",
  lastPostUpdateNotice: null,
};

const listeners = new Set<() => void>();
let lifecycleStarted = false;
let startupTimer: number | null = null;
let periodicTimer: number | null = null;
let unlistenEvent: (() => void) | null = null;
let toastedReadyVersion: string | null = null;
let toastedAvailableVersion: string | null = null;
let userConfiguredChannel = false;
let restartRequestHandler: (() => void) | null = null;

function emit() {
  state = { ...state };
  listeners.forEach((fn) => fn());
}

export function subscribeUpdater(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getUpdaterState(): UpdaterStoreState {
  return state;
}

export function registerUpdaterRestartHandler(handler: (() => void) | null): void {
  restartRequestHandler = handler;
}

export function requestRestartToUpdate(): void {
  if (state.status.phase !== "ready") return;
  if (restartRequestHandler) {
    restartRequestHandler();
  } else {
    void applyStagedUpdateNow(true);
  }
}

function maybeNotifyReady(dto: UpdaterStatusDto) {
  if (dto.phase !== "ready" || !dto.release) return;
  const ver = dto.release.version;
  if (toastedReadyVersion === ver) return;
  toastedReadyVersion = ver;

  const quitHint = state.applyOnQuit
    ? "Restart now, or close Aterves to install automatically."
    : "Click Restart & Update whenever you're ready.";

  notify({
    level: "success",
    category: "system",
    source: "Updater",
    title: `Aterves v${ver} is ready`,
    message: quitHint,
    dedupeKey: "aterves-update-ready",
    sticky: true,
    actions: [
      {
        label: "Restart & Update",
        accent: true,
        run: () => requestRestartToUpdate(),
      },
      {
        label: "Later",
        run: () => {},
      },
    ],
  });
}

function applyBackendStatus(dto: UpdaterStatusDto) {
  const nextChannel = userConfiguredChannel ? state.channel : dto.channel;
  state = {
    ...state,
    status: dto,
    hydrated: true,
    channel: nextChannel,
    applyOnQuit: dto.applyOnQuit,
  };
  emit();
  maybeNotifyReady(dto);
}

export function hydrateUpdaterPreferences(prefs: Record<string, string>): void {
  const nextAutoCheck =
    prefs.updaterAutoCheck === "false"
      ? false
      : prefs.updaterAutoCheck === "true"
      ? true
      : state.autoCheck;

  const nextAutoDownload =
    prefs.updaterAutoDownload === "false"
      ? false
      : prefs.updaterAutoDownload === "true"
      ? true
      : state.autoDownload;

  const nextApplyOnQuit =
    prefs.updaterApplyOnQuit === "false"
      ? false
      : prefs.updaterApplyOnQuit === "true"
      ? true
      : state.applyOnQuit;

  let nextChannel = state.channel;
  if (prefs.updaterChannel === "stable" || prefs.updaterChannel === "prerelease") {
    nextChannel = prefs.updaterChannel;
    userConfiguredChannel = true;
  }

  const nextSkipped =
    typeof prefs.updaterSkippedVersion === "string"
      ? prefs.updaterSkippedVersion.trim()
      : state.skippedVersion;

  state = {
    ...state,
    autoCheck: nextAutoCheck,
    autoDownload: nextAutoDownload,
    applyOnQuit: nextApplyOnQuit,
    channel: nextChannel,
    skippedVersion: nextSkipped,
  };
  emit();

  if (isTauriRuntime()) {
    void updaterSyncSettingsApi({
      channel: userConfiguredChannel ? nextChannel : undefined,
      applyOnQuit: nextApplyOnQuit,
    })
      .then((dto) => applyBackendStatus(dto))
      .catch((err) => console.warn("[updater] failed syncing settings:", err));
  }
}

export async function checkForUpdates(opts?: { silent?: boolean }): Promise<UpdaterStatusDto> {
  const silent = opts?.silent ?? false;
  try {
    const dto = await updaterCheckNowApi(state.channel);
    applyBackendStatus(dto);

    if (dto.phase === "error") {
      if (!silent && dto.error) {
        notifyError("Update check failed", dto.error, {
          category: "system",
          source: "Updater",
          dedupeKey: "aterves-update-error",
        });
      }
      return dto;
    }

    if (dto.phase === "available" && dto.release) {
      const ver = dto.release.version;
      const isSkipped = silent && state.skippedVersion === ver;

      if (!isSkipped && state.autoDownload) {
        return await downloadAvailableUpdate({ silent });
      }

      if (!isSkipped && (!silent || toastedAvailableVersion !== ver)) {
        toastedAvailableVersion = ver;
        notify({
          level: "info",
          category: "system",
          source: "Updater",
          title: `Aterves v${ver} is available`,
          message: "Download in the background and install seamlessly on restart.",
          dedupeKey: "aterves-update-available",
          durationMs: 9000,
          actions: [
            {
              label: "Download",
              accent: true,
              run: () => void downloadAvailableUpdate({ silent: false }),
            },
            {
              label: "Skip",
              run: () => setUpdaterSkippedVersion(ver),
            },
          ],
        });
      }
      return dto;
    }

    if (dto.phase === "ready" && !silent) {
      // Force toast again when user explicitly clicked Check for Updates.
      toastedReadyVersion = null;
      maybeNotifyReady(dto);
      return dto;
    }

    if (dto.phase === "idle" && !silent) {
      notifyInfo(`Aterves v${dto.currentVersion} is up to date`, {
        message: `No newer ${
          state.channel === "prerelease" ? "pre-release or stable" : "stable"
        } build found.`,
        category: "system",
        source: "Updater",
        dedupeKey: "aterves-update-up-to-date",
      });
    }

    return dto;
  } catch (err) {
    if (!silent) {
      notifyError("Update check failed", err, {
        category: "system",
        source: "Updater",
        dedupeKey: "aterves-update-error",
      });
    }
    return state.status;
  }
}

export async function downloadAvailableUpdate(opts?: {
  silent?: boolean;
}): Promise<UpdaterStatusDto> {
  const silent = opts?.silent ?? false;
  try {
    const dto = await updaterDownloadUpdateApi();
    applyBackendStatus(dto);
    if (dto.phase === "error" && dto.error && !silent) {
      notifyError("Update download failed", dto.error, {
        category: "system",
        source: "Updater",
        dedupeKey: "aterves-update-error",
      });
    }
    return dto;
  } catch (err) {
    if (!silent) {
      notifyError("Update download failed", err, {
        category: "system",
        source: "Updater",
        dedupeKey: "aterves-update-error",
      });
    }
    return state.status;
  }
}

export async function cancelUpdateDownload(): Promise<void> {
  try {
    const dto = await updaterCancelDownloadApi();
    applyBackendStatus(dto);
  } catch (err) {
    console.warn("[updater] failed to cancel download:", err);
  }
}

export async function applyStagedUpdateNow(relaunch = true): Promise<void> {
  try {
    await updaterApplyNowApi(relaunch);
  } catch (err) {
    notifyError("Could not apply update", err, {
      category: "system",
      source: "Updater",
      dedupeKey: "aterves-update-error",
    });
  }
}

export function setUpdaterAutoCheck(enabled: boolean): void {
  state = { ...state, autoCheck: enabled };
  emit();
  void savePreference("updaterAutoCheck", String(enabled));
}

export function setUpdaterAutoDownload(enabled: boolean): void {
  state = { ...state, autoDownload: enabled };
  emit();
  void savePreference("updaterAutoDownload", String(enabled));
}

export function setUpdaterApplyOnQuit(enabled: boolean): void {
  state = { ...state, applyOnQuit: enabled };
  emit();
  void savePreference("updaterApplyOnQuit", String(enabled));
  if (isTauriRuntime()) {
    void updaterSyncSettingsApi({ applyOnQuit: enabled })
      .then((dto) => applyBackendStatus(dto))
      .catch((err) => console.warn("[updater] failed syncing applyOnQuit:", err));
  }
}

export function setUpdaterChannel(channel: UpdateChannel): void {
  userConfiguredChannel = true;
  state = { ...state, channel };
  emit();
  void savePreference("updaterChannel", channel);
  if (isTauriRuntime()) {
    void updaterSyncSettingsApi({ channel })
      .then((dto) => applyBackendStatus(dto))
      .catch((err) => console.warn("[updater] failed syncing channel:", err));
  }
}

export function setUpdaterSkippedVersion(version: string): void {
  const cleaned = version.trim();
  state = { ...state, skippedVersion: cleaned };
  emit();
  void savePreference("updaterSkippedVersion", cleaned);
}

export function initUpdaterLifecycle(): void {
  if (lifecycleStarted) return;
  lifecycleStarted = true;

  if (!isTauriRuntime()) {
    state = { ...state, hydrated: true };
    emit();
    return;
  }

  void listen<UpdaterStatusDto>("aterves://updater-state", (event) => {
    if (event.payload) {
      applyBackendStatus(event.payload);
    }
  })
    .then((fn) => {
      unlistenEvent = fn;
    })
    .catch((err) => console.warn("[updater] failed listening to updater-state:", err));

  void updaterGetStatusApi()
    .then((dto) => {
      applyBackendStatus(dto);
    })
    .catch((err) => console.warn("[updater] failed hydrating status:", err));

  void updaterConsumePostUpdateNoticeApi()
    .then((notice) => {
      if (!notice) return;
      state = { ...state, lastPostUpdateNotice: notice };
      emit();
      if (notice.ok) {
        const fromText = notice.previousVersion
          ? `Upgraded from v${notice.previousVersion}.`
          : "You're now running the latest build.";
        notifySuccess(`Updated to Aterves v${notice.version}`, {
          message: fromText,
          category: "system",
          source: "Updater",
          dedupeKey: "aterves-post-update-notice",
        });
      } else {
        notifyError(
          "Previous auto-update did not finish",
          notice.error || "Your previous version was preserved automatically.",
          {
            category: "system",
            source: "Updater",
            dedupeKey: "aterves-post-update-notice",
          }
        );
      }
    })
    .catch((err) => console.warn("[updater] failed reading post-update notice:", err));

  startupTimer = window.setTimeout(() => {
    if (state.autoCheck && state.status.signingConfigured) {
      void checkForUpdates({ silent: true });
    }
  }, STARTUP_CHECK_DELAY_MS);

  periodicTimer = window.setInterval(() => {
    if (state.autoCheck && state.status.signingConfigured) {
      void checkForUpdates({ silent: true });
    }
  }, PERIODIC_CHECK_INTERVAL_MS);
}

export function teardownUpdaterLifecycle(): void {
  if (startupTimer !== null) {
    window.clearTimeout(startupTimer);
    startupTimer = null;
  }
  if (periodicTimer !== null) {
    window.clearInterval(periodicTimer);
    periodicTimer = null;
  }
  unlistenEvent?.();
  unlistenEvent = null;
  lifecycleStarted = false;
}
