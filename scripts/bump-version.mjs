#!/usr/bin/env node
/**
 * Synchronize the Aterves SemVer version across all 4 project manifests:
 *   - package.json
 *   - src-tauri/tauri.conf.json
 *   - src-tauri/Cargo.toml
 *   - installer/Cargo.toml
 *
 * Usage:
 *   node scripts/bump-version.mjs 0.1.0-alpha.2
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const rawArg = process.argv[2];
if (!rawArg) {
  console.error("Usage: node scripts/bump-version.mjs <semver>  (e.g. 0.1.0-alpha.2 or 0.2.0)");
  process.exit(1);
}

const version = rawArg.trim().replace(/^[vV]/, "");
const SEMVER_RE =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

if (!SEMVER_RE.test(version)) {
  console.error(`Invalid SemVer 2.0 version: "${rawArg}"`);
  process.exit(1);
}

function updateJsonVersion(relPath) {
  const absPath = path.join(repoRoot, relPath);
  const raw = fs.readFileSync(absPath, "utf8");
  const updated = raw.replace(
    /("version"\s*:\s*")([^"]+)(")/,
    `$1${version}$3`
  );
  if (updated === raw && !raw.includes(`"version": "${version}"`)) {
    throw new Error(`Could not locate "version" field in ${relPath}`);
  }
  fs.writeFileSync(absPath, updated, "utf8");
  console.log(`  updated ${relPath} -> ${version}`);
}

function updateCargoVersion(relPath) {
  const absPath = path.join(repoRoot, relPath);
  const raw = fs.readFileSync(absPath, "utf8");
  let replaced = false;
  let inPackage = false;

  const lines = raw.split(/\r?\n/);
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const out = lines.map((line) => {
    const trimmed = line.trim();
    if (trimmed.startsWith("[")) {
      inPackage = trimmed === "[package]";
      return line;
    }
    if (inPackage && !replaced && /^version\s*=\s*"[^"]+"/.test(trimmed)) {
      replaced = true;
      return line.replace(/^(version\s*=\s*")([^"]+)(")/, `$1${version}$3`);
    }
    return line;
  });

  if (!replaced) {
    throw new Error(`Could not locate [package] version in ${relPath}`);
  }
  fs.writeFileSync(absPath, out.join(eol), "utf8");
  console.log(`  updated ${relPath} -> ${version}`);
}

console.log(`Syncing Aterves version to ${version}...\n`);
updateJsonVersion("package.json");
updateJsonVersion(path.join("src-tauri", "tauri.conf.json"));
updateCargoVersion(path.join("src-tauri", "Cargo.toml"));
updateCargoVersion(path.join("installer", "Cargo.toml"));
console.log(`\nDone. Commit and push tag v${version} to trigger the R2 release workflow.`);
