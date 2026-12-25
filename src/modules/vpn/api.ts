import { open, save } from "@tauri-apps/plugin-dialog";
import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import type {
  VpnImportConfigReq,
  VpnIpInfo,
  VpnKeypair,
  VpnPingResult,
  VpnProfile,
  VpnRawConfig,
  VpnRuntimeStatus,
  VpnUpdateProfileReq,
} from "./types";

export const EMPTY_VPN_STATUS: VpnRuntimeStatus = {
  wireguardFound: false,
  wireguardPath: "",
  wgFound: false,
  wgPath: "",
  activeProfileId: null,
  activeProfileName: null,
  activeTunnelName: null,
  activeRegionLabel: null,
  connectionState: "disconnected",
  connectedSince: null,
  rxBytes: 0,
  txBytes: 0,
  rxBytesPerSec: 0,
  txBytesPerSec: 0,
  profiles: [],
};

export async function vpnGetRuntimeStatus(): Promise<VpnRuntimeStatus> {
  if (!isTauriRuntime()) return EMPTY_VPN_STATUS;
  return tauriInvoke<VpnRuntimeStatus>("vpn_get_runtime_status");
}

export async function vpnImportConfig(req: VpnImportConfigReq): Promise<VpnProfile> {
  if (!isTauriRuntime()) {
    throw new Error("VPN requires the Aterves desktop runtime.");
  }
  return tauriInvoke<VpnProfile>("vpn_import_config", { req });
}

export async function vpnPickConfFile(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const selected = await open({
    multiple: false,
    title: "Import WireGuard Configuration (.conf)",
    filters: [{ name: "WireGuard Config", extensions: ["conf"] }],
  });
  if (typeof selected === "string" && selected.trim()) {
    return selected;
  }
  return null;
}

export async function vpnPickExportPath(defaultName: string): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const dest = await save({
    title: "Export WireGuard Configuration",
    defaultPath: `${defaultName}.conf`,
    filters: [{ name: "WireGuard Config", extensions: ["conf"] }],
  });
  return typeof dest === "string" && dest.trim() ? dest : null;
}

export async function vpnReadConfig(id: string): Promise<VpnRawConfig> {
  return tauriInvoke<VpnRawConfig>("vpn_read_config", { id });
}

export async function vpnUpdateProfile(req: VpnUpdateProfileReq): Promise<VpnProfile> {
  return tauriInvoke<VpnProfile>("vpn_update_profile", { req });
}

export async function vpnDeleteProfile(
  id: string,
  uninstallService = true
): Promise<void> {
  return tauriInvoke<void>("vpn_delete_profile", { id, uninstallService });
}

export async function vpnAuthorizeProfile(id: string): Promise<VpnProfile> {
  return tauriInvoke<VpnProfile>("vpn_authorize_profile", { id });
}

export async function vpnUninstallService(id: string): Promise<VpnProfile> {
  return tauriInvoke<VpnProfile>("vpn_uninstall_service", { id });
}

export async function vpnConnect(id: string): Promise<VpnRuntimeStatus> {
  return tauriInvoke<VpnRuntimeStatus>("vpn_connect", { id });
}

export async function vpnDisconnect(id?: string | null): Promise<VpnRuntimeStatus> {
  return tauriInvoke<VpnRuntimeStatus>("vpn_disconnect", { id: id ?? null });
}

export async function vpnCheckIp(): Promise<VpnIpInfo> {
  return tauriInvoke<VpnIpInfo>("vpn_check_ip");
}

export async function vpnPingEndpoint(endpoint: string): Promise<VpnPingResult> {
  return tauriInvoke<VpnPingResult>("vpn_ping_endpoint", { endpoint });
}

export async function vpnGenerateKeypair(): Promise<VpnKeypair> {
  return tauriInvoke<VpnKeypair>("vpn_generate_keypair");
}

export async function vpnExportConfig(id: string, destPath: string): Promise<void> {
  return tauriInvoke<void>("vpn_export_config", { id, destPath });
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export function formatRate(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return "0 B/s";
  return `${formatBytes(bytesPerSec)}/s`;
}

export function formatUptime(connectedSince: number | null, nowSec: number): string {
  if (!connectedSince || connectedSince <= 0) return "00:00:00";
  const diff = Math.max(0, Math.floor(nowSec - connectedSince));
  const h = Math.floor(diff / 3600);
  const m = Math.floor((diff % 3600) / 60);
  const s = diff % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
