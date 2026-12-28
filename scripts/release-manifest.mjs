#!/usr/bin/env node
/**
 * Generate and Ed25519-sign `aterves-update.json` for a built `aterves-setup.exe`.
 *
 * Canonical signed payload (must match `src-tauri/src/core/updater.rs`):
 *   aterves-update-v1\n<version>\n<channel>\n<filename>\n<size>\n<sha256>
 *
 * Usage:
 *   node scripts/release-manifest.mjs [options]
 *     --installer <path>        Path to aterves-setup.exe (default: installer/target/release/aterves-setup.exe)
 *     --out <path>              Output manifest path (default: installer/target/release/aterves-update.json)
 *     --key <path>              Private key PEM path (default: $ATERVES_SIGNING_KEY or ~/.release-keys/updater-private.pem)
 *     --pub-key <path>          Public key file to cross-verify against (default: src-tauri/updater-public.key)
 *     --version <semver>        Override version (default: read from src-tauri/tauri.conf.json)
 *     --channel <stable|prerelease>  Override channel (default: prerelease if version has `-`, else stable)
 *     --notes <text>            Inline release notes string
 *     --notes-file <path>       Read release notes from a Markdown/text file
 *     --skip-version-check      Skip verifying that all 4 manifests declare the same version
 */

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
const skipVersionCheck = args.includes("--skip-version-check");

function getFlagValue(flag) {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length) return args[idx + 1];
  const prefix = `${flag}=`;
  const found = args.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length) : null;
}

function readCargoPackageVersion(relPath) {
  const raw = fs.readFileSync(path.join(repoRoot, relPath), "utf8");
  let inPackage = false;
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith("[")) {
      inPackage = trimmed === "[package]";
      continue;
    }
    if (inPackage) {
      const m = trimmed.match(/^version\s*=\s*"([^"]+)"/);
      if (m) return m[1];
    }
  }
  throw new Error(`Missing [package] version in ${relPath}`);
}

function readAndVerifyVersions() {
  const pkgVer = JSON.parse(
    fs.readFileSync(path.join(repoRoot, "package.json"), "utf8")
  ).version;
  const tauriVer = JSON.parse(
    fs.readFileSync(path.join(repoRoot, "src-tauri", "tauri.conf.json"), "utf8")
  ).version;
  const cargoVer = readCargoPackageVersion(path.join("src-tauri", "Cargo.toml"));
  const installerVer = readCargoPackageVersion(path.join("installer", "Cargo.toml"));

  if (!skipVersionCheck) {
    const versions = new Map([
      ["package.json", pkgVer],
      ["src-tauri/tauri.conf.json", tauriVer],
      ["src-tauri/Cargo.toml", cargoVer],
      ["installer/Cargo.toml", installerVer],
    ]);
    const unique = new Set(versions.values());
    if (unique.size > 1) {
      console.error("Version mismatch across project manifests:");
      for (const [file, v] of versions) {
        console.error(`  ${file.padEnd(28)} ${v}`);
      }
      console.error("\nRun `bun run release:version <semver>` to synchronize them.");
      process.exit(1);
    }
  }
  return tauriVer;
}

function loadPrivateKey() {
  const envVal = process.env.ATERVES_SIGNING_KEY?.trim();
  if (envVal) {
    const pem = envVal.includes("BEGIN PRIVATE KEY")
      ? envVal
      : Buffer.from(envVal, "base64").toString("utf8");
    return crypto.createPrivateKey(pem);
  }
  const keyPath =
    getFlagValue("--key") ||
    path.join(os.homedir(), ".release-keys", "updater-private.pem");
  if (!fs.existsSync(keyPath)) {
    console.error(
      `Ed25519 private signing key not found at:\n  ${keyPath}\n\n` +
        `Generate one first with: bun run release:keygen`
    );
    process.exit(1);
  }
  const pem = fs.readFileSync(keyPath, "utf8");
  return crypto.createPrivateKey(pem);
}

