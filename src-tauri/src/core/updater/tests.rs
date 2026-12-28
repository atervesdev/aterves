use std::cmp::Ordering;
use std::fs;

use base64::engine::general_purpose::STANDARD as BASE64_STD;
use base64::Engine;
use ed25519_dalek::{Signer, SigningKey};
use reqwest::Url;
use sha2::{Digest, Sha256};

use super::releases::select_best_manifest;
use super::verify::is_valid_installer_filename;
use super::*;

fn sample_manifest(version: &str, channel: &str, sha256: &str, size: u64) -> ReleaseManifest {
    ReleaseManifest {
        schema_version: 1,
        version: version.to_string(),
        tag: format!("v{version}"),
        channel: channel.to_string(),
        published_at: "2026-12-26T00:00:00Z".to_string(),
        notes: "Bug fixes".to_string(),
        installer: InstallerArtifact {
            filename: format!("aterves-setup-{version}.exe"),
            size,
            sha256: sha256.to_string(),
        },
        signature: String::new(),
    }
}

#[test]
fn semver_ordering_matches_prerelease_rules() {
    assert_eq!(
        compare_semver("0.1.0-alpha.2", "0.1.0-alpha.1"),
        Ordering::Greater
    );
    assert_eq!(
        compare_semver("0.1.0-alpha.10", "0.1.0-alpha.2"),
        Ordering::Greater
    );
    assert_eq!(
        compare_semver("0.1.0-beta.1", "0.1.0-alpha.99"),
        Ordering::Greater
    );
    assert_eq!(compare_semver("0.1.0", "0.1.0-alpha.1"), Ordering::Greater);
    assert_eq!(compare_semver("0.1.0-alpha.1", "0.1.0"), Ordering::Less);
    assert_eq!(compare_semver("v0.2.0", "0.1.9"), Ordering::Greater);
    assert_eq!(compare_semver("0.1.0+meta", "0.1.0"), Ordering::Equal);
}

#[test]
fn ed25519_signature_accepts_valid_and_rejects_tampering() {
    let seed: [u8; 32] = [7u8; 32];
    let signing_key = SigningKey::from_bytes(&seed);
    let verifying_key = signing_key.verifying_key();
    let pubkey_b64 = BASE64_STD.encode(verifying_key.as_bytes());
    let parsed_key = parse_public_key_b64(&pubkey_b64).expect("valid pubkey");

    let sha = "a9e23eea3e60aa78f1cf1fe652527797225e01fc766222511defb52bd25d24b8";
    let mut manifest = sample_manifest("0.1.0-alpha.2", "prerelease", sha, 38_524_123);
    let msg = canonical_manifest_message(&manifest);
    let sig = signing_key.sign(msg.as_bytes());
    manifest.signature = BASE64_STD.encode(sig.to_bytes());

    assert!(verify_manifest_signature(&manifest, &parsed_key).is_ok());

    // Tamper with version
    let mut bad_version = manifest.clone();
    bad_version.version = "0.1.0-alpha.3".to_string();
    assert!(verify_manifest_signature(&bad_version, &parsed_key).is_err());

    // Tamper with sha256
    let mut bad_sha = manifest.clone();
    bad_sha.installer.sha256 =
        "0000000000000000000000000000000000000000000000000000000000000000".to_string();
    assert!(verify_manifest_signature(&bad_sha, &parsed_key).is_err());

    // Wrong verifying key
    let wrong_key = SigningKey::from_bytes(&[9u8; 32]).verifying_key();
    assert!(verify_manifest_signature(&manifest, &wrong_key).is_err());
}

#[test]
fn nodejs_release_manifest_signature_verifies_in_rust() {
    // Vector produced by `scripts/release-keygen.mjs` + `scripts/release-manifest.mjs`
    let pubkey_b64 = "6qSkIw4cAUkD2aoi1L1a1ZOZWtdHwj7Vfy51NvU+25Y=";
    let verifying_key = parse_public_key_b64(pubkey_b64).expect("valid Node.js SPKI key");

    let manifest_json = r#"{
        "schemaVersion": 1,
        "version": "0.1.0-alpha.1",
        "tag": "v0.1.0-alpha.1",
        "channel": "prerelease",
        "publishedAt": "2026-12-26T01:40:26.939Z",
        "notes": "Test release",
        "installer": {
            "filename": "aterves-setup-0.1.0-alpha.1.exe",
            "size": 33,
            "sha256": "c09cef3ae2a48fb93b5a7aa70f177800439377fadffff747c38f62b8226b4a4b"
        },
        "signature": "EPlaPVHodmRqTbzxfZ2OvdIP1NV2YilrZB/9snDkIeV8mof4GmjtLs7KOmgT5uigZGU5czvPlobrw4FSibF5Cg=="
    }"#;

    let manifest: ReleaseManifest =
        serde_json::from_str(manifest_json).expect("valid manifest JSON");
    assert!(verify_manifest_signature(&manifest, &verifying_key).is_ok());
}

