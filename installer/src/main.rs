#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod engine;
mod windows_integration;

use std::cmp::Ordering;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::thread;

use engine::{
    compare_versions, default_install_dir, detect_existing_install, finalize_self_delete,
    is_quiet_invocation, is_uninstall_invocation, is_update_invocation, launch_app,
    parse_headless_update_options, resolve_uninstall_dir, run_headless_update, run_install,
    run_uninstall, InstallOptions, UninstallOptions, APP_VERSION, LICENSE_TEXT, PRODUCT_NAME,
};

slint::include_modules!();

fn main() -> Result<(), slint::PlatformError> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let current_exe = std::env::current_exe().ok();

    let dry_run = args.iter().any(|a| a.eq_ignore_ascii_case("--dry-run"));
    let is_uninstall = is_uninstall_invocation(&args, current_exe.as_deref());
    let is_update_flag = is_update_invocation(&args);
    let is_quiet = is_quiet_invocation(&args);
    let existing = detect_existing_install();

    // Headless quiet uninstall support (used by Windows `QuietUninstallString`).
    if is_uninstall && is_quiet {
        let install_dir = resolve_uninstall_dir(existing.as_ref(), current_exe.as_deref());
        let opts = UninstallOptions {
            install_dir,
            remove_app_config: false,
            dry_run,
        };
        match run_uninstall(&opts, |_| {}) {
            Ok(outcome) => {
                if let Some((exe, dir)) = outcome.pending_self_delete {
                    finalize_self_delete(&exe, &dir);
                }
                return Ok(());
            }
            Err(_) => std::process::exit(1),
        }
    }

    // Headless quiet in-place update (spawned invisibly by Aterves auto-updater).
    if is_update_flag && is_quiet {
        let opts = parse_headless_update_options(&args, existing.as_ref(), dry_run);
        let ok = run_headless_update(&opts);
        if ok {
            return Ok(());
        } else {
            std::process::exit(1);
        }
    }

    let (initial_dir, mode_badge, primary_cta, existing_ver, is_update) = if is_uninstall {
        let dir = resolve_uninstall_dir(existing.as_ref(), current_exe.as_deref());
        let ver = existing
            .as_ref()
            .map(|e| e.version.clone())
            .unwrap_or_else(|| APP_VERSION.to_string());
        (
            dir,
            if dry_run { "PREVIEW" } else { "UNINSTALL" },
            "UNINSTALL",
            ver,
            false,
        )
    } else {
        match &existing {
            Some(info) => {
                let dir = info
                    .install_dir
                    .clone()
                    .unwrap_or_else(default_install_dir);
                match compare_versions(APP_VERSION, &info.version) {
                    Ordering::Greater => (
                        dir,
                        "UPDATE AVAILABLE",
                        "UPDATE",
                        info.version.clone(),
                        true,
                    ),
                    Ordering::Equal => (dir, "INSTALLED", "REINSTALL", info.version.clone(), true),
                    Ordering::Less => (dir, "OLDER BUILD", "INSTALL", info.version.clone(), false),
                }
            }
            None => (
                default_install_dir(),
                if dry_run { "PREVIEW" } else { "NEW INSTALL" },
                "INSTALL",
                String::new(),
                false,
            ),
        }
    };

    let ui = SetupWindow::new()?;
    ui.set_product_name(PRODUCT_NAME.into());
    ui.set_version(APP_VERSION.into());
    ui.set_mode_badge(mode_badge.into());
    ui.set_primary_cta(primary_cta.into());
    ui.set_existing_version(existing_ver.into());
    ui.set_install_dir(initial_dir.to_string_lossy().to_string().into());
    ui.set_license_text(LICENSE_TEXT.into());
    ui.set_dry_run(dry_run);
    ui.set_is_uninstall(is_uninstall);

    let pending_self_delete: Arc<Mutex<Option<(PathBuf, PathBuf)>>> = Arc::new(Mutex::new(None));

    // Minimize
    {
        let ui_weak = ui.as_weak();
        ui.on_minimize_window(move || {
            if let Some(ui) = ui_weak.upgrade() {
                ui.window().set_minimized(true);
            }
        });
    }

    // Close
    {
        let ui_weak = ui.as_weak();
        ui.on_close_window(move || {
            if let Some(ui) = ui_weak.upgrade() {
                let _ = ui.hide();
            }
        });
    }

    // Browse install directory
    {
        let ui_weak = ui.as_weak();
        ui.on_browse_folder(move || {
            let Some(ui) = ui_weak.upgrade() else {
                return;
            };
            let current = PathBuf::from(ui.get_install_dir().to_string());
            let mut dialog = rfd::FileDialog::new().set_title("Choose Aterves install directory");
            if current.exists() {
                dialog = dialog.set_directory(&current);
            } else if let Some(parent) = current.parent().filter(|p| p.exists()) {
                dialog = dialog.set_directory(parent);
            }
            if let Some(picked) = dialog.pick_folder() {
                let final_dir = if picked
                    .file_name()
                    .and_then(|n| n.to_str())
                    .map(|n| n.eq_ignore_ascii_case(PRODUCT_NAME))
                    .unwrap_or(false)
                {
                    picked
                } else {
                    picked.join(PRODUCT_NAME)
                };
                ui.set_install_dir(final_dir.to_string_lossy().to_string().into());
            }
        });
    }

    // Start install
    {
        let ui_weak = ui.as_weak();
        ui.on_start_install(move || {
            let Some(ui) = ui_weak.upgrade() else {
                return;
            };
            let install_dir = PathBuf::from(ui.get_install_dir().to_string().trim());
            let opts = InstallOptions {
                install_dir,
                create_desktop_shortcut: ui.get_create_desktop_shortcut(),
                is_update,
                dry_run,
            };

            ui.set_stage("installing".into());
            ui.set_progress(0.05);
            ui.set_progress_percent(5);
            ui.set_status_text("Preparing installation…".into());
            ui.set_error_message("".into());

            let worker_ui = ui.as_weak();
            thread::spawn(move || {
                let progress_ui = worker_ui.clone();
                let res = run_install(&opts, move |ev| {
                    let ui_cb = progress_ui.clone();
                    let _ = slint::invoke_from_event_loop(move || {
                        if let Some(ui) = ui_cb.upgrade() {
                            ui.set_progress(ev.progress);
                            ui.set_progress_percent((ev.progress * 100.0).round() as i32);
                            ui.set_status_text(ev.status.into());
                        }
                    });
                });

                let _ = slint::invoke_from_event_loop(move || {
                    if let Some(ui) = worker_ui.upgrade() {
                        match res {
                            Ok(()) => {
                                ui.set_progress(1.0);
                                ui.set_progress_percent(100);
                                ui.set_stage("done".into());
                            }
                            Err(err) => {
                                ui.set_error_message(err.into());
                                ui.set_stage("error".into());
                            }
                        }
                    }
                });
            });
        });
    }

    // Start uninstall
    {
        let ui_weak = ui.as_weak();
        let pending_cleanup = Arc::clone(&pending_self_delete);
        ui.on_start_uninstall(move || {
            let Some(ui) = ui_weak.upgrade() else {
                return;
            };
            let install_dir = PathBuf::from(ui.get_install_dir().to_string().trim());
            let opts = UninstallOptions {
                install_dir,
                remove_app_config: ui.get_remove_app_config(),
                dry_run,
            };

            ui.set_stage("installing".into());
            ui.set_progress(0.08);
            ui.set_progress_percent(8);
            ui.set_status_text("Preparing uninstallation…".into());
            ui.set_error_message("".into());

            let worker_ui = ui.as_weak();
            let cleanup_slot = Arc::clone(&pending_cleanup);
            thread::spawn(move || {
                let progress_ui = worker_ui.clone();
                let res = run_uninstall(&opts, move |ev| {
                    let ui_cb = progress_ui.clone();
                    let _ = slint::invoke_from_event_loop(move || {
                        if let Some(ui) = ui_cb.upgrade() {
                            ui.set_progress(ev.progress);
                            ui.set_progress_percent((ev.progress * 100.0).round() as i32);
                            ui.set_status_text(ev.status.into());
                        }
                    });
                });

                let _ = slint::invoke_from_event_loop(move || {
                    if let Some(ui) = worker_ui.upgrade() {
                        match res {
                            Ok(outcome) => {
                                if let Some(pair) = outcome.pending_self_delete {
                                    if let Ok(mut guard) = cleanup_slot.lock() {
                                        *guard = Some(pair);
                                    }
                                }
                                ui.set_progress(1.0);
                                ui.set_progress_percent(100);
                                ui.set_stage("done".into());
                            }
                            Err(err) => {
                                ui.set_error_message(err.into());
                                ui.set_stage("error".into());
                            }
                        }
                    }
                });
            });
        });
    }

    // Retry goes back to ready state (preserving path/options)
    {
        let ui_weak = ui.as_weak();
        ui.on_retry_install(move || {
            if let Some(ui) = ui_weak.upgrade() {
                ui.set_stage("ready".into());
                ui.set_error_message("".into());
                ui.set_progress(0.0);
                ui.set_progress_percent(0);
            }
        });
    }

    // Launch app & close setup
    {
        let ui_weak = ui.as_weak();
        ui.on_launch_app(move || {
            if let Some(ui) = ui_weak.upgrade() {
                if !dry_run {
                    let dir = PathBuf::from(ui.get_install_dir().to_string().trim());
                    if let Err(err) = launch_app(&dir) {
                        ui.set_error_message(err.into());
                        ui.set_stage("error".into());
                        return;
                    }
                }
                let _ = ui.hide();
            }
        });
    }

    let run_res = ui.run();

    // Schedule delayed removal of `uninstall.exe` only right as the process exits.
    if let Ok(mut guard) = pending_self_delete.lock() {
        if let Some((exe, dir)) = guard.take() {
            finalize_self_delete(&exe, &dir);
        }
    }

    run_res
}
