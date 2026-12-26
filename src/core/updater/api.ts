import { isTauriRuntime, tauriInvoke } from "../ipc";

export type UpdateChannel = "stable" | "prerelease";

export type UpdatePhase =
  | "idle"
  | "checking"
  | "available"
  | "downloading"
  | "ready"
  | "applying"
  | "error";

export interface UpdateReleaseInfo {
  version: string;
  tag: string;
  channel: string;
  publishedAt: string;
  notes: string;
  releaseUrl: string;
  installerSize: number;
  installerSha256: string;
}

export interface UpdaterStatusDto {
  currentVersion: string;
  channel: UpdateChannel;
  applyOnQuit: boolean;
  isDevBuild: boolean;
  signingConfigured: boolean;
  phase: UpdatePhase;
  release: UpdateReleaseInfo | null;
  downloadedBytes: number;
  totalBytes: number;
  progressPercent: number;
  lastCheckedAt: number | null;
  error: string | null;
}

export interface PostUpdateNotice {
  ok: boolean;
  version: string;
  previousVersion: string | null;
  error: string | null;
  timestamp: number;
}

export const FALLBACK_UPDATER_STATUS: UpdaterStatusDto = {
  currentVersion: "0.1.0",
  channel: "prerelease",
  applyOnQuit: true,
  isDevBuild: true,
  signingConfigured: false,
  phase: "idle",
  release: null,
  downloadedBytes: 0,
  totalBytes: 0,
  progressPercent: 0,
  lastCheckedAt: null,
  error: null,
};

export async function updaterGetStatusApi(): Promise<UpdaterStatusDto> {
  if (!isTauriRuntime()) return FALLBACK_UPDATER_STATUS;
  return tauriInvoke<UpdaterStatusDto>("updater_get_status");
}

export async function updaterSyncSettingsApi(params: {
  channel?: UpdateChannel;
  applyOnQuit?: boolean;
}): Promise<UpdaterStatusDto> {
  if (!isTauriRuntime()) {
    return {
      ...FALLBACK_UPDATER_STATUS,
      channel: params.channel ?? FALLBACK_UPDATER_STATUS.channel,
      applyOnQuit: params.applyOnQuit ?? FALLBACK_UPDATER_STATUS.applyOnQuit,
    };
  }
  return tauriInvoke<UpdaterStatusDto>("updater_sync_settings", {
    channel: params.channel ?? null,
    applyOnQuit: params.applyOnQuit ?? null,
  });
}

export async function updaterConsumePostUpdateNoticeApi(): Promise<PostUpdateNotice | null> {
  if (!isTauriRuntime()) return null;
  return tauriInvoke<PostUpdateNotice | null>("updater_consume_post_update_notice");
}

export async function updaterCheckNowApi(
  channelOverride?: UpdateChannel
): Promise<UpdaterStatusDto> {
  if (!isTauriRuntime()) return FALLBACK_UPDATER_STATUS;
  return tauriInvoke<UpdaterStatusDto>("updater_check_now", {
    channelOverride: channelOverride ?? null,
  });
}

export async function updaterDownloadUpdateApi(): Promise<UpdaterStatusDto> {
  if (!isTauriRuntime()) return FALLBACK_UPDATER_STATUS;
  return tauriInvoke<UpdaterStatusDto>("updater_download_update");
}

export async function updaterCancelDownloadApi(): Promise<UpdaterStatusDto> {
  if (!isTauriRuntime()) return FALLBACK_UPDATER_STATUS;
  return tauriInvoke<UpdaterStatusDto>("updater_cancel_download");
}

export async function updaterApplyNowApi(relaunch = true): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("updater_apply_now", { relaunch });
}
