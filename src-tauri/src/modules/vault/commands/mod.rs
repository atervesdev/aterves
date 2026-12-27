mod files;
mod folders;
mod items;
mod lifecycle;

pub use files::*;
pub use folders::*;
pub use items::*;
pub use lifecycle::*;

use tauri::State;

use crate::core::db::{now_unix, AppState};

use super::clipboard::copy_secret_with_clear;
use super::db::{load_vault_meta, require_dek, with_vault_db};
use super::dto::{PasswordGenOptions, TotpCodeDto};
use super::password_gen::generate_secret_value;
use super::totp::compute_totp_at;

#[tauri::command]
pub fn vault_copy_secret(state: State<'_, AppState>, secret: String) -> Result<i64, String> {
    let clear_secs = with_vault_db(&state, |conn| {
        let _ = require_dek(&state, conn)?;
        Ok(load_vault_meta(conn)?
            .map(|m| m.clipboard_clear_seconds)
            .unwrap_or(25))
    })?;

    copy_secret_with_clear(secret, clear_secs)
}

#[tauri::command]
pub fn vault_generate_totp(secret: String) -> Result<TotpCodeDto, String> {
    let now = now_unix().max(0) as u64;
    compute_totp_at(&secret, now)
}

#[tauri::command]
pub fn vault_generate_password(options: PasswordGenOptions) -> Result<String, String> {
    generate_secret_value(&options)
}
