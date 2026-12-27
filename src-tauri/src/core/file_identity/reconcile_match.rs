use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::{params, Connection};

use crate::core::db::resolve_stored_path;
use crate::modules::explorer::walk_workspace_entries;

use super::fingerprint::{
    compute_quick_hash, get_fs_id, RelinkCandidateDto, QUICK_HASH_MIN_BYTES,
};

#[derive(Debug, Clone)]
pub(super) struct DbFileRow {
    pub id: String,
    pub rel_path: String,
    pub tags_json: String,
    pub tags: Vec<String>,
    pub note: String,
    pub ai_tag_status: String,
    pub virtual_folder: String,
    pub fs_id: String,
    pub size_bytes: i64,
    pub quick_hash: String,
    pub missing_since: i64,
}

#[derive(Debug, Clone)]
pub(super) struct DiskCandidate {
    pub name: String,
    pub rel_path: String,
    pub full_path: PathBuf,
    pub is_dir: bool,
    pub size_bytes: i64,
    pub fs_id: String,
    pub quick_hash: String,
}

struct OtherWorkspaceInfo {
    id: String,
    name: String,
    root: PathBuf,
    indexed_rel_paths: HashSet<String>,
}

pub(super) struct MatchResult {
    pub orphan_consumed: Vec<bool>,
    pub planned_relinks: Vec<(usize, usize, &'static str)>,
    pub orphan_reasons: Vec<&'static str>,
    pub orphan_suggestions: Vec<Vec<RelinkCandidateDto>>,
}

pub(super) fn match_orphans_to_candidates<F>(
    workspace_id: &str,
    current_ws_name: &str,
    orphans: &[DbFileRow],
    candidates: &[DiskCandidate],
    mut with_db: F,
) -> MatchResult
where
    F: FnMut(&mut dyn FnMut(&mut Connection) -> Result<(), String>) -> Result<(), String>,
{
    let mut orphan_consumed = vec![false; orphans.len()];
    let mut cand_consumed = vec![false; candidates.len()];
    let mut planned_relinks: Vec<(usize, usize, &'static str)> = Vec::new();
    let mut orphan_reasons: Vec<&'static str> = vec!["missing"; orphans.len()];
    let mut orphan_suggestions: Vec<Vec<RelinkCandidateDto>> = vec![Vec::new(); orphans.len()];

    // Pass A: Exact 1-to-1 NTFS/inode `fs_id` match
    {
        let mut orphans_by_fs: HashMap<&str, Vec<usize>> = HashMap::new();
        for (i, o) in orphans.iter().enumerate() {
            if !o.fs_id.is_empty() {
                orphans_by_fs.entry(o.fs_id.as_str()).or_default().push(i);
            }
        }
        let mut cands_by_fs: HashMap<&str, Vec<usize>> = HashMap::new();
        for (j, c) in candidates.iter().enumerate() {
            if !c.fs_id.is_empty() {
                cands_by_fs.entry(c.fs_id.as_str()).or_default().push(j);
            }
        }

        for (fs_key, o_indices) in orphans_by_fs {
            if let Some(c_indices) = cands_by_fs.get(fs_key) {
                if o_indices.len() == 1 && c_indices.len() == 1 {
                    let oi = o_indices[0];
                    let ci = c_indices[0];
                    if orphans[oi].size_bytes > 0 && candidates[ci].is_dir {
                        continue;
                    }
                    orphan_consumed[oi] = true;
                    cand_consumed[ci] = true;
                    planned_relinks.push((oi, ci, "fs_id"));
                } else {
                    for &oi in &o_indices {
                        orphan_reasons[oi] = "ambiguous_duplicate";
                        for &ci in c_indices {
                            orphan_suggestions[oi].push(RelinkCandidateDto {
                                workspace_id: workspace_id.to_string(),
                                workspace_name: current_ws_name.to_string(),
                                rel_path: candidates[ci].rel_path.clone(),
                                name: candidates[ci].name.clone(),
                                match_kind: "fs_id".to_string(),
                                cross_workspace: false,
                            });
                        }
                    }
                }
            }
        }
    }

    // Pass B: Exact 1-to-1 `(size_bytes, quick_hash)` match (for files >= 64 bytes)
    {
        let mut orphans_by_hash: HashMap<(i64, &str), Vec<usize>> = HashMap::new();
        for (i, o) in orphans.iter().enumerate() {
            if orphan_consumed[i] {
                continue;
            }
            if o.size_bytes >= QUICK_HASH_MIN_BYTES as i64 && !o.quick_hash.is_empty() {
                orphans_by_hash
                    .entry((o.size_bytes, o.quick_hash.as_str()))
                    .or_default()
                    .push(i);
            }
        }

        let mut cands_by_hash: HashMap<(i64, &str), Vec<usize>> = HashMap::new();
        for (j, c) in candidates.iter().enumerate() {
            if cand_consumed[j] || c.is_dir {
                continue;
            }
            if c.size_bytes >= QUICK_HASH_MIN_BYTES as i64 && !c.quick_hash.is_empty() {
                cands_by_hash
                    .entry((c.size_bytes, c.quick_hash.as_str()))
                    .or_default()
                    .push(j);
            }
        }

        for (key, o_indices) in orphans_by_hash {
            if let Some(c_indices) = cands_by_hash.get(&key) {
                if o_indices.len() == 1 && c_indices.len() == 1 {
                    let oi = o_indices[0];
                    let ci = c_indices[0];
                    orphan_consumed[oi] = true;
                    cand_consumed[ci] = true;
                    planned_relinks.push((oi, ci, "content_hash"));
                } else {
                    for &oi in &o_indices {
                        orphan_reasons[oi] = "ambiguous_duplicate";
                        for &ci in c_indices {
                            if !orphan_suggestions[oi]
                                .iter()
                                .any(|s| !s.cross_workspace && s.rel_path == candidates[ci].rel_path)
                            {
                                orphan_suggestions[oi].push(RelinkCandidateDto {
                                    workspace_id: workspace_id.to_string(),
                                    workspace_name: current_ws_name.to_string(),
                                    rel_path: candidates[ci].rel_path.clone(),
                                    name: candidates[ci].name.clone(),
                                    match_kind: "content_hash".to_string(),
                                    cross_workspace: false,
                                });
                            }
                        }
                    }
                }
            }
        }
    }

    // Pass C: Helpful manual suggestions for remaining unresolved orphans
    let unresolved_indices: Vec<usize> = (0..orphans.len())
        .filter(|&i| !orphan_consumed[i])
        .collect();

    if !unresolved_indices.is_empty() {
        for &oi in &unresolved_indices {
            let old_name = Path::new(&orphans[oi].rel_path)
                .file_name()
                .map(|n| n.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            if old_name.is_empty() {
                continue;
            }
            for (ci, c) in candidates.iter().enumerate() {
                if cand_consumed[ci] {
                    continue;
                }
                if c.name.to_lowercase() == old_name
                    && !orphan_suggestions[oi]
                        .iter()
                        .any(|s| !s.cross_workspace && s.rel_path == c.rel_path)
                {
                    orphan_suggestions[oi].push(RelinkCandidateDto {
                        workspace_id: workspace_id.to_string(),
                        workspace_name: current_ws_name.to_string(),
                        rel_path: c.rel_path.clone(),
                        name: c.name.clone(),
                        match_kind: "same_name".to_string(),
                        cross_workspace: false,
                    });
                    if orphan_suggestions[oi].len() >= 6 {
                        break;
                    }
                }
            }
        }

        attach_cross_workspace_suggestions(
            workspace_id,
            orphans,
            &unresolved_indices,
            &mut orphan_suggestions,
            &mut with_db,
        );
    }

    MatchResult {
        orphan_consumed,
        planned_relinks,
        orphan_reasons,
        orphan_suggestions,
    }
}

fn attach_cross_workspace_suggestions<F>(
    workspace_id: &str,
    orphans: &[DbFileRow],
    unresolved_indices: &[usize],
    orphan_suggestions: &mut [Vec<RelinkCandidateDto>],
    with_db: &mut F,
) where
    F: FnMut(&mut dyn FnMut(&mut Connection) -> Result<(), String>) -> Result<(), String>,
{
    let mut other_workspaces: Vec<OtherWorkspaceInfo> = Vec::new();
    let _ = with_db(&mut |conn| {
        let mut stmt = conn
            .prepare("SELECT id, name, path FROM workspaces WHERE id != ?1")
            .map_err(|e| e.to_string())?;
        let ws_rows: Vec<(String, String, String)> = stmt
            .query_map(params![workspace_id], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?))
            })
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();
        drop(stmt);

        for (oid, oname, opath) in ws_rows {
            let oroot = resolve_stored_path(&opath);
            if !oroot.is_dir() {
                continue;
            }
            let mut indexed = HashSet::new();
            if let Ok(mut fstmt) = conn.prepare(
                "SELECT rel_path FROM files WHERE workspace_id = ?1 AND missing_since = 0",
            ) {
                if let Ok(frows) = fstmt.query_map(params![&oid], |r| r.get::<_, String>(0)) {
                    for rp in frows.flatten() {
                        indexed.insert(rp);
                    }
                }
            }
            other_workspaces.push(OtherWorkspaceInfo {
                id: oid,
                name: oname,
                root: oroot,
                indexed_rel_paths: indexed,
            });
        }
        Ok(())
    });

