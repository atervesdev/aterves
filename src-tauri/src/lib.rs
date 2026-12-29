mod core;
mod modules;

use tauri::Manager;

use crate::core::db::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.unminimize();
                let _ = win.show();
                let _ = win.set_focus();
            }
            for arg in args.iter().skip(1) {
                if let Some(payload) = core::os_associations::parse_external_open_arg(arg) {
                    core::os_associations::emit_or_queue_external_open(app, payload);
                }
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let app_data = app
                .path()
                .app_local_data_dir()
                .map_err(|e| format!("failed to resolve app local data dir: {e}"))?;
            let state = AppState::init(app_data)?;
            core::file_identity::register_app_handle(app.handle().clone());
            core::os_associations::queue_startup_external_opens();
            let webview_data_dir = state
                .current_root_dir()
                .map(|_| state.current_app_data_dir().join("webview"));
            app.manage(state);

            for window_config in &app.config().app.windows {
                if !window_config.create {
                    let mut builder =
                        tauri::WebviewWindowBuilder::from_config(app.handle(), window_config)?;
                    if let Some(ref data_dir) = webview_data_dir {
                        builder = builder.data_directory(data_dir.clone());
                    }
                    builder.build()?;
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // Core file operation cancellation
            core::fs_ops::cancel_file_operation,
            // Core auto-updater
            core::updater::updater_get_status,
            core::updater::updater_sync_settings,
            core::updater::updater_consume_post_update_notice,
            core::updater::updater_check_now,
            core::updater::updater_download_update,
            core::updater::updater_cancel_download,
            core::updater::updater_apply_now,
            // Core plugin host & scoped storage
            core::plugin_host::list_installed_plugins,
            core::plugin_host::inspect_plugin_package,
            core::plugin_host::install_plugin_package,
            core::plugin_host::uninstall_plugin_package,
            core::plugin_host::plugin_kv_get,
            core::plugin_host::plugin_kv_set,
            core::plugin_host::plugin_kv_delete,
            core::plugin_host::plugin_fs_read_text,
            core::plugin_host::plugin_fs_write_text,
            core::plugin_host::plugin_fs_read_bytes,
            core::plugin_host::plugin_fs_write_bytes,
            core::plugin_host::plugin_data_read_text,
            core::plugin_host::plugin_data_write_text,
            core::plugin_host::plugin_data_read_bytes,
            core::plugin_host::plugin_data_write_bytes,
            core::plugin_host::plugin_data_delete,
            core::plugin_host::plugin_data_list,
            core::plugin_host::plugin_db_execute,
            core::plugin_host::plugin_db_query,
            core::plugin_host::plugin_db_transaction,
            core::plugin_host::plugin_dialog_open_text,
            core::plugin_host::plugin_dialog_save_text,
            core::plugin_capabilities::plugin_net_fetch_text,
            core::plugin_capabilities::plugin_fs_walk_workspace,
            core::plugin_capabilities::plugin_fs_hash_files,
            core::plugin_capabilities::plugin_fs_list_dir,
            core::plugin_capabilities::plugin_fs_stat_path,
            core::plugin_capabilities::plugin_fs_find_enclosing,
            core::plugin_capabilities::plugin_fs_write_unique_text,
            core::plugin_capabilities::plugin_fs_resolve_workspace_path,
            core::plugin_capabilities::plugin_process_exec,
            core::plugin_capabilities::plugin_process_spawn_stream,
            core::plugin_capabilities::plugin_binaries_info,
            core::plugin_capabilities::plugin_path_sibling_output,
            core::plugin_capabilities::plugin_path_file_size,
            core::plugin_capabilities::plugin_temp_file_path,
            core::plugin_capabilities::plugin_temp_file_remove,
            core::plugin_capabilities::plugin_shell_open_external,
            core::plugin_capabilities::plugin_shell_open_terminal,
            core::plugin_capabilities::plugin_workspace_register_cloned,
            core::plugin_capabilities::plugin_emit_job_progress,
            core::plugin_capabilities::plugin_dir_get_root,
            core::plugin_capabilities::plugin_dir_list,
            core::plugin_capabilities::plugin_dir_stat,
            core::plugin_capabilities::plugin_dir_mkdir,
            core::plugin_capabilities::plugin_dir_move,
            core::plugin_capabilities::plugin_dir_pick_custom_root,
            core::plugin_capabilities::plugin_dir_open,
            core::plugin_capabilities::plugin_dir_reveal,
            core::plugin_capabilities::plugin_sidecar_start,
            core::plugin_capabilities::plugin_sidecar_send,
            core::plugin_capabilities::plugin_sidecar_stop,
            core::os_associations::consume_pending_external_opens,
            core::os_associations::get_os_association_status,
            core::os_associations::set_magnet_association,
            core::os_associations::set_torrent_association,
            core::plugin_registry::plugin_registry_fetch,
            core::plugin_registry::plugin_registry_install,
            core::module_db::builtin_plugin_state_read,
            core::module_db::builtin_plugin_state_write,
            core::module_db::list_plugin_data_usage,
            core::module_db::clear_plugin_data,
            core::module_db::export_plugin_data,
            // Preferences module
            modules::preferences::get_preferences,
            modules::preferences::set_preference,
            modules::preferences::delete_preference,
            // Centralized Notifications & Error Log module
            modules::notifications::list_notifications,
            modules::notifications::record_notification,
            modules::notifications::mark_notification_read,
            modules::notifications::mark_all_notifications_read,
            modules::notifications::delete_notification,
            modules::notifications::clear_notifications,
            // Workspaces & Managed Root module
            modules::workspaces::get_aterves_root_status,
            modules::workspaces::inspect_aterves_root_candidate,
            modules::workspaces::configure_aterves_root,
            modules::workspaces::register_aterves_root,
            modules::workspaces::activate_aterves_root,
            modules::workspaces::remove_aterves_root,
            modules::workspaces::list_workspaces,
            modules::workspaces::create_workspace,
            modules::workspaces::add_workspace,
            modules::workspaces::watch_workspace,
            modules::workspaces::watch_library,
            modules::workspaces::update_workspace_memo,
            modules::workspaces::set_workspace_auto_tag,
            modules::workspaces::set_workspace_auto_sort,
            modules::workspaces::set_workspace_organization_mode,
            modules::workspaces::remove_workspace,
            // Shared Library module (Documents / Pictures / Audio / Videos) + OS Intake
            modules::library::list_library_counts,
            modules::library::list_library_folders,
            modules::library::create_library_root_folder,
            modules::library::remove_custom_library_folder,
            modules::library::list_library_bucket,
            modules::library::create_library_folder,
            modules::library::create_library_file,
            modules::library::rename_library_item,
            modules::library::batch_rename_library_items,
            modules::library::transfer_path_to_library_dir,
            modules::library::transfer_library_to_workspace,
            modules::library::move_workspace_item_to_library,
            modules::library::flick_library_to_ashtray,
            modules::library::sort_workspace_to_library,
            modules::library::get_os_intake_status,
            modules::library::set_os_intake_mode,
            modules::library::sync_os_intake_watcher,
            modules::library::run_os_intake_sweep,
            // This PC / Local Drives browser module (PLG.32)
            modules::this_pc::list_pc_overview,
            modules::this_pc::list_pc_directory,
            modules::this_pc::create_pc_folder,
            modules::this_pc::create_pc_file,
            modules::this_pc::rename_pc_item,
            modules::this_pc::batch_rename_pc_items,
            modules::this_pc::copy_or_move_pc_items,
            modules::this_pc::transfer_path_to_pc_dir,
            modules::this_pc::trash_pc_items,
            modules::this_pc::transfer_pc_to_workspace,
            modules::this_pc::transfer_pc_to_library,
            modules::this_pc::pin_pc_folder,
            modules::this_pc::unpin_pc_folder,
            // Explorer module
            modules::explorer::list_directory,
            modules::explorer::list_folder_tree,
            modules::explorer::open_with_default,
            modules::explorer::open_in_browser,
            modules::explorer::reveal_in_explorer,
            modules::explorer::open_in_terminal,
            modules::explorer::rename_item,
            modules::explorer::batch_rename_items,
            modules::explorer::move_item,
            modules::explorer::transfer_workspace_item,
            modules::explorer::copy_item,
            modules::explorer::search_workspace_files,
            modules::explorer::read_workspace_file_preview,
            modules::explorer::reconcile_workspace_files,
            modules::explorer::relink_file_record,
            modules::explorer::discard_unlinked_file_records,
            modules::explorer::list_workspace_rel_paths,
            // Ashtray module
            modules::ashtray::list_ashtray,
            modules::ashtray::flick_to_ashtray,
            modules::ashtray::retrieve_from_ashtray,
            modules::ashtray::retrieve_ashtray_to_moodboard,
            modules::ashtray::retrieve_ashtray_to_workspace,
            modules::ashtray::burn_ashtray_item,
            modules::ashtray::clear_ashtray,
            // Downloads module
            modules::downloads::list_downloads,
            modules::downloads::transfer_download_to_workspace,
            modules::downloads::flick_download_to_ashtray,
            // Quick Create module
            modules::quick_create::create_file,
            modules::quick_create::create_folder,
            // Metadata module
            modules::metadata::update_file_metadata,
            modules::metadata::list_workspace_tags,
            modules::metadata::apply_file_metadata_by_path,
            modules::metadata::list_auto_tag_candidates,
            modules::metadata::set_file_ai_tag_state,
            modules::metadata::reset_failed_ai_tags,
            // Text Editor module
            modules::text_editor::read_text_file,
            modules::text_editor::write_text_file,
            // Core Media primitives (thumbnails, probe, subtitle extraction, frame capture, tools check)
            core::media_core::check_media_tools,
            core::media_core::probe_media,
            core::media_core::extract_video_subtitle,
            core::media_core::get_video_thumbnail,
            core::media_core::get_image_thumbnail,
            core::media_core::save_video_frame,
            // Image Editor Page module
            modules::image_editor::inspect_image_exif,
            modules::image_editor::run_image_edit,
            modules::image_editor::split_image,
            // Smart Clipboard module
            modules::smart_clipboard::create_file_with_content,
            modules::smart_clipboard::save_clipboard_image,
            modules::smart_clipboard::download_url_to_file,
            // Moodboard module
            modules::moodboard::list_moodboards,
            modules::moodboard::create_moodboard,
            modules::moodboard::rename_moodboard,
            modules::moodboard::update_moodboard_viewport,
            modules::moodboard::delete_moodboard,
            modules::moodboard::list_moodboard_items,
            modules::moodboard::add_moodboard_text_item,
            modules::moodboard::add_moodboard_file_item,
            modules::moodboard::add_moodboard_bytes_item,
            modules::moodboard::update_moodboard_item,
            modules::moodboard::flick_moodboard_item_to_ashtray,
            modules::moodboard::delete_moodboard_item_permanent,
            modules::moodboard::duplicate_moodboard_item,
            // Notes module
            modules::notes::list_notes,
            modules::notes::create_note,
            modules::notes::update_note,
            modules::notes::delete_note,
            modules::notes::list_note_history,
            modules::notes::delete_note_history,
            modules::notes::restore_note_history,
            // AI module
            modules::ai::list_ai_chats,
            modules::ai::create_ai_chat,
            modules::ai::update_ai_chat,
            modules::ai::delete_ai_chat,
            modules::ai::list_ai_messages,
            modules::ai::save_ai_message,
            modules::ai::update_ai_message,
            modules::ai::delete_ai_message,
            modules::ai::truncate_ai_messages_from,
            modules::ai::ai_list_models,
            modules::ai::ai_inspect_model,
            modules::ai::ai_stream_chat,
            modules::ai::ai_cancel_stream,
            // Home overview module
            modules::home::fetch_home_weather,
            modules::home::fetch_home_currency,
            // Global Search module
            modules::global_search::global_search,
            // PDF Reader & Tools module (PLG.21)
            modules::pdf::read_pdf_base64,
            modules::pdf::extract_pdf_text,
            modules::pdf::extract_pdf_pages,
            modules::pdf::merge_pdf_files,
            // DOCX Viewer module (PLG.34)
            modules::docx::read_docx_base64,
            modules::docx::extract_docx_info,
            // Archive Inspector & Zipper module (PLG.23)
            modules::archive::inspect_archive,
            modules::archive::extract_archive,
            modules::archive::compress_to_zip,
            // Clipboard History module (PLG.04 extension)
            modules::clipboard_history::list_clipboard_history,
            modules::clipboard_history::record_clipboard_entry,
            modules::clipboard_history::toggle_pin_clipboard_entry,
            modules::clipboard_history::delete_clipboard_entry,
            modules::clipboard_history::clear_clipboard_history,
            // Workspace Metadata Export / Backup
            modules::backup::export_workspace_backup,
            modules::backup::import_workspace_backup,
            // E2EE Vault module (PLG.31)
            modules::vault::vault_get_status,
            modules::vault::vault_setup,
            modules::vault::vault_unlock,
            modules::vault::vault_lock,
            modules::vault::vault_touch,
            modules::vault::vault_recover_with_code,
            modules::vault::vault_regenerate_recovery_keys,
            modules::vault::vault_change_master_password,
            modules::vault::vault_update_settings,
            modules::vault::vault_save_recovery_kit_file,
            modules::vault::vault_wipe,
            modules::vault::vault_list_folders,
            modules::vault::vault_create_folder,
            modules::vault::vault_rename_folder,
            modules::vault::vault_delete_folder,
            modules::vault::vault_list_items,
            modules::vault::vault_create_item,
            modules::vault::vault_update_item,
            modules::vault::vault_list_item_history,
            modules::vault::vault_restore_item_history,
            modules::vault::vault_delete_item,
            modules::vault::vault_import_file,
            modules::vault::vault_create_text_file,
            modules::vault::vault_read_file_preview,
            modules::vault::vault_update_text_file_content,
            modules::vault::vault_export_file,
            modules::vault::vault_copy_secret,
            modules::vault::vault_generate_totp,
            modules::vault::vault_generate_password,
            modules::vault::vault_export_data,
            modules::vault::vault_preview_import,
            modules::vault::vault_import_passwords,
            // WireGuard VPN module (PLG.33)
            modules::vpn::vpn_get_runtime_status,
            modules::vpn::vpn_import_config,
            modules::vpn::vpn_read_config,
            modules::vpn::vpn_update_profile,
            modules::vpn::vpn_delete_profile,
            modules::vpn::vpn_authorize_profile,
            modules::vpn::vpn_uninstall_service,
            modules::vpn::vpn_connect,
            modules::vpn::vpn_disconnect,
            modules::vpn::vpn_check_ip,
            modules::vpn::vpn_ping_endpoint,
            modules::vpn::vpn_generate_keypair,
            modules::vpn::vpn_export_config,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app_handle, event| {
            if let tauri::RunEvent::Exit = event {
                core::plugin_capabilities::stop_all_sidecars();
                core::updater::maybe_spawn_on_quit(app_handle);
            }
        });
}
