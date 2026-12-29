mod net;
mod plugin_dir;
mod process;
mod shell_and_jobs;
mod sidecar;
mod workspace_fs;

#[cfg(test)]
mod tests;

#[cfg(target_os = "windows")]
pub(super) const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub(super) const MAX_PROCESS_OUTPUT_BYTES: usize = 8 * 1024 * 1024; // 8 MiB

pub use net::*;
#[cfg(test)]
pub(crate) use net::validate_plugin_fetch_url;
pub use plugin_dir::*;
pub use process::*;
#[cfg(test)]
pub(crate) use process::required_permissions_for_tool;
pub use shell_and_jobs::*;
#[cfg(test)]
pub(crate) use shell_and_jobs::{compute_unique_sibling_path, format_ps_arg};
pub use sidecar::*;
pub(crate) use sidecar::{stop_all_sidecars, stop_all_sidecars_for_plugin};
pub use workspace_fs::*;
