#!/usr/bin/env node
/**
 * File-size guardrail for Aterves ("Small Core, Tiny Modules").
 *
 * Usage:
 *   node scripts/check-file-sizes.mjs             # Report files > 600 LOC (exit 0)
 *   node scripts/check-file-sizes.mjs --strict    # Exit 1 if any non-data source file > --max
 *   node scripts/check-file-sizes.mjs --max=500   # Custom line threshold (default: 600)
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
const strict = args.includes("--strict");
const maxArg = args.find((a) => a.startsWith("--max="));
const MAX_LINES = maxArg ? Number.parseInt(maxArg.split("=")[1], 10) : 600;
const WARN_LINES = Math.min(500, MAX_LINES);

const SCAN_ROOTS = ["src", "src-tauri/src"];
const EXTENSIONS = new Set([".ts", ".tsx", ".css", ".rs"]);
const SKIP_DIRS = new Set(["node_modules", "target", "dist", ".git"]);

// Pure static data/dictionary files (not behavioral God objects)
const DATA_FILES = new Set([
  "src/core/i18n.ts",
  "src/core/regional.ts",
  "src/core/mockData.ts",
  "src/core/components/ZineArt.tsx",
]);

function walk(dir, results = []) {
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) {
        walk(path.join(dir, entry.name), results);
      }
      continue;
    }
    const ext = path.extname(entry.name).toLowerCase();
    if (!EXTENSIONS.has(ext)) continue;
    const abs = path.join(dir, entry.name);
    const rel = path.relative(ROOT, abs).replace(/\\/g, "/");
    const content = fs.readFileSync(abs, "utf8");
    const lines = content.length === 0 ? 0 : content.split(/\r?\n/).length;
    results.push({
      rel,
      lines,
      isData: DATA_FILES.has(rel),
      isTest: rel.includes("__tests__/") || rel.endsWith(".test.ts") || rel.endsWith(".test.tsx") || rel.endsWith("/tests.rs"),
    });
  }
  return results;
}

const allFiles = SCAN_ROOTS.flatMap((rel) => walk(path.join(ROOT, rel)));
allFiles.sort((a, b) => b.lines - a.lines);

const violations = allFiles.filter((f) => !f.isData && !f.isTest && f.lines > MAX_LINES);
const warnings = allFiles.filter((f) => !f.isData && !f.isTest && f.lines > WARN_LINES && f.lines <= MAX_LINES);

console.log(`Aterves LOC Audit — scanned ${allFiles.length} source files (warn > ${WARN_LINES}, max = ${MAX_LINES})`);
console.log("");

if (violations.length === 0) {
  console.log(`PASS: 0 behavioral source files exceed ${MAX_LINES} lines.`);
} else {
  console.log(`OVER LIMIT (${violations.length} files > ${MAX_LINES} lines):`);
  for (const f of violations) {
    console.log(`  ${String(f.lines).padStart(5)}  ${f.rel}`);
  }
}

if (warnings.length > 0) {
  console.log("");
  console.log(`WATCHLIST (${warnings.length} files between ${WARN_LINES + 1}–${MAX_LINES} lines):`);
  for (const f of warnings) {
    console.log(`  ${String(f.lines).padStart(5)}  ${f.rel}`);
  }
}

if (strict && violations.length > 0) {
  process.exit(1);
}
