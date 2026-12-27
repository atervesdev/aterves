mod dialogs;
mod manifest;
mod package_install;
mod storage_fs;
mod storage_kv;
mod storage_sqlite;

#[cfg(test)]
mod tests;

pub(super) const MAX_FS_WRITE_BYTES: usize = 8 * 1024 * 1024; // 8 MiB

pub use dialogs::*;
pub use manifest::*;
#[cfg(test)]
pub(crate) use manifest::{plugins_root_dir, validate_manifest};
pub(crate) use manifest::{
    ensure_within_workspace_read, is_valid_plugin_id, read_manifest_from_dir,
    require_any_plugin_permission, require_plugin_permission, resolve_safe_relative,
    SUPPORTED_PLUGIN_API_VERSION,
};
pub use package_install::*;
pub(crate) use package_install::install_archive_atomic;
pub use storage_fs::*;
pub use storage_kv::*;
pub use storage_sqlite::*;
pub(crate) use storage_sqlite::validate_plugin_sql;
