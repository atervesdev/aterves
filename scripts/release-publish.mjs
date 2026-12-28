#!/usr/bin/env node
/**
 * One-command Aterves release pipeline (no wrangler, no extra npm deps):
 *   1. (Optional) Bump version across all 4 manifests
 *   2. Build app + Windows installer (`bun run build:installer`)
 *   3. Generate & Ed25519-sign channel manifest (`stable.json` / `prerelease.json`)
 *   4. Upload installer + manifest to Cloudflare R2 via standard S3 SigV4 HTTPS PUT
 *   5. Sync `../aterves-page/data/aterves-catalog.ts` (and `public/llms.txt`) with version, size, SHA-256
 *   6. Create/update git tag `v<version>` (and push if `--push` is passed)
 *
 * Usage:
 *   bun run release:publish [semver] [options]
 *     --skip-build          Reuse already-built installer in installer/target/release/
 *     --skip-upload         Skip uploading to R2 (dry-run local build/sign/page sync)
 *     --skip-page           Skip updating ../aterves-page
 *     --skip-tag            Skip creating/updating git tag
 *     --push                Force-update tag on `origin` (for fresh releases)
 *     --notes <text>        Inline release notes
 *     --notes-file <path>   Read release notes from file
 *
 * Env vars (auto-loaded from `.env.release` if present):
 *   R2_ACCOUNT_ID          Cloudflare account ID (or set R2_ENDPOINT directly)
 *   R2_ENDPOINT            Optional override (default: https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com)
 *   R2_BUCKET              R2 bucket name bound to cdn.aterves.kurzagin.com
 *   R2_ACCESS_KEY_ID       R2 S3 API Access Key ID
 *   R2_SECRET_ACCESS_KEY   R2 S3 API Secret Access Key
 *   ATERVES_SIGNING_KEY    Optional (falls back to ~/.release-keys/updater-private.pem)
 */

import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const pageRoot = path.resolve(repoRoot, "..", "aterves-page");
const CDN_BASE = "https://cdn.aterves.kurzagin.com/updates";

const args = process.argv.slice(2);
const hasFlag = (flag) => args.includes(flag);
function getFlagValue(flag) {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length) return args[idx + 1];
  const prefix = `${flag}=`;
  const found = args.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length) : null;
}

