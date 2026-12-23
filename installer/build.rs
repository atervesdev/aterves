use std::env;
use std::fs;
use std::path::PathBuf;

fn main() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let repo_root = manifest_dir.parent().expect("installer/ must live inside repo root");

    let tauri_conf_path = repo_root.join("src-tauri").join("tauri.conf.json");
    println!("cargo:rerun-if-changed={}", tauri_conf_path.display());

    let conf_text = fs::read_to_string(&tauri_conf_path)
        .expect("failed to read src-tauri/tauri.conf.json");
    let conf: serde_json::Value =
        serde_json::from_str(&conf_text).expect("failed to parse src-tauri/tauri.conf.json");

    let product_name = conf["productName"].as_str().unwrap_or("Atelier");
    let version = conf["version"].as_str().unwrap_or("0.1.0");

    // Locate the built NSIS installer payload produced by `tauri build --bundles nsis`.
    let nsis_dir = repo_root
        .join("src-tauri")
        .join("target")
        .join("release")
        .join("bundle")
        .join("nsis");
    let expected_payload = nsis_dir.join(format!("{product_name}_{version}_x64-setup.exe"));

    let payload_path = if expected_payload.exists() {
        expected_payload
    } else {
        // Fallback: pick any *-setup.exe in bundle/nsis/ so dev checks remain resilient
        let found = fs::read_dir(&nsis_dir)
            .ok()
            .and_then(|entries| {
                entries
                    .filter_map(Result::ok)
                    .map(|e| e.path())
                    .find(|p| {
                        p.file_name()
                            .and_then(|n| n.to_str())
                            .map(|n| n.ends_with("-setup.exe"))
                            .unwrap_or(false)
                    })
            });
        match found {
            Some(p) => {
                println!(
                    "cargo:warning=Using fallback NSIS payload: {}",
                    p.display()
                );
                p
            }
            None => panic!(
                "NSIS payload not found at {}. Run `bun run tauri build --bundles nsis` first.",
                expected_payload.display()
            ),
        }
    };

    println!("cargo:rerun-if-changed={}", payload_path.display());
    println!("cargo:rustc-env=ATELIER_PRODUCT_NAME={product_name}");
    println!("cargo:rustc-env=ATELIER_VERSION={version}");
    println!(
        "cargo:rustc-env=ATELIER_PAYLOAD_PATH={}",
        payload_path.display()
    );

    // Read estimated unpacked size (KB) from Tauri's generated installer.nsi if present, else 28 MB.
    let nsi_path = repo_root
        .join("src-tauri")
        .join("target")
        .join("release")
        .join("nsis")
        .join("x64")
        .join("installer.nsi");
    let estimated_kb = fs::read_to_string(&nsi_path)
        .ok()
        .and_then(|text| {
            text.lines().find_map(|line| {
                let rest = line.trim().strip_prefix("!define ESTIMATEDSIZE \"")?;
                rest.strip_suffix('"')?.parse::<u64>().ok()
            })
        })
        .unwrap_or(28_000);
    println!("cargo:rustc-env=ATELIER_ESTIMATED_KB={estimated_kb}");

    // Embed root LICENSE text so the inline License viewer works completely offline.
    let license_path = repo_root.join("LICENSE");
    println!("cargo:rerun-if-changed={}", license_path.display());
    println!(
        "cargo:rustc-env=ATELIER_LICENSE_PATH={}",
        license_path.display()
    );

    // Compile Slint UI.
    println!("cargo:rerun-if-changed=ui/main.slint");
    println!("cargo:rerun-if-changed=assets/hero.png");
    println!("cargo:rerun-if-changed=assets/icon.png");
    slint_build::compile("ui/main.slint").expect("failed to compile ui/main.slint");

    // Embed application icon & PE metadata on Windows.
    #[cfg(windows)]
    {
        let icon_path = repo_root.join("src-tauri").join("icons").join("icon.ico");
        if icon_path.exists() {
            let mut res = winresource::WindowsResource::new();
            res.set_icon(icon_path.to_str().unwrap());
            res.set("ProductName", &format!("{product_name} Setup"));
            res.set(
                "FileDescription",
                &format!("{product_name} Desktop Workspace Installer"),
            );
            res.set("LegalCopyright", "Atelier · Apache-2.0");
            res.set("ProductVersion", version);
            res.set("FileVersion", version);
            res.compile().expect("failed to compile Windows resources");
        }
    }
}
