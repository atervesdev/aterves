use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::{params, Connection, OptionalExtension};

use crate::core::db::now_unix;
use crate::modules::explorer::{get_workspace_root, safe_join_rel, walk_workspace_entries};

use super::fingerprint::{
    capture_fingerprint, compute_quick_hash, get_fs_id, has_meaningful_metadata,
    rewrite_related_file_paths, FileFingerprint, ReconcileConflictDto, ReconcileResultDto,
    RelinkCandidateDto, RelinkedRecordDto, UnlinkedFileRecordDto, QUICK_HASH_MIN_BYTES,
};
use super::reconcile_match::{match_orphans_to_candidates, DbFileRow, DiskCandidate};

/// Core reconciliation pass that NEVER holds the SQLite lock during disk I/O.
pub fn reconcile_workspace_files_with_db<F>(
    workspace_id: &str,
    mut with_db: F,
) -> Result<ReconcileResultDto, String>
where
    F: FnMut(&mut dyn FnMut(&mut Connection) -> Result<(), String>) -> Result<(), String>,
{
    let mut root = PathBuf::new();
    let mut rows: Vec<DbFileRow> = Vec::new();
    let mut current_ws_name = String::new();

    with_db(&mut |conn| {
        root = get_workspace_root(conn, workspace_id)?;
        current_ws_name = conn
            .query_row(
                "SELECT name FROM workspaces WHERE id = ?1",
                params![workspace_id],
                |r| r.get::<_, String>(0),
            )
            .unwrap_or_default();
        let mut stmt = conn
            .prepare(
                "SELECT id, rel_path, tags_json, note, ai_tag_status, virtual_folder,
                        fs_id, size_bytes, quick_hash, missing_since
                 FROM files WHERE workspace_id = ?1",
            )
            .map_err(|e| e.to_string())?;
        let mapped = stmt
            .query_map(params![workspace_id], |row| {
                let tags_json: String = row.get(2)?;
                let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();
                Ok(DbFileRow {
                    id: row.get(0)?,
                    rel_path: row.get(1)?,
                    tags_json,
                    tags,
                    note: row.get(3)?,
                    ai_tag_status: row.get(4)?,
                    virtual_folder: row.get(5)?,
                    fs_id: row.get(6)?,
                    size_bytes: row.get(7)?,
                    quick_hash: row.get(8)?,
                    missing_since: row.get(9)?,
                })
            })
            .map_err(|e| e.to_string())?;
        for r in mapped.flatten() {
            rows.push(r);
        }
        Ok(())
    })?;

    if !root.is_dir() || rows.is_empty() {
        return Ok(ReconcileResultDto {
            workspace_id: workspace_id.to_string(),
            relinked: Vec::new(),
            unlinked: Vec::new(),
            conflicts: Vec::new(),
            pruned_empty_count: 0,
        });
    }

    let mut present_rel_set: HashSet<String> = HashSet::new();
    let mut fp_updates: Vec<(String, FileFingerprint)> = Vec::new();
    let mut clear_missing_only: Vec<String> = Vec::new();
    let mut prune_empty_ids: Vec<String> = Vec::new();
    let mut orphans: Vec<DbFileRow> = Vec::new();

    for row in rows {
        let Ok(full) = safe_join_rel(&root, &row.rel_path) else {
            continue;
        };
        if let Ok(meta) = fs::symlink_metadata(&full) {
            if meta.file_type().is_symlink() {
                continue;
            }
            present_rel_set.insert(row.rel_path.clone());
            let is_dir = meta.is_dir();
            let disk_size = if is_dir { 0i64 } else { meta.len() as i64 };
            let needs_fp = row.fs_id.is_empty()
                || row.size_bytes < 0
                || row.size_bytes != disk_size
                || (!is_dir && disk_size >= QUICK_HASH_MIN_BYTES as i64 && row.quick_hash.is_empty());

            if needs_fp {
                if let Some(fp) = capture_fingerprint(&full, true) {
                    fp_updates.push((row.id, fp));
                } else if row.missing_since != 0 {
                    clear_missing_only.push(row.id);
                }
            } else if row.missing_since != 0 {
                clear_missing_only.push(row.id);
            }
        } else if has_meaningful_metadata(
            &row.tags_json,
            &row.note,
            &row.virtual_folder,
            &row.ai_tag_status,
        ) {
            orphans.push(row);
        } else {
            prune_empty_ids.push(row.id);
        }
    }

    if orphans.is_empty() {
        let pruned_count = prune_empty_ids.len();
        if !fp_updates.is_empty() || !clear_missing_only.is_empty() || !prune_empty_ids.is_empty() {
            with_db(&mut |conn| {
                let tx = conn.transaction().map_err(|e| e.to_string())?;
                apply_housekeeping(&tx, &fp_updates, &clear_missing_only, &prune_empty_ids);
                tx.commit().map_err(|e| e.to_string())?;
                Ok(())
            })?;
        }
        return Ok(ReconcileResultDto {
            workspace_id: workspace_id.to_string(),
            relinked: Vec::new(),
            unlinked: Vec::new(),
            conflicts: Vec::new(),
            pruned_empty_count: pruned_count,
        });
    }

    let candidates = collect_disk_candidates(&root, &present_rel_set, &orphans);
    let mut matched = match_orphans_to_candidates(
        workspace_id,
        &current_ws_name,
        &orphans,
        &candidates,
        &mut with_db,
    );

    let now = now_unix();
    let mut relinked: Vec<RelinkedRecordDto> = Vec::new();
    let mut conflicts: Vec<ReconcileConflictDto> = Vec::new();
    let mut unlinked: Vec<UnlinkedFileRecordDto> = Vec::new();
    let pruned_empty_count = prune_empty_ids.len();

    with_db(&mut |conn| {
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        apply_housekeeping(&tx, &fp_updates, &clear_missing_only, &prune_empty_ids);

        for &(oi, ci, matched_by) in &matched.planned_relinks {
            let o = &orphans[oi];
            let c = &candidates[ci];

            let dest_existing: Option<(String, String, String, String, String)> = tx
                .query_row(
                    "SELECT id, tags_json, note, virtual_folder, ai_tag_status
                     FROM files WHERE workspace_id = ?1 AND rel_path = ?2",
                    params![workspace_id, &c.rel_path],
                    |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?)),
                )
                .optional()
                .ok()
                .flatten();

            if let Some((dst_id, tags_json, note, vfolder, ai_status)) = dest_existing {
                if has_meaningful_metadata(&tags_json, &note, &vfolder, &ai_status) {
                    conflicts.push(ReconcileConflictDto {
                        file_id: o.id.clone(),
                        old_rel_path: o.rel_path.clone(),
                        target_rel_path: c.rel_path.clone(),
                        reason: "Destination path already has saved metadata".to_string(),
                    });
                    matched.orphan_consumed[oi] = false;
                    matched.orphan_reasons[oi] = "path_conflict";
                    matched.orphan_suggestions[oi].push(RelinkCandidateDto {
                        workspace_id: workspace_id.to_string(),
                        workspace_name: current_ws_name.clone(),
                        rel_path: c.rel_path.clone(),
                        name: c.name.clone(),
                        match_kind: matched_by.to_string(),
                        cross_workspace: false,
                    });
                    continue;
                }
                let _ = tx.execute("DELETE FROM files WHERE id = ?1", params![dst_id]);
            }

            let (new_fs_id, new_size, new_hash) = match capture_fingerprint(&c.full_path, true) {
                Some(fp) => (fp.fs_id, fp.size_bytes, fp.quick_hash),
                None => (c.fs_id.clone(), c.size_bytes, c.quick_hash.clone()),
            };

            tx.execute(
                "UPDATE files
                 SET rel_path = ?1, fs_id = ?2, size_bytes = ?3, quick_hash = ?4,
                     missing_since = 0, updated_at = ?5
                 WHERE id = ?6",
                params![&c.rel_path, &new_fs_id, new_size, &new_hash, now, &o.id],
            )
            .map_err(|e| format!("failed to auto-relink file record: {e}"))?;

            if let Ok(old_abs) = safe_join_rel(&root, &o.rel_path) {
                rewrite_related_file_paths(
                    &tx,
                    workspace_id,
                    workspace_id,
                    &o.rel_path,
                    &c.rel_path,
                    &old_abs,
                    &c.full_path,
                );
            }

            relinked.push(RelinkedRecordDto {
                file_id: o.id.clone(),
                workspace_id: workspace_id.to_string(),
                old_rel_path: o.rel_path.clone(),
                new_rel_path: c.rel_path.clone(),
                matched_by: matched_by.to_string(),
            });
        }

        for (i, o) in orphans.iter().enumerate() {
            if matched.orphan_consumed[i] {
                continue;
            }
            let newly_missing = o.missing_since == 0;
            let missing_since = if newly_missing {
                let _ = tx.execute(
                    "UPDATE files SET missing_since = ?1 WHERE id = ?2",
                    params![now, &o.id],
                );
                now
            } else {
                o.missing_since
            };

            let name = Path::new(&o.rel_path)
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| o.rel_path.clone());

            let mut suggestions = matched.orphan_suggestions[i].clone();
            suggestions.sort_by_key(|s| match s.match_kind.as_str() {
                "fs_id" => 0,
                "content_hash" => 1,
                _ => 2,
            });

            unlinked.push(UnlinkedFileRecordDto {
                id: o.id.clone(),
                workspace_id: workspace_id.to_string(),
                rel_path: o.rel_path.clone(),
                name,
                tags: o.tags.clone(),
                note: o.note.clone(),
                virtual_folder: o.virtual_folder.clone(),
                missing_since,
                reason: matched.orphan_reasons[i].to_string(),
                newly_missing,
                suggestions,
            });
        }

        tx.commit().map_err(|e| e.to_string())?;
        Ok(())
    })?;

    unlinked.sort_by(|a, b| {
        b.missing_since
            .cmp(&a.missing_since)
            .then_with(|| a.rel_path.cmp(&b.rel_path))
    });

    Ok(ReconcileResultDto {
        workspace_id: workspace_id.to_string(),
        relinked,
        unlinked,
        conflicts,
        pruned_empty_count,
    })
}

