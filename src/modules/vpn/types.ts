export type VpnProvider = "oracle" | "proton" | "warp" | "mullvad" | "vps" | "custom";

export type VpnServiceState =
  | "running"
  | "starting"
  | "stopping"
  | "stopped"
  | "not_installed";

export type VpnConnectionState =
  | "disconnected"
  | "connecting"
  | "connected"
  | "disconnecting";

export interface VpnProfile {
  id: string;
  name: string;
  tunnelName: string;
  provider: string;
  regionLabel: string;
  endpoint: string;
  address: string;
  dns: string;
  allowedIps: string;
  publicKey: string;
  hasPresharedKey: boolean;
  configPath: string;
  note: string;
  serviceInstalled: boolean;
  aclGranted: boolean;
  serviceState: VpnServiceState;
  connected: boolean;
  lastConnectedAt: number;
  createdAt: number;
  updatedAt: number;
}

export interface VpnRuntimeStatus {
  wireguardFound: boolean;
  wireguardPath: string;
  wgFound: boolean;
  wgPath: string;
  activeProfileId: string | null;
  activeProfileName: string | null;
  activeTunnelName: string | null;
  activeRegionLabel: string | null;
  connectionState: VpnConnectionState;
  connectedSince: number | null;
  rxBytes: number;
  txBytes: number;
  rxBytesPerSec: number;
  txBytesPerSec: number;
  profiles: VpnProfile[];
}

export interface VpnRawConfig {
  id: string;
  tunnelName: string;
  rawConfig: string;
}

export interface VpnIpInfo {
  ip: string;
  country: string;
  countryCode: string;
  city: string;
  isp: string;
  latencyMs: number;
}

export interface VpnPingResult {
  host: string;
  reachable: boolean;
  latencyMs: number | null;
  error: string | null;
}

export interface VpnKeypair {
  privateKey: string;
  publicKey: string;
  presharedKey: string;
}

export interface VpnImportConfigReq {
  filePath?: string;
  rawConfig?: string;
  name?: string;
  provider?: string;
  regionLabel?: string;
  note?: string;
}

export interface VpnUpdateProfileReq {
  id: string;
  name?: string;
  provider?: string;
  regionLabel?: string;
  note?: string;
  rawConfig?: string;
}
