use std::path::{Path, PathBuf};

use crate::core::fs_ops::unique_path_in_dir;

use super::dto::ExplorerTransferResultDto;
use super::helpers::{normalize_rel_path, suggest_unique_name};

pub(super) enum ConflictOutcome {
    Proceed {
        dest_rel: String,
        dest_full: PathBuf,
    },
    EarlyReturn(ExplorerTransferResultDto),
}

pub(super) fn ok_transfer_result(rel_path: String) -> ExplorerTransferResultDto {
    ExplorerTransferResultDto {
        status: "ok".into(),
        rel_path: Some(rel_path),
        existing_name: None,
        suggested_name: None,
    }
}

pub(super) fn resolve_transfer_conflict(
    dst_dir_full: &Path,
    dst_dir_rel: &str,
    name: &str,
    strategy: &str,
    rename_suffix: Option<&str>,
) -> Result<ConflictOutcome, String> {
    let dest_rel = normalize_rel_path(dst_dir_rel, name);
    let dest_full = dst_dir_full.join(name);
    if !dest_full.exists() {
        return Ok(ConflictOutcome::Proceed {
            dest_rel,
            dest_full,
        });
    }

    match strategy {
        "skip" => Ok(ConflictOutcome::EarlyReturn(ExplorerTransferResultDto {
            status: "skipped".into(),
            rel_path: Some(dest_rel),
            existing_name: Some(name.to_string()),
            suggested_name: None,
        })),
        "replace" => {
            if dest_full.is_dir() {
                std::fs::remove_dir_all(&dest_full)
                    .map_err(|e| format!("failed to replace destination folder: {e}"))?;
            } else {
                std::fs::remove_file(&dest_full)
                    .map_err(|e| format!("failed to replace destination file: {e}"))?;
            }
            Ok(ConflictOutcome::Proceed {
                dest_rel,
                dest_full,
            })
        }
        "rename" => {
            let (final_name, renamed_full) = if let Some(suffix) = rename_suffix {
                unique_path_in_dir(dst_dir_full, name, suffix)
            } else {
                let suggested = suggest_unique_name(dst_dir_full, name);
                let path = dst_dir_full.join(&suggested);
                (suggested, path)
            };
            Ok(ConflictOutcome::Proceed {
                dest_rel: normalize_rel_path(dst_dir_rel, &final_name),
                dest_full: renamed_full,
            })
        }
        _ => {
            let suggested = suggest_unique_name(dst_dir_full, name);
            Ok(ConflictOutcome::EarlyReturn(ExplorerTransferResultDto {
                status: "conflict".into(),
                rel_path: Some(dest_rel),
                existing_name: Some(name.to_string()),
                suggested_name: Some(suggested),
            }))
        }
    }
}
