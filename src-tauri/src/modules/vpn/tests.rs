use rusqlite::{params, Connection};

use super::config_parser::{
    detect_provider_guess, extract_endpoint_host, parse_wg_config, sanitize_tunnel_name,
    unique_tunnel_name,
};
use super::db::init_vpn_schema;

#[test]
fn parse_valid_full_wg_config() {
    let raw = r#"
# Comment line
; Semicolon comment
[Interface]
PrivateKey = PRIVKEY123=
Address = 10.0.0.2/32
Address = fd00::2/128
DNS = 1.1.1.1
DNS = 9.9.9.9

[Peer]
PublicKey = PUBKEY456=
PresharedKey = PSK789=
Endpoint = vpn.example.com:51820
AllowedIPs = 0.0.0.0/0, ::/0
PersistentKeepalive = 25
"#;

    let parsed = parse_wg_config(raw).expect("valid config should parse");
    assert_eq!(parsed.private_key, "PRIVKEY123=");
    assert_eq!(parsed.address, "10.0.0.2/32, fd00::2/128");
    assert_eq!(parsed.dns, "1.1.1.1, 9.9.9.9");
    assert_eq!(parsed.public_key, "PUBKEY456=");
    assert!(parsed.has_preshared_key);
    assert_eq!(parsed.endpoint, "vpn.example.com:51820");
    assert_eq!(parsed.allowed_ips, "0.0.0.0/0, ::/0");
}

#[test]
fn parse_minimal_wg_config_defaults_allowed_ips_and_psk() {
    let raw = "[interface]\nprivatekey = AAA=\n[peer]\npublickey = BBB=\n";
    let parsed = parse_wg_config(raw).expect("minimal config should parse");
    assert_eq!(parsed.private_key, "AAA=");
    assert_eq!(parsed.public_key, "BBB=");
    assert!(!parsed.has_preshared_key);
    assert_eq!(parsed.allowed_ips, "0.0.0.0/0");
    assert!(parsed.endpoint.is_empty());
    assert!(parsed.address.is_empty());
    assert!(parsed.dns.is_empty());
}

#[test]
fn parse_wg_config_keeps_first_peer_fields() {
    let raw = r#"
[Interface]
PrivateKey = PRIV=

[Peer]
PublicKey = FIRST_PUB=
Endpoint = first.example.com:51820
AllowedIPs = 10.0.0.0/24

[Peer]
PublicKey = SECOND_PUB=
Endpoint = second.example.com:51820
AllowedIPs = 192.168.0.0/24
"#;
    let parsed = parse_wg_config(raw).expect("multi-peer config should parse");
    assert_eq!(parsed.public_key, "FIRST_PUB=");
    assert_eq!(parsed.endpoint, "first.example.com:51820");
    assert_eq!(parsed.allowed_ips, "10.0.0.0/24");
}

#[test]
fn parse_invalid_wg_configs_rejected() {
    let missing_priv = "[Interface]\nAddress = 10.0.0.2/32\n[Peer]\nPublicKey = PUB=\n";
    let err = parse_wg_config(missing_priv).expect_err("missing PrivateKey must fail");
    assert!(err.contains("PrivateKey"));

    let missing_pub = "[Interface]\nPrivateKey = PRIV=\n[Peer]\nEndpoint = 1.2.3.4:51820\n";
    let err = parse_wg_config(missing_pub).expect_err("missing PublicKey must fail");
    assert!(err.contains("PublicKey"));

    assert!(parse_wg_config("").is_err());
    assert!(parse_wg_config("# only comments\n; nothing here\n").is_err());
}

#[test]
fn sanitize_tunnel_name_handles_spaces_symbols_length_and_empty() {
    assert_eq!(sanitize_tunnel_name("my_vpn-01"), "my_vpn-01");
    assert_eq!(sanitize_tunnel_name("  My.Home  VPN  "), "My-Home-VPN");
    assert_eq!(sanitize_tunnel_name("us/west@2026!#"), "uswest2026");
    assert_eq!(sanitize_tunnel_name(""), "aterves-wg");
    assert_eq!(sanitize_tunnel_name("...---___   "), "aterves-wg");

    let long = "abcdefghijklmnopqrstuvwxyz0123456789";
    let sanitized = sanitize_tunnel_name(long);
    assert_eq!(sanitized.len(), 26);
    assert_eq!(sanitized, "abcdefghijklmnopqrstuvwxyz");
}

#[test]
fn unique_tunnel_name_appends_numeric_suffix_on_collision() {
    let conn = Connection::open_in_memory().expect("open in-memory sqlite");
    init_vpn_schema(&conn).expect("init vpn schema");

    assert_eq!(unique_tunnel_name(&conn, "Office VPN"), "Office-VPN");

    conn.execute(
        "INSERT INTO vpn_profiles (id, name, tunnel_name, created_at, updated_at)
         VALUES (?1, ?2, ?3, 0, 0)",
        params!["p1", "Office", "office-vpn"],
    )
    .expect("insert first profile");

    assert_eq!(unique_tunnel_name(&conn, "Office VPN"), "Office-VPN-2");

    conn.execute(
        "INSERT INTO vpn_profiles (id, name, tunnel_name, created_at, updated_at)
         VALUES (?1, ?2, ?3, 0, 0)",
        params!["p2", "Office 2", "Office-VPN-2"],
    )
    .expect("insert second profile");

    assert_eq!(unique_tunnel_name(&conn, "Office VPN"), "Office-VPN-3");
}

#[test]
fn extract_endpoint_host_handles_ipv4_hostname_ipv6_and_empty() {
    assert_eq!(extract_endpoint_host("203.0.113.5:51820"), "203.0.113.5");
    assert_eq!(
        extract_endpoint_host("vpn.example.com:51820"),
        "vpn.example.com"
    );
    assert_eq!(
        extract_endpoint_host("[2001:db8::1]:51820"),
        "2001:db8::1"
    );
    assert_eq!(
        extract_endpoint_host("  10.0.0.1:51820  "),
        "10.0.0.1"
    );
    assert_eq!(extract_endpoint_host("bare.example.com"), "bare.example.com");
    assert_eq!(extract_endpoint_host("   "), "");
}

#[test]
fn detect_provider_guess_recognizes_known_providers() {
    assert_eq!(detect_provider_guess("OCI Tokyo", "1.2.3.4:51820"), "oracle");
    assert_eq!(
        detect_provider_guess("My Node", "jp-01.protonvpn.net:51820"),
        "proton"
    );
    assert_eq!(
        detect_provider_guess("Mullvad SE", "se-sto.relays.mullvad.net:51820"),
        "mullvad"
    );
    assert_eq!(
        detect_provider_guess("ZeroTrust", "engage.cloudflareclient.com:2408"),
        "warp"
    );
    assert_eq!(
        detect_provider_guess("Home Lab", "home.example.org:51820"),
        "custom"
    );
}