#[test]
fn updater_url_validation_restricts_to_r2_cdn_https_origin() {
    assert!(validate_trusted_updater_url(
        &Url::parse("https://cdn.aterves.kurzagin.com/updates/stable.json").unwrap(),
        false
    )
    .is_ok());
    assert!(validate_trusted_updater_url(
        &Url::parse("https://cdn.aterves.kurzagin.com/updates/aterves-setup-0.1.0-alpha.2.exe")
            .unwrap(),
        false
    )
    .is_ok());
    assert!(validate_trusted_updater_url(
        &Url::parse("https://github.com/atervesdev/aterves/releases/latest").unwrap(),
        false
    )
    .is_err());
    assert!(validate_trusted_updater_url(
        &Url::parse("http://cdn.aterves.kurzagin.com/updates/stable.json").unwrap(),
        false
    )
    .is_err());
    assert!(validate_trusted_updater_url(
        &Url::parse("https://evil.example.com/aterves-setup.exe").unwrap(),
        false
    )
    .is_err());
    assert!(validate_trusted_updater_url(
        &Url::parse("http://127.0.0.1:9999/updates/stable.json").unwrap(),
        false
    )
    .is_err());
    assert!(validate_trusted_updater_url(
        &Url::parse("http://127.0.0.1:9999/updates/stable.json").unwrap(),
        true
    )
    .is_ok());
}

#[test]
fn url_validation_restricts_to_github_https_origins() {
    assert!(validate_trusted_url(
        &Url::parse("https://github.com/atervesdev/aterves/releases/download/v0.1.0-alpha.2/aterves-setup.exe").unwrap(),
        false
    )
    .is_ok());
    assert!(validate_trusted_url(
        &Url::parse("https://objects.githubusercontent.com/github-production-release-asset/foo")
            .unwrap(),
        false
    )
    .is_ok());
    assert!(validate_trusted_url(
        &Url::parse("http://github.com/atervesdev/aterves/releases/latest").unwrap(),
        false
    )
    .is_err());
    assert!(validate_trusted_url(
        &Url::parse("https://evil.example.com/aterves-setup.exe").unwrap(),
        false
    )
    .is_err());
    assert!(validate_trusted_url(
        &Url::parse("http://127.0.0.1:9999/releases").unwrap(),
        false
    )
    .is_err());
    assert!(validate_trusted_url(
        &Url::parse("http://127.0.0.1:9999/releases").unwrap(),
        true
    )
    .is_ok());
}

#[test]
fn installer_filename_accepts_versioned_only() {
    assert!(!is_valid_installer_filename("aterves-setup.exe"));
    assert!(is_valid_installer_filename(
        "aterves-setup-0.1.0-alpha.1.exe"
    ));
    assert!(is_valid_installer_filename("aterves-setup-1.2.3.exe"));
    assert!(!is_valid_installer_filename("aterves-setup-.exe"));
    assert!(!is_valid_installer_filename("../aterves-setup-1.0.0.exe"));
    assert!(!is_valid_installer_filename(
        "aterves-setup-1.0.0/evil.exe"
    ));
    assert!(!is_valid_installer_filename("malware.exe"));
}

#[test]
fn manifest_selection_respects_channel_and_semver() {
    let make_candidate = |version: &str, channel: &str| CandidateUpdate {
        manifest: sample_manifest(
            version,
            channel,
            "a9e23eea3e60aa78f1cf1fe652527797225e01fc766222511defb52bd25d24b8",
            1024,
        ),
        download_url: format!(
            "https://cdn.aterves.kurzagin.com/updates/aterves-setup-{version}.exe"
        ),
        release_url: String::new(),
    };

    let candidates = vec![
        make_candidate("0.1.0-alpha.3", "prerelease"),
        make_candidate("0.1.0-alpha.2", "prerelease"),
        make_candidate("0.1.0", "stable"),
    ];

    // Stable channel from 0.1.0-alpha.1 picks 0.1.0
    let stable_pick = select_best_manifest(candidates.clone(), UpdateChannel::Stable, "0.1.0-alpha.1");
    assert_eq!(stable_pick.unwrap().manifest.version, "0.1.0");

    // Prerelease channel from 0.1.0-alpha.1 also picks 0.1.0 since 0.1.0 > 0.1.0-alpha.3
    let pre_pick =
        select_best_manifest(candidates, UpdateChannel::Prerelease, "0.1.0-alpha.1");
    assert_eq!(pre_pick.unwrap().manifest.version, "0.1.0");

    // Prerelease channel without 0.1.0 picks 0.1.0-alpha.3 over 0.1.0-alpha.2
    let pre_only = vec![
        make_candidate("0.1.0-alpha.2", "prerelease"),
        make_candidate("0.1.0-alpha.3", "prerelease"),
    ];
    assert_eq!(
        select_best_manifest(pre_only.clone(), UpdateChannel::Prerelease, "0.1.0-alpha.1")
            .unwrap()
            .manifest
            .version,
        "0.1.0-alpha.3"
    );
    assert!(select_best_manifest(pre_only, UpdateChannel::Stable, "0.1.0-alpha.1").is_none());
}

#[test]
fn file_sha256_and_size_verification_works() {
    let dir = std::env::temp_dir().join(format!("aterves-updater-test-{}", std::process::id()));
    let _ = fs::create_dir_all(&dir);
    let file_path = dir.join("payload.bin");
    let content = b"aterves-auto-update-test-bytes";
    fs::write(&file_path, content).unwrap();

    let mut hasher = Sha256::new();
    hasher.update(content);
    let expected_sha = hex_encode_lower(&hasher.finalize());

    assert!(verify_file_sha256_and_size(&file_path, &expected_sha, content.len() as u64).is_ok());
    assert!(
        verify_file_sha256_and_size(&file_path, &expected_sha, content.len() as u64 + 1).is_err()
    );
    assert!(verify_file_sha256_and_size(
        &file_path,
        "0000000000000000000000000000000000000000000000000000000000000000",
        content.len() as u64
    )
    .is_err());

    let _ = fs::remove_dir_all(&dir);
}
