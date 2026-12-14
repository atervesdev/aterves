mod core;
mod modules;

use tauri::Manager;

use crate::core::db::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let app_data = app
                .path()
                .app_local_data_dir()
                .map_err(|e| format!("failed to resolve app local data dir: {e}"))?;
            let state = AppState::init(app_data)?;
            app.manage(state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // Preferences module
            modules::preferences::get_preferences,
            modules::preferences::set_preference,
            // Workspaces module
            modules::workspaces::list_workspaces,
            modules::workspaces::add_workspace,
            modules::workspaces::watch_workspace,
            modules::workspaces::update_workspace_memo,
            modules::workspaces::set_workspace_auto_tag,
            modules::workspaces::set_workspace_organization_mode,
            modules::workspaces::remove_workspace,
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
            modules::explorer::copy_item,
            modules::explorer::search_workspace_files,
            modules::explorer::read_workspace_file_preview,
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
            // Media (FFmpeg & Image) module
            modules::media::check_media_tools,
            modules::media::probe_media,
            modules::media::run_ffmpeg_job,
            modules::media::run_image_job,
            modules::media::get_video_thumbnail,
            modules::media::save_video_frame,
            // Image Editor Page module
            modules::image_editor::inspect_image_exif,
            modules::image_editor::run_image_edit,
            modules::image_editor::split_image,
            // Smart Clipboard module
            modules::smart_clipboard::create_file_with_content,
            modules::smart_clipboard::save_clipboard_image,
            modules::smart_clipboard::download_url_to_file,
            // Embedded YouTube module
            modules::youtube::list_embedded_youtube,
            modules::youtube::add_embedded_youtube,
            modules::youtube::update_embedded_youtube,
            modules::youtube::remove_embedded_youtube,
            modules::youtube::download_youtube_video,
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
            // Focus Timer module
            modules::focus::list_focus_sessions,
            modules::focus::record_focus_session,
            modules::focus::delete_focus_session,
            // Expense Tracker / Studio Ledger module
            modules::expenses::list_expense_wallets,
            modules::expenses::create_expense_wallet,
            modules::expenses::update_expense_wallet,
            modules::expenses::delete_expense_wallet,
            modules::expenses::list_expenses,
            modules::expenses::create_expense,
            modules::expenses::update_expense,
            modules::expenses::delete_expense,
            modules::expenses::bulk_import_expenses,
            modules::expenses::list_expense_budgets,
            modules::expenses::upsert_expense_budget,
            modules::expenses::delete_expense_budget,
            modules::expenses::export_expenses_csv_file,
            modules::expenses::read_expenses_csv_file,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