function loadEnvFile(filename) {
  const filePath = path.join(repoRoot, filename);
  if (!fs.existsSync(filePath)) return;
  for (const rawLine of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvFile(".env.release");

const positionalVersion = args.find((a) => !a.startsWith("--")) || null;
const skipBuild = hasFlag("--skip-build");
const skipUpload = hasFlag("--skip-upload");
const skipPage = hasFlag("--skip-page");
const skipTag = hasFlag("--skip-tag");
const shouldPush = hasFlag("--push");
const notes = getFlagValue("--notes");
const notesFile = getFlagValue("--notes-file");

function run(cmd, cmdArgs, cwd = repoRoot) {
  execFileSync(cmd, cmdArgs, { stdio: "inherit", cwd, shell: process.platform === "win32" });
}

function hmac(key, data) {
  return crypto.createHmac("sha256", key).update(data, "utf8").digest();
}

function sha256Hex(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function encodeR2Key(key) {
  return key.split("/").map(encodeURIComponent).join("/");
}

async function uploadToR2({ key, filePath, contentType, cacheControl }) {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const endpoint = (
    process.env.R2_ENDPOINT?.trim() ||
    (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "")
  ).replace(/\/+$/, "");
  const bucket = process.env.R2_BUCKET?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();

  const missing = [];
  if (!endpoint) missing.push("R2_ACCOUNT_ID (or R2_ENDPOINT)");
  if (!bucket) missing.push("R2_BUCKET");
  if (!accessKeyId) missing.push("R2_ACCESS_KEY_ID");
  if (!secretAccessKey) missing.push("R2_SECRET_ACCESS_KEY");
  if (missing.length > 0) {
    throw new Error(
      `Missing R2 env vars: ${missing.join(", ")}\n` +
        `Add them to your environment or create aterves/.env.release.`
    );
  }

  const body = fs.readFileSync(filePath);
  const payloadHash = sha256Hex(body);
  const region = "auto";
  const service = "s3";

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, ""); // YYYYMMDDTHHMMSSZ
  const dateStamp = amzDate.slice(0, 8);

  const url = new URL(`${endpoint}/${bucket}/${encodeR2Key(key)}`);
  const headersToSign = {
    "cache-control": cacheControl,
    "content-type": contentType,
    host: url.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };

  const sortedHeaderKeys = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedHeaderKeys
    .map((k) => `${k}:${headersToSign[k]}\n`)
    .join("");
  const signedHeaders = sortedHeaderKeys.join(";");

  const canonicalRequest = [
    "PUT",
    url.pathname,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, "aws4_request");
  const signature = crypto
    .createHmac("sha256", kSigning)
    .update(stringToSign, "utf8")
    .digest("hex");

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const resp = await fetch(url, {
    method: "PUT",
    headers: {
      "Cache-Control": cacheControl,
      "Content-Type": contentType,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      Authorization: authorization,
    },
    body,
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`R2 PUT ${key} failed (${resp.status} ${resp.statusText}): ${errText}`);
  }
  console.log(`  uploaded ${CDN_BASE}/${path.posix.basename(key)} (${(body.length / (1024 * 1024)).toFixed(2)} MB)`);
}

function updatePublicPage({ version, sizeBytes, sha256 }) {
  const catalogPath = path.join(pageRoot, "data", "aterves-catalog.ts");
  if (!fs.existsSync(catalogPath)) {
    console.log("  skipped aterves-page (not found at ../aterves-page)");
    return;
  }
  const sizeMb = `${(sizeBytes / (1024 * 1024)).toFixed(2)} MB`;
  let raw = fs.readFileSync(catalogPath, "utf8");
  raw = raw.replace(
    /(const\s+ATERVES_VERSION\s*=\s*")([^"]+)(")/,
    `$1${version}$3`
  );
  raw = raw.replace(
    /(version:\s*")([^"]+)(")/,
    `$1${version}$3`
  );
  raw = raw.replace(
    /(installerSize:\s*")([^"]+)(")/,
    `$1${sizeMb}$3`
  );
  raw = raw.replace(
    /(installerSha256:\s*\r?\n?\s*")([0-9A-Fa-f]{64})(")/,
    `$1${sha256.toUpperCase()}$3`
  );
  fs.writeFileSync(catalogPath, raw, "utf8");
  console.log(`  updated ../aterves-page/data/aterves-catalog.ts -> v${version} (${sizeMb})`);

  const llmsPath = path.join(pageRoot, "public", "llms.txt");
  if (fs.existsSync(llmsPath)) {
    const llms = fs.readFileSync(llmsPath, "utf8").replace(
      /(Latest Release:\s*https:\/\/github\.com\/atervesdev\/aterves\/releases\/tag\/v)([^\s]+)/,
      `$1${version}`
    );
    fs.writeFileSync(llmsPath, llms, "utf8");
    console.log(`  updated ../aterves-page/public/llms.txt -> v${version}`);
  }
}

async function main() {
  if (positionalVersion) {
    console.log(`\n[1/5] Bumping version to ${positionalVersion}...`);
    run("node", ["scripts/bump-version.mjs", positionalVersion]);
  }

  const version = JSON.parse(
    fs.readFileSync(path.join(repoRoot, "package.json"), "utf8")
  ).version;
  const channel = version.includes("-") ? "prerelease" : "stable";
  const exeName = `aterves-setup-${version}.exe`;
  const exePath = path.join(repoRoot, "installer", "target", "release", exeName);
  const manifestPath = path.join(
    repoRoot,
    "installer",
    "target",
    "release",
    `${channel}.json`
  );

  if (!skipBuild) {
    console.log(`\n[2/5] Building Aterves v${version}...`);
    run("bun", ["run", "build:installer"]);
  } else {
    console.log(`\n[2/5] Skipping build (--skip-build)`);
  }

  console.log(`\n[3/5] Signing ${channel}.json manifest...`);
  const signArgs = [
    "scripts/release-manifest.mjs",
    "--version",
    version,
    "--channel",
    channel,
    "--out",
    manifestPath,
  ];
  if (notes) signArgs.push("--notes", notes);
  if (notesFile) signArgs.push("--notes-file", notesFile);
  run("node", signArgs);

  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

  if (!skipUpload) {
    console.log(`\n[4/5] Uploading to Cloudflare R2...`);
    await uploadToR2({
      key: `updates/${exeName}`,
      filePath: exePath,
      contentType: "application/vnd.microsoft.portable-executable",
      cacheControl: "public, max-age=31536000, immutable",
    });
    await uploadToR2({
      key: `updates/${channel}.json`,
      filePath: manifestPath,
      contentType: "application/json",
      cacheControl: "public, max-age=60",
    });
  } else {
    console.log(`\n[4/5] Skipping R2 upload (--skip-upload)`);
  }

  if (!skipPage) {
    console.log(`\n[5/5] Syncing public page...`);
    updatePublicPage({
      version,
      sizeBytes: manifest.installer.size,
      sha256: manifest.installer.sha256,
    });
  }

  if (!skipTag) {
    const tag = `v${version}`;
    console.log(`\nUpdating local git tag ${tag}...`);
    run("git", ["tag", "-f", tag]);
    if (shouldPush) {
      run("git", ["push", "-f", "origin", `refs/tags/${tag}`]);
    } else {
      console.log(`  run \`git push -f origin refs/tags/${tag}\` when ready to push the tag.`);
    }
  }

  console.log(`\nRelease v${version} (${channel}) complete.`);
}

main().catch((err) => {
  console.error(`\nRelease failed: ${err.message}`);
  process.exit(1);
});