    let want_other_fs: HashSet<&str> = unresolved_indices
        .iter()
        .filter_map(|&oi| {
            let id = orphans[oi].fs_id.as_str();
            if id.is_empty() { None } else { Some(id) }
        })
        .collect();
    let want_other_sizes: HashSet<i64> = unresolved_indices
        .iter()
        .filter(|&&oi| {
            orphans[oi].size_bytes >= QUICK_HASH_MIN_BYTES as i64
                && !orphans[oi].quick_hash.is_empty()
        })
        .map(|&oi| orphans[oi].size_bytes)
        .collect();

    if other_workspaces.is_empty() || (want_other_fs.is_empty() && want_other_sizes.is_empty()) {
        return;
    }

    for ows in other_workspaces {
        let mut owalked = Vec::new();
        walk_workspace_entries(&ows.root, &ows.root, "", 8, 6_000, &mut owalked);
        for (name, rel_path, full_path, is_dir) in owalked {
            if ows.indexed_rel_paths.contains(&rel_path) {
                continue;
            }
            let Ok(meta) = fs::symlink_metadata(&full_path) else {
                continue;
            };
            if meta.file_type().is_symlink() {
                continue;
            }
            let size_bytes = if is_dir { 0i64 } else { meta.len() as i64 };
            let fs_id = if !want_other_fs.is_empty() {
                get_fs_id(&full_path).unwrap_or_default()
            } else {
                String::new()
            };
            let quick_hash = if !is_dir && want_other_sizes.contains(&size_bytes) {
                compute_quick_hash(&full_path, meta.len()).unwrap_or_default()
            } else {
                String::new()
            };

            for &oi in unresolved_indices {
                let o = &orphans[oi];
                let match_kind = if !o.fs_id.is_empty() && o.fs_id == fs_id {
                    Some("fs_id")
                } else if !is_dir
                    && o.size_bytes >= QUICK_HASH_MIN_BYTES as i64
                    && o.size_bytes == size_bytes
                    && !o.quick_hash.is_empty()
                    && o.quick_hash == quick_hash
                {
                    Some("content_hash")
                } else {
                    None
                };

                if let Some(mk) = match_kind {
                    if !orphan_suggestions[oi]
                        .iter()
                        .any(|s| s.workspace_id == ows.id && s.rel_path == rel_path)
                    {
                        orphan_suggestions[oi].push(RelinkCandidateDto {
                            workspace_id: ows.id.clone(),
                            workspace_name: ows.name.clone(),
                            rel_path: rel_path.clone(),
                            name: name.clone(),
                            match_kind: mk.to_string(),
                            cross_workspace: true,
                        });
                    }
                }
            }
        }
    }
}
