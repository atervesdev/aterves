#!/usr/bin/env node
/**
 * Generate an Ed25519 keypair for signing Aterves auto-update manifests.
 *
 * - Public key (raw 32 bytes, Base64) -> `src-tauri/updater-public.key` (committed to Git)
 * - Private key (PKCS#8 PEM)          -> `~/.aterves-release/updater-private.pem` (NEVER commit)
 *
 * Usage:
 *   node scripts/release-keygen.mjs [--force] [--key-path <path>] [--pub-path <path>]
 */

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
const force = args.includes("--force");

function getFlagValue(flag) {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length) return args[idx + 1];
  const prefix = `${flag}=`;
  const found = args.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length) : null;
}

const privateKeyPath =
  getFlagValue("--key-path") ||
  path.join(os.homedir(), ".aterves-release", "updater-private.pem");
const publicKeyPath =
  getFlagValue("--pub-path") ||
  path.join(repoRoot, "src-tauri", "updater-public.key");

if (fs.existsSync(privateKeyPath) && !force) {
  console.error(
    `Refusing to overwrite existing private signing key at:\n  ${privateKeyPath}\n\n` +
      `WARNING: Replacing your signing key breaks auto-updates for existing users.\n` +
      `Pass --force only if you intentionally want to rotate keys.`
  );
  process.exit(1);
}

const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");

// RFC 8410 Ed25519 SPKI DER is 44 bytes: 12-byte ASN.1 header + 32-byte raw public key.
const spkiDer = publicKey.export({ type: "spki", format: "der" });
if (spkiDer.length !== 44) {
  throw new Error(`Unexpected Ed25519 SPKI DER length: ${spkiDer.length}`);
}
const rawPubKey = spkiDer.subarray(spkiDer.length - 32);
const pubKeyBase64 = rawPubKey.toString("base64");

const privatePem = privateKey.export({ type: "pkcs8", format: "pem" });

fs.mkdirSync(path.dirname(privateKeyPath), { recursive: true });
fs.writeFileSync(privateKeyPath, privatePem, { mode: 0o600 });

fs.mkdirSync(path.dirname(publicKeyPath), { recursive: true });
fs.writeFileSync(publicKeyPath, `${pubKeyBase64}\n`, "utf8");

console.log("Ed25519 updater keypair generated successfully.\n");
console.log(`  Public key  (commit this): ${publicKeyPath}`);
console.log(`  Public key  (base64)     : ${pubKeyBase64}`);
console.log(`  Private key (KEEP SECRET): ${privateKeyPath}\n`);
console.log("Next steps:");
console.log("  1. Back up the private key securely (e.g. password manager / encrypted vault).");
console.log("  2. Commit `src-tauri/updater-public.key` so release builds embed it.");
console.log("  3. Build & sign releases with: bun run build:release");
