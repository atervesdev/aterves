//! Signed Official Plugin Registry client (`atervesdev/plugins`) for Aterves.
//!
//! Fetches `registry.json` over HTTPS (ETag-cached), strictly verifies Ed25519 signatures
//! for both the overall catalog and each individual `.aterves-plugin` archive against the
//! embedded `src-tauri/plugins-public.key`, enforces `apiVersion` and `minAppVersion`
//! compatibility, verifies SHA-256 + exact byte size on download, and performs an atomic
//! in-place swap so plugins install and update with zero app restart.

mod commands;
mod types;
mod verify;

#[cfg(test)]
mod tests;

pub use commands::*;
pub use types::*;
#[cfg(test)]
pub use verify::*;
