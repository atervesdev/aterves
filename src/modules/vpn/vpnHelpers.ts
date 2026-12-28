export const PROVIDER_OPTIONS = [
  { value: "oracle", label: "Oracle Cloud (OCI)" },
  { value: "proton", label: "Proton VPN" },
  { value: "warp", label: "Cloudflare WARP" },
  { value: "mullvad", label: "Mullvad" },
  { value: "vps", label: "Self-Hosted VPS" },
  { value: "custom", label: "Custom WireGuard" },
];

export const PROVIDER_BADGE: Record<string, string> = {
  oracle: "OCI",
  proton: "PROTON",
  warp: "WARP",
  mullvad: "MULLVAD",
  vps: "VPS",
  custom: "WG",
};

export function getProviderBadge(provider: string): string {
  return PROVIDER_BADGE[provider] || "WG";
}

export function maskWireguardSecrets(raw: string): string {
  return raw
    .split("\n")
    .map((line) => {
      const m = line.match(/^(\s*(?:PrivateKey|PresharedKey)\s*=\s*)(.+)$/i);
      if (!m) return line;
      return `${m[1]}••••••••••••••••••••••••••••••••••••••••••••`;
    })
    .join("\n");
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