function loadEmbeddedPublicKey(pubPath) {
  if (!fs.existsSync(pubPath)) {
    throw new Error(`Public key file not found at ${pubPath}`);
  }
  const line = fs
    .readFileSync(pubPath, "utf8")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith("#"));
  if (!line || line.startsWith("UNCONFIGURED")) {
    throw new Error(
      `Public key at ${pubPath} is not configured. Run \`bun run release:keygen\` first.`
    );
  }
  const raw32 = Buffer.from(line, "base64");
  if (raw32.length !== 32) {
    throw new Error(`Expected 32-byte Ed25519 public key in ${pubPath}, got ${raw32.length} bytes`);
  }
  // Wrap 32-byte raw public key in RFC 8410 Ed25519 SPKI DER header.
  const spkiPrefix = Buffer.from("302a300506032b6570032100", "hex");
  return crypto.createPublicKey({
    key: Buffer.concat([spkiPrefix, raw32]),
    format: "der",
    type: "spki",
  });
}

const version = (getFlagValue("--version") || readAndVerifyVersions()).replace(/^[vV]/, "");
const channel = getFlagValue("--channel") || (version.includes("-") ? "prerelease" : "stable");
if (channel !== "stable" && channel !== "prerelease") {
  console.error(`Invalid --channel "${channel}". Must be "stable" or "prerelease".`);
  process.exit(1);
}

const versionedInstallerPath = path.join(
  repoRoot,
  "installer",
  "target",
  "release",
  `aterves-setup-${version}.exe`
);
const defaultRawInstallerPath = path.join(
  repoRoot,
  "installer",
  "target",
  "release",
  "aterves-setup.exe"
);

let installerPath = getFlagValue("--installer");
if (!installerPath) {
  if (fs.existsSync(versionedInstallerPath)) {
    installerPath = versionedInstallerPath;
  } else if (fs.existsSync(defaultRawInstallerPath)) {
    fs.copyFileSync(defaultRawInstallerPath, versionedInstallerPath);
    installerPath = versionedInstallerPath;
  } else {
    installerPath = versionedInstallerPath;
  }
}
if (!fs.existsSync(installerPath)) {
  console.error(
    `Installer binary not found at:\n  ${installerPath}\n\nBuild it first with: bun run build:installer`
  );
  process.exit(1);
}

const outPath =
  getFlagValue("--out") ||
  path.join(path.dirname(installerPath), "aterves-update.json");
const pubKeyPath =
  getFlagValue("--pub-key") ||
  path.join(repoRoot, "src-tauri", "updater-public.key");

let notes = getFlagValue("--notes") || "";
const notesFile = getFlagValue("--notes-file");
if (notesFile) {
  notes = fs.readFileSync(notesFile, "utf8").trim();
}

const installerBytes = fs.readFileSync(installerPath);
const size = installerBytes.length;
const sha256 = crypto.createHash("sha256").update(installerBytes).digest("hex").toLowerCase();
const filename = path.basename(installerPath);

const canonicalMessage = [
  "aterves-update-v1",
  version,
  channel,
  filename,
  String(size),
  sha256,
].join("\n");

const privateKey = loadPrivateKey();
const signatureBuf = crypto.sign(null, Buffer.from(canonicalMessage, "utf8"), privateKey);
const signatureBase64 = signatureBuf.toString("base64");

// Cross-verify against committed public key to catch key mismatches immediately.
const embeddedPubKey = loadEmbeddedPublicKey(pubKeyPath);
const verified = crypto.verify(
  null,
  Buffer.from(canonicalMessage, "utf8"),
  embeddedPubKey,
  signatureBuf
);
if (!verified) {
  console.error(
    `ERROR: Private key does NOT match the public key in ${pubKeyPath}!\n` +
      `Refusing to write an unverifiable manifest.`
  );
  process.exit(1);
}

const manifest = {
  schemaVersion: 1,
  version,
  tag: `v${version}`,
  channel,
  publishedAt: new Date().toISOString(),
  notes,
  installer: {
    filename,
    size,
    sha256,
  },
  signature: signatureBase64,
};

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

console.log("Signed update manifest generated & verified!\n");
console.log(`  Version  : ${version} (tag: v${version}, channel: ${channel})`);
console.log(`  Installer: ${installerPath} (${(size / (1024 * 1024)).toFixed(2)} MB)`);
console.log(`  SHA-256  : ${sha256.toUpperCase()}`);
console.log(`  Manifest : ${outPath}\n`);
console.log("Upload BOTH files to Cloudflare R2 (cdn.aterves.kurzagin.com):");
console.log(`  - updates/${filename}          (Cache-Control: public, max-age=31536000, immutable)`);
console.log(`  - updates/${channel}.json      (Cache-Control: public, max-age=60)`);
