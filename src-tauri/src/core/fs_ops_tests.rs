use super::*;

fn make_temp_dir(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("aterves_fs_ops_{tag}_{}", new_id()));
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn sanitize_filename_accepts_valid_and_rejects_unsafe() {
    assert_eq!(sanitize_filename("  report_2026.pdf  ").unwrap(), "report_2026.pdf");
    assert!(sanitize_filename("").is_err());
    assert!(sanitize_filename("   ").is_err());
    assert!(sanitize_filename(".").is_err());
    assert!(sanitize_filename("..").is_err());
    for bad in ["a/b", r"a\b", "a:b", "a*b", "a?b", "a\"b", "a<b", "a>b", "a|b", "a\nb"] {
        assert!(sanitize_filename(bad).is_err(), "expected error for {bad:?}");
    }
}

#[test]
fn unique_path_in_dir_resolves_collisions() {
    let dir = make_temp_dir("copy");
    let (n0, p0) = unique_path_in_dir(&dir, "note.txt", "copy");
    assert_eq!(n0, "note.txt");
    fs::write(&p0, "a").unwrap();

    let (n1, p1) = unique_path_in_dir(&dir, "note.txt", "copy");
    assert_eq!(n1, "note (copy).txt");
    fs::write(&p1, "b").unwrap();

    let (n2, _) = unique_path_in_dir(&dir, "note.txt", "copy");
    assert_eq!(n2, "note (copy 2).txt");

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn unique_numbered_path_resolves_collisions_with_and_without_ext() {
    let dir = make_temp_dir("num");
    let (n0, p0) = unique_numbered_path_in_dir(&dir, "shot.png");
    assert_eq!(n0, "shot.png");
    fs::write(&p0, "1").unwrap();

    let (n1, p1) = unique_numbered_path_in_dir(&dir, "shot.png");
    assert_eq!(n1, "shot (2).png");
    fs::write(&p1, "2").unwrap();

    let (n2, _) = unique_numbered_path_in_dir(&dir, "shot.png");
    assert_eq!(n2, "shot (3).png");

    fs::create_dir(dir.join("Album")).unwrap();
    let (d1, _) = unique_numbered_path_in_dir(&dir, "Album");
    assert_eq!(d1, "Album (2)");

    let _ = fs::remove_dir_all(&dir);
}
