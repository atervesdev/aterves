use std::env;
use std::fs;
use std::path::PathBuf;

fn main() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let repo_root = manifest_dir
        .parent()
        .expect("installer/ must live inside repo root");

    let tauri_conf_path = repo_root.join("src-tauri").join("tauri.conf.json");
    println!("cargo:rerun-if-changed={}", tauri_conf_path.display());

    let conf_text =
        fs::read_to_string(&tauri_conf_path).expect("failed to read src-tauri/tauri.conf.json");
    let conf: serde_json::Value =
        serde_json::from_str(&conf_text).expect("failed to parse src-tauri/tauri.conf.json");

    let product_name = conf["productName"].as_str().unwrap_or("Aterves");
    let version = conf["version"].as_str().unwrap_or("0.1.0");
    let identifier = conf["identifier"]
        .as_str()
        .unwrap_or("com.aterves.workspace");
    let publisher = conf["bundle"]["publisher"]
        .as_str()
        .unwrap_or(product_name);

    // Locate the raw release binary produced by `bun run tauri build --no-bundle`.
    let payload_path = repo_root
        .join("src-tauri")
        .join("target")
        .join("release")
        .join("aterves.exe");

    if !payload_path.exists() {
        panic!(
            "Aterves release binary not found at {}. Run `bun run tauri build --no-bundle` first.",
            payload_path.display()
        );
    }

    // Estimated installed footprint in KB: aterves.exe + self-contained uninstall.exe (~4 MB overhead).
    let payload_bytes = fs::metadata(&payload_path)
        .map(|m| m.len())
        .unwrap_or(16 * 1024 * 1024);
    let estimated_kb = (payload_bytes / 1024).saturating_add(4_096);

    println!("cargo:rerun-if-changed={}", payload_path.display());
    println!("cargo:rustc-env=ATERVES_PRODUCT_NAME={product_name}");
    println!("cargo:rustc-env=ATERVES_VERSION={version}");
    println!("cargo:rustc-env=ATERVES_IDENTIFIER={identifier}");
    println!("cargo:rustc-env=ATERVES_PUBLISHER={publisher}");
    println!(
        "cargo:rustc-env=ATERVES_PAYLOAD_PATH={}",
        payload_path.display()
    );
    println!("cargo:rustc-env=ATERVES_ESTIMATED_KB={estimated_kb}");

    // Embed root LICENSE text so the inline License viewer works completely offline.
    let license_path = repo_root.join("LICENSE");
    println!("cargo:rerun-if-changed={}", license_path.display());
    println!(
        "cargo:rustc-env=ATERVES_LICENSE_PATH={}",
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
        println!("cargo:rerun-if-changed={}", icon_path.display());
        if icon_path.exists() {
            let mut res = winresource::WindowsResource::new();
            res.set_icon(icon_path.to_str().unwrap());
            res.set("ProductName", &format!("{product_name} Setup"));
            res.set(
                "FileDescription",
                &format!("{product_name} Desktop Workspace Installer"),
            );
            res.set("LegalCopyright", "Aterves · Apache-2.0");
            res.set("ProductVersion", version);
            res.set("FileVersion", version);
            res.compile().expect("failed to compile Windows resources");
        }
    }
}
