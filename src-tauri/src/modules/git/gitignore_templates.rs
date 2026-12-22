use std::collections::HashSet;
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitignoreTemplateDto {
    pub id: String,
    pub label: String,
    pub description: String,
    pub content: String,
}

struct TemplateDef {
    id: &'static str,
    label: &'static str,
    description: &'static str,
    content: &'static str,
}

const TEMPLATES: &[TemplateDef] = &[
    TemplateDef {
        id: "general",
        label: "General / OS",
        description: "OS thumbnails, editor temp files, logs, and local env files",
        content: "# OS\n.DS_Store\nThumbs.db\ndesktop.ini\n\n# Logs & temp\n*.log\n*.tmp\n*.bak\n*.swp\n\n# Environment\n.env\n.env.local\n.env.*.local\n",
    },
    TemplateDef {
        id: "node",
        label: "Node / Web",
        description: "node_modules, build output, caches, and lock/debug artifacts",
        content: "# Node / Web\nnode_modules/\ndist/\nbuild/\n.next/\n.nuxt/\n.output/\n.cache/\n.vite/\ncoverage/\n*.tsbuildinfo\nnpm-debug.log*\nyarn-error.log*\npnpm-debug.log*\n.env\n.env.local\n",
    },
    TemplateDef {
        id: "rust",
        label: "Rust",
        description: "Cargo target artifacts and backup files",
        content: "# Rust\n/target/\n**/*.rs.bk\n*.pdb\n",
    },
    TemplateDef {
        id: "tauri",
        label: "Tauri",
        description: "Combined Web + Rust/Tauri build outputs",
        content: "# Tauri\nnode_modules/\ndist/\nsrc-tauri/target/\nsrc-tauri/gen/schemas/\n*.log\n.env\n.env.local\n",
    },
    TemplateDef {
        id: "python",
        label: "Python",
        description: "Bytecode, virtualenvs, caches, and test/build artifacts",
        content: "# Python\n__pycache__/\n*.py[cod]\n*$py.class\n.venv/\nvenv/\nenv/\n.pytest_cache/\n.mypy_cache/\n.ruff_cache/\ndist/\nbuild/\n*.egg-info/\n.env\n",
    },
    TemplateDef {
        id: "go",
        label: "Go",
        description: "Compiled binaries, test artifacts, and workspace files",
        content: "# Go\n*.exe\n*.exe~\n*.dll\n*.so\n*.dylib\n*.test\n*.out\n/bin/\ngo.work\n",
    },
    TemplateDef {
        id: "unity",
        label: "Unity / Godot",
        description: "Engine caches, generated libraries, and local builds",
        content: "# Unity\n[Ll]ibrary/\n[Tt]emp/\n[Oo]bj/\n[Bb]uild/\n[Bb]uilds/\n[Ll]ogs/\n[Uu]ser[Ss]ettings/\n*.csproj\n*.sln\n\n# Godot\n.godot/\nexport_presets.cfg\n",
    },
    TemplateDef {
        id: "media",
        label: "Design / Media",
        description: "Render caches, proxy files, and autosave backups",
        content: "# Design & Media\n*.tmp\n*.bak\n*.autosave\n*Cache/\n*cache/\nRendered/\nProxies/\nAdobe Premiere Pro Auto-Save/\n.DS_Store\nThumbs.db\n",
    },
];

pub fn list_templates() -> Vec<GitignoreTemplateDto> {
    TEMPLATES
        .iter()
        .map(|t| GitignoreTemplateDto {
            id: t.id.to_string(),
            label: t.label.to_string(),
            description: t.description.to_string(),
            content: t.content.to_string(),
        })
        .collect()
}

pub fn find_template(id: &str) -> Option<&'static str> {
    TEMPLATES
        .iter()
        .find(|t| t.id.eq_ignore_ascii_case(id.trim()))
        .map(|t| t.content)
}

/// Appends lines from `additions` that are not already present in `existing`
/// (ignoring empty lines and comments when deduplicating, while preserving new comments
/// only if at least one new pattern follows them).
pub fn merge_gitignore_lines(existing: &str, additions: &[String]) -> (String, usize) {
    let mut seen: HashSet<String> = existing
        .lines()
        .map(|l| l.trim())
        .filter(|l| !l.is_empty() && !l.starts_with('#'))
        .map(|l| l.to_string())
        .collect();

    let mut to_append: Vec<String> = Vec::new();
    let mut added_count = 0usize;

    for raw in additions {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        if trimmed.starts_with('#') {
            continue;
        }
        if seen.insert(trimmed.to_string()) {
            to_append.push(trimmed.to_string());
            added_count += 1;
        }
    }

    if added_count == 0 {
        return (existing.to_string(), 0);
    }

    let mut out = existing.replace("\r\n", "\n");
    if !out.is_empty() && !out.ends_with('\n') {
        out.push('\n');
    }
    if !out.is_empty() && !out.ends_with("\n\n") {
        out.push('\n');
    }
    for line in to_append {
        out.push_str(&line);
        out.push('\n');
    }

    (out, added_count)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn merge_deduplicates_existing_entries() {
        let existing = "node_modules/\ndist/\n";
        let additions = vec![
            "# Node".to_string(),
            "node_modules/".to_string(),
            "dist/".to_string(),
            ".env".to_string(),
        ];
        let (merged, added) = merge_gitignore_lines(existing, &additions);
        assert_eq!(added, 1);
        assert!(merged.contains(".env\n"));
        assert_eq!(merged.matches("node_modules/").count(), 1);
    }

    #[test]
    fn merge_on_empty_file() {
        let (merged, added) = merge_gitignore_lines("", &["target/".into(), "*.log".into()]);
        assert_eq!(added, 2);
        assert_eq!(merged, "target/\n*.log\n");
    }

    #[test]
    fn merge_idempotent_second_run() {
        let (first, added1) = merge_gitignore_lines("dist/", &["node_modules/".into(), "dist/".into()]);
        assert_eq!(added1, 1);
        let (second, added2) = merge_gitignore_lines(&first, &["node_modules/".into(), "dist/".into()]);
        assert_eq!(added2, 0);
        assert_eq!(first, second);
    }
}
