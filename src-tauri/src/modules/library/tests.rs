use std::fs;

use super::transfers::{resolve_transfer_target, ConflictTarget};

#[test]
fn resolve_transfer_target_handles_all_conflict_strategies() {
    let tmp = std::env::temp_dir().join(format!(
        "aterves_library_test_{}_{}",
        std::process::id(),
        chrono::Utc::now().timestamp_nanos_opt().unwrap_or(0)
    ));
    let src_dir = tmp.join("src");
    let dest_dir = tmp.join("dest");
    fs::create_dir_all(&src_dir).unwrap();
    fs::create_dir_all(&dest_dir).unwrap();

    let src = src_dir.join("photo.png");
    fs::write(&src, b"new").unwrap();

    // No conflict
    match resolve_transfer_target(&src, &dest_dir, "photo.png", None, true).unwrap() {
        ConflictTarget::Ready(name, path) => {
            assert_eq!(name, "photo.png");
            assert_eq!(path, dest_dir.join("photo.png"));
        }
        _ => panic!("expected Ready"),
    }

    // Create conflicting file
    let existing = dest_dir.join("photo.png");
    fs::write(&existing, b"old").unwrap();

    // ask (default) returns Conflict with suggested numbered name
    match resolve_transfer_target(&src, &dest_dir, "photo.png", Some("ask".into()), true).unwrap() {
        ConflictTarget::Conflict(dto) => {
            assert_eq!(dto.status, "conflict");
            assert_eq!(dto.existing_name.as_deref(), Some("photo.png"));
            assert!(dto.suggested_name.unwrap().contains("photo"));
        }
        _ => panic!("expected Conflict"),
    }

    // rename returns unique target without touching existing
    match resolve_transfer_target(&src, &dest_dir, "photo.png", Some("rename".into()), true).unwrap() {
        ConflictTarget::Ready(name, _) => {
            assert_ne!(name, "photo.png");
            assert!(existing.exists());
        }
        _ => panic!("expected Ready"),
    }

    // replace on same source path is a safe Noop
    match resolve_transfer_target(&existing, &dest_dir, "photo.png", Some("replace".into()), true).unwrap() {
        ConflictTarget::Noop => assert!(existing.exists()),
        _ => panic!("expected Noop"),
    }

    // replace removes destination and returns Ready
    match resolve_transfer_target(&src, &dest_dir, "photo.png", Some("replace".into()), true).unwrap() {
        ConflictTarget::Ready(name, _) => {
            assert_eq!(name, "photo.png");
            assert!(!existing.exists());
        }
        _ => panic!("expected Ready"),
    }

    let _ = fs::remove_dir_all(&tmp);
}
