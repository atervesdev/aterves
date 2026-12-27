use std::path::PathBuf;

use reqwest::Url;

use super::*;

#[test]
fn net_fetch_url_blocks_ssrf_and_allows_public_http() {
    assert!(validate_plugin_fetch_url(&Url::parse("https://example.com/article").unwrap()).is_ok());
    assert!(validate_plugin_fetch_url(
        &Url::parse("https://www.youtube.com/oembed?url=https://youtu.be/abc&format=json").unwrap()
    )
    .is_ok());

    for bad in [
        "file:///C:/Windows/win.ini",
        "ftp://example.com/a",
        "http://localhost:8080/secret",
        "http://127.0.0.1/admin",
        "http://10.0.0.5/internal",
        "http://192.168.1.1/",
        "http://169.254.169.254/latest/meta-data/",
        "http://[::1]:3000/",
        "https://user:pass@example.com/",
        "http://printer.local/",
    ] {
        let u = Url::parse(bad).unwrap();
        assert!(
            validate_plugin_fetch_url(&u).is_err(),
            "expected URL to be rejected: {bad}"
        );
    }
}

#[test]
fn tool_allowlist_rejects_shells_and_arbitrary_binaries() {
    assert!(required_permissions_for_tool("ffmpeg").is_ok());
    assert!(required_permissions_for_tool("ffprobe").is_ok());
    assert!(required_permissions_for_tool("waifu2x-ncnn-vulkan").is_ok());
    assert!(required_permissions_for_tool("yt-dlp").is_ok());
    assert!(required_permissions_for_tool("git").is_ok());
    assert!(required_permissions_for_tool("bun").is_ok());
    assert!(required_permissions_for_tool("npm").is_ok());

    for bad in [
        "powershell",
        "powershell.exe",
        "cmd",
        "cmd.exe",
        "sh",
        "bash",
        "curl",
        "python",
    ] {
        assert!(
            required_permissions_for_tool(bad).is_err(),
            "expected binary to be rejected: {bad}"
        );
    }
}

#[test]
fn sibling_output_blocks_traversal_and_overwrite() {
    let input = PathBuf::from("C:/studio/clip.mp4");
    assert!(compute_unique_sibling_path(&input, "clip_8mb.mp4", false).is_ok());
    assert!(compute_unique_sibling_path(&input, "clip.mp4", false).is_err());
    assert!(compute_unique_sibling_path(&input, "../escape.mp4", false).is_err());
    assert!(compute_unique_sibling_path(&input, "sub/clip.mp4", false).is_err());
}

#[test]
fn ps_arg_quoting_escapes_single_quotes() {
    assert_eq!(format_ps_arg("dev:watch"), "'dev:watch'");
    assert_eq!(format_ps_arg("a'b;calc"), "'a''b;calc'");
}
