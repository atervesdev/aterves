# PLG.33 — VPN (`通信`)

> System-wide WireGuard VPN controller for Aterves on Windows.

---

## Implemented (Current Status)

- **Profile Management (`vpn_profiles` in SQLite):**
  - Import standard WireGuard `.conf` files from disk or paste raw config text.
  - Parse & validate `[Interface]` / `[Peer]` fields (`Address`, `DNS`, `Endpoint`, `AllowedIPs`, `PublicKey`, `PresharedKey`).
  - Edit display name, provider tag (`OCI`, `PROTON`, `WARP`, `MULLVAD`, `VPS`, `WG`), region label, notes, and raw `.conf` (with `PrivateKey` / `PresharedKey` masked by default).
  - Export `.conf` files and delete profiles (with optional Windows tunnel service cleanup).
- **Windows Tunnel Orchestration (Zero-UAC Daily Toggle):**
  - Auto-detects official WireGuard for Windows (`wireguard.exe` / `wg.exe`) with configurable path override (`wireguardPath` preference).
  - One-time elevated setup registers `WireGuardTunnel$<name>` via `/installtunnelservice` and grants the current Windows user SID start/stop/query ACL (`sc.exe sdset`), keeping Aterves unelevated.
  - Daily Connect / Disconnect runs via non-elevated `sc.exe start` / `sc.exe stop`, automatically stopping any other active Aterves-managed tunnel before connecting.
- **Telemetry & Tools:**
  - Live Rx/Tx bytes and throughput sparkline via native Win32 `GetIfTable2` (`windows-sys`), requiring no admin privileges.
  - Public exit IP, country/city, and ISP lookup (`vpn_check_ip`), plus per-profile endpoint ICMP latency ping (`vpn_ping_endpoint`).
  - StatusBar pill (`VpnStatusPill`), Sidebar indicator, Command Palette actions, and global shortcut (`Alt+V`).
  - Built-in **Setup Guide** with customizable Ubuntu / Oracle Cloud bash script generator and local `wg.exe` Curve25519 keypair generator.

---

## Not Yet Implemented (Planned / Deferred)

### 1. Server Provisioning & Remote Setup *(External — Pending)*
- [ ] **Oracle Cloud (OCI) Always Free VM setup:** Account signup hit an Oracle account-creation error and was skipped for now. Once an OCI account (or another Ubuntu/Debian VPS) is available, follow the built-in **Setup Guide** tab in `PLG.33` to provision WireGuard and import the generated `.conf`.
- [ ] **In-app SSH / One-Click VPS Provisioning:** Currently the Setup Guide generates a copy-paste bash script; automated SSH deployment, multi-peer server management, and remote peer revocation are not yet implemented.

### 2. Security & Encryption Enhancements
- [ ] **Encrypt `.conf` Private Keys via `PLG.31` Vault:** Currently `.conf` files are stored in `.aterves/vpn/<tunnel_name>.conf` because `WireGuardTunnel$<name>` reads the `.conf` path directly. Encrypting configs at rest with Vault (`Argon2id` + `XChaCha20-Poly1305`) and materializing them only during registration/editing is not yet implemented.
- [ ] **Kill Switch / Firewall Leak Guard:** Blocking non-VPN outbound traffic if the tunnel drops unexpectedly (e.g., via Windows Filtering Platform / firewall rules) is not yet implemented.
- [ ] **IPv6 & DNS Leak Test:** Dedicated IPv6/DNS leak verification beyond the single IPv4/public IP geolocation check is not yet implemented.
- [ ] **WireGuard Handshake & Peer Diagnostics (`wg show`):** Reading exact last-handshake timestamps and negotiated endpoint IPs from WireGuard's privileged control pipe requires an elevated helper service and is not yet implemented (current telemetry reads Windows service state + Win32 `GetIfTable2` adapter counters instead).

### 3. Routing, Proxy & Alternative Backends
- [ ] **Per-App / Aterves-Only Proxy Mode (`wireproxy` / `sing-box`):** Zero-admin user-space SOCKS5/HTTP proxy mode (with optional Windows System Proxy toggle via `winreg` and automatic routing for `PLG.12` `yt-dlp`, `PLG.13` AI, and `PLG.28` Bookmarks) is not yet implemented.
- [ ] **DPI / Censorship-Resistant Protocols:** `sing-box` (VLESS + Reality over TCP/443) and AmneziaWG obfuscation for ISPs that throttle or block standard WireGuard UDP are not yet implemented.
- [ ] **Tailscale / Headscale Exit Node Backend:** Optional integration with `tailscale` CLI / local daemon for zero-port-forwarding exit nodes is not yet implemented.
- [ ] **Split-Tunneling Helper UI:** Visual editor for `AllowedIPs` presets (Full Tunnel `0.0.0.0/0`, LAN-excluded, or custom CIDR allow/exclude lists) is not yet implemented (currently edited manually in the raw `.conf` tab).

### 4. Convenience & UX Features
- [ ] **Auto-Connect on Launch / Reconnect Watchdog:** Automatically connecting a default profile when Aterves starts or reconnecting after sleep/wake is not yet implemented.
- [ ] **QR Code Export / Import:** Rendering a scannable WireGuard QR code for mobile devices or importing a `.conf` from a QR image is not yet implemented.
- [ ] **Settings → External Tools Row for `wireguard.exe`:** Currently `wireguardPath` is configurable inside `PLG.33` → **Setup Guide**; mirroring it in **Settings → External Tools** (`ToolsPage.tsx`) alongside `ffmpeg`, `ffprobe`, and `yt-dlp` is not yet implemented.
- [ ] **Home Overview Telemetry Widget:** Compact VPN status/exit-IP strip on the Home Overview tab (`概観`) is not yet implemented.
- [ ] **Non-Windows Support (macOS / Linux):** Backend service orchestration and `GetIfTable2` adapter stats currently target Windows only; `wg-quick` / NetworkManager support for Linux/macOS is not yet implemented.
