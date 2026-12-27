mod net;
mod process;
mod shell_and_jobs;
mod workspace_fs;

#[cfg(test)]
mod tests;

#[cfg(target_os = "windows")]
pub(super) const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub(super) const MAX_PROCESS_OUTPUT_BYTES: usize = 8 * 1024 * 1024; // 8 MiB

pub use net::*;
#[cfg(test)]
pub(crate) use net::validate_plugin_fetch_url;
pub use process::*;
#[cfg(test)]
pub(crate) use process::required_permissions_for_tool;
pub use shell_and_jobs::*;
#[cfg(test)]
pub(crate) use shell_and_jobs::{compute_unique_sibling_path, format_ps_arg};
pub use workspace_fs::*;
