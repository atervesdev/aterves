use std::path::{Path, PathBuf};

use rusqlite::{params, Connection, OptionalExtension};

use crate::core::db::{normalize_win_path, now_unix};
use crate::modules::explorer::safe_join_rel;

use super::fingerprint::{
    capture_fingerprint, has_meaningful_metadata, rewrite_related_file_paths,
    ReconcileConflictDto, RelinkedRecordDto, WatcherRenameSummaryEvent,
};

fn rel_path_from_abs(root: &Path, abs: &Path) -> Option<String> {
    if let Ok(rel) = abs.strip_prefix(root) {
        let s = rel.to_string_lossy().replace('\\', "/");
        let clean = s.trim().trim_matches('/').to_string();
        if !clean.is_empty() {
            return Some(clean);
        }
        return None;
    }
    let root_norm = normalize_win_path(root);
    let abs_norm = normalize_win_path(abs);
    let root_lower = root_norm.to_lowercase();
    let abs_lower = abs_norm.to_lowercase();
    if abs_lower.starts_with(&root_lower) {
        let rest = abs_norm[root_norm.len()..]
            .trim_start_matches(['\\', '/'])
            .replace('\\', "/");
        if !rest.is_empty() {
            return Some(rest);
        }
    }
    None
}

/// Chains rapid consecutive renames (`a -> b`, `b -> c`) into `a -> c` before checking disk.
fn collapse_rename_pairs(pairs: Vec<(PathBuf, PathBuf)>) -> Vec<(PathBuf, PathBuf)> {
    let mut out: Vec<(PathBuf, PathBuf)> = Vec::new();
    for (old_p, new_p) in pairs {
        if old_p == new_p {
            continue;
        }
        if let Some(prev) = out.iter_mut().find(|(_, dst)| *dst == old_p) {
            prev.1 = new_p;
        } else {
            out.push((old_p, new_p));
        }
    }
    out.retain(|(src, dst)| src != dst);
    out
}

fn relink_single_watcher_row(
    conn: &Connection,
    workspace_id: &str,
    file_id: &str,
    old_rel: &str,
    new_rel: &str,
    old_abs: &Path,
    new_abs: &Path,
    now: i64,
    relinked: &mut Vec<RelinkedRecordDto>,
    conflicts: &mut Vec<ReconcileConflictDto>,
) {
    let dest_existing: Option<(String, String, String, String, String)> = conn
        .query_row(
            "SELECT id, tags_json, note, virtual_folder, ai_tag_status
             FROM files WHERE workspace_id = ?1 AND rel_path = ?2",
            params![workspace_id, new_rel],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?)),
        )
        .optional()
        .ok()
        .flatten();

    if let Some((dst_id, tags_json, note, vfolder, ai_status)) = dest_existing {
        if has_meaningful_metadata(&tags_json, &note, &vfolder, &ai_status) {
            conflicts.push(ReconcileConflictDto {
                file_id: file_id.to_string(),
                old_rel_path: old_rel.to_string(),
                target_rel_path: new_rel.to_string(),
                reason: "Destination path already has saved metadata".to_string(),
            });
            return;
        }
        let _ = conn.execute("DELETE FROM files WHERE id = ?1", params![dst_id]);
    }

    let fp = capture_fingerprint(new_abs, true);
    let res = if let Some(fp) = fp {
        conn.execute(
            "UPDATE files
             SET rel_path = ?1, fs_id = ?2, size_bytes = ?3, quick_hash = ?4,
                 missing_since = 0, updated_at = ?5
             WHERE id = ?6",
            params![new_rel, fp.fs_id, fp.size_bytes, fp.quick_hash, now, file_id],
        )
    } else {
        conn.execute(
            "UPDATE files
             SET rel_path = ?1, missing_since = 0, updated_at = ?2
             WHERE id = ?3",
            params![new_rel, now, file_id],
        )
    };

    if res.is_ok() {
        rewrite_related_file_paths(
            conn,
            workspace_id,
            workspace_id,
            old_rel,
            new_rel,
            old_abs,
            new_abs,
        );
        relinked.push(RelinkedRecordDto {
            file_id: file_id.to_string(),
            workspace_id: workspace_id.to_string(),
            old_rel_path: old_rel.to_string(),
            new_rel_path: new_rel.to_string(),
            matched_by: "watcher_rename".to_string(),
        });
    }
}

/// Applies live OS watcher rename pairs `(old_abs, new_abs)` safely to SQLite.
pub fn apply_watcher_renames(
    conn: &mut Connection,
    workspace_id: &str,
    workspace_root: &Path,
    raw_pairs: Vec<(PathBuf, PathBuf)>,
) -> WatcherRenameSummaryEvent {
    let pairs = collapse_rename_pairs(raw_pairs);
    let mut relinked = Vec::new();
    let mut conflicts = Vec::new();

    if pairs.is_empty() {
        return WatcherRenameSummaryEvent {
            workspace_id: workspace_id.to_string(),
            relinked,
            conflicts,
        };
    }

    let now = now_unix();

    for (old_abs, new_abs) in pairs {
        let (Some(old_rel), Some(new_rel)) = (
            rel_path_from_abs(workspace_root, &old_abs),
            rel_path_from_abs(workspace_root, &new_abs),
        ) else {
            continue;
        };
        if old_rel == new_rel || !new_abs.exists() || old_abs.exists() {
            continue;
        }

        let old_prefix = format!("{}/", old_rel.trim_end_matches('/'));
        let new_prefix = format!("{}/", new_rel.trim_end_matches('/'));

        let exact_row: Option<String> = conn
            .query_row(
                "SELECT id FROM files WHERE workspace_id = ?1 AND rel_path = ?2",
                params![workspace_id, &old_rel],
                |row| row.get(0),
            )
            .optional()
            .ok()
            .flatten();

        let descendants: Vec<(String, String)> = conn
            .prepare("SELECT id, rel_path FROM files WHERE workspace_id = ?1 AND rel_path LIKE ?2")
            .ok()
            .and_then(|mut stmt| {
                stmt.query_map(params![workspace_id, format!("{old_prefix}%")], |row| {
                    Ok((row.get(0)?, row.get(1)?))
                })
                .ok()
                .map(|rows| rows.filter_map(Result::ok).collect())
            })
            .unwrap_or_default();

        if exact_row.is_none() && descendants.is_empty() {
            continue;
        }

        if let Some(file_id) = exact_row {
            relink_single_watcher_row(
                conn,
                workspace_id,
                &file_id,
                &old_rel,
                &new_rel,
                &old_abs,
                &new_abs,
                now,
                &mut relinked,
                &mut conflicts,
            );
        }

        for (child_id, child_old_rel) in descendants {
            let Some(suffix) = child_old_rel.strip_prefix(&old_prefix) else {
                continue;
            };
            let child_new_rel = format!("{new_prefix}{suffix}");
            let Ok(child_old_abs) = safe_join_rel(workspace_root, &child_old_rel) else {
                continue;
            };
            let Ok(child_new_abs) = safe_join_rel(workspace_root, &child_new_rel) else {
                continue;
            };
            relink_single_watcher_row(
                conn,
                workspace_id,
                &child_id,
                &child_old_rel,
                &child_new_rel,
                &child_old_abs,
                &child_new_abs,
                now,
                &mut relinked,
                &mut conflicts,
            );
        }
    }

    WatcherRenameSummaryEvent {
        workspace_id: workspace_id.to_string(),
        relinked,
        conflicts,
    }
}