fn apply_housekeeping(
    tx: &Connection,
    fp_updates: &[(String, FileFingerprint)],
    clear_missing_only: &[String],
    prune_empty_ids: &[String],
) {
    for (id, fp) in fp_updates {
        let _ = tx.execute(
            "UPDATE files
             SET fs_id = ?1, size_bytes = ?2, quick_hash = ?3, missing_since = 0
             WHERE id = ?4",
            params![&fp.fs_id, fp.size_bytes, &fp.quick_hash, id],
        );
    }
    for id in clear_missing_only {
        let _ = tx.execute(
            "UPDATE files SET missing_since = 0 WHERE id = ?1",
            params![id],
        );
    }
    for id in prune_empty_ids {
        let _ = tx.execute("DELETE FROM files WHERE id = ?1", params![id]);
    }
}

fn collect_disk_candidates(
    root: &Path,
    present_rel_set: &HashSet<String>,
    orphans: &[DbFileRow],
) -> Vec<DiskCandidate> {
    let mut walked = Vec::new();
    walk_workspace_entries(root, root, "", 10, 12_000, &mut walked);

    let want_fs_id = orphans.iter().any(|o| !o.fs_id.is_empty());
    let orphan_sizes: HashSet<i64> = orphans
        .iter()
        .filter(|o| o.size_bytes >= QUICK_HASH_MIN_BYTES as i64 && !o.quick_hash.is_empty())
        .map(|o| o.size_bytes)
        .collect();

    let mut candidates = Vec::new();
    for (name, rel_path, full_path, is_dir) in walked {
        if present_rel_set.contains(&rel_path) {
            continue;
        }
        let Ok(meta) = fs::symlink_metadata(&full_path) else {
            continue;
        };
        if meta.file_type().is_symlink() {
            continue;
        }
        let size_bytes = if is_dir { 0i64 } else { meta.len() as i64 };
        let fs_id = if want_fs_id {
            get_fs_id(&full_path).unwrap_or_default()
        } else {
            String::new()
        };
        let quick_hash = if !is_dir && orphan_sizes.contains(&size_bytes) {
            compute_quick_hash(&full_path, meta.len()).unwrap_or_default()
        } else {
            String::new()
        };
        candidates.push(DiskCandidate {
            name,
            rel_path,
            full_path,
            is_dir,
            size_bytes,
            fs_id,
            quick_hash,
        });
    }
    candidates
}
