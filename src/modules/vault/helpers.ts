import {
  Award,
  FileKey2,
  FileLock2,
  FileText,
  KeyRound,
  Terminal,
} from "lucide-react";
import { notifyError, notifyInfo, notifySuccess } from "../../core/notifications";
import { countRecoveryCodes } from "./recovery";
import type {
  VaultEnvEntry,
  VaultFolder,
  VaultItem,
  VaultItemType,
} from "./types";

export type VaultFilter = "all" | "pinned" | VaultItemType;

export const UNFILED_FOLDER_FILTER = "__unfiled__";

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let idx = 0;
  let n = bytes;
  while (n >= 1024 && idx < units.length - 1) {
    n /= 1024;
    idx += 1;
  }
  return `${idx === 0 ? n : n.toFixed(1)} ${units[idx]}`;
}

export function itemTypeMeta(type: VaultItemType) {
  switch (type) {
    case "login":
      return { label: "Login", icon: KeyRound };
    case "api_key":
      return { label: "API / .env", icon: Terminal };
    case "recovery_key":
      return { label: "Recovery Key", icon: FileKey2 };
    case "file":
      return { label: "Encrypted File", icon: FileLock2 };
    case "note":
      return { label: "Secure Note", icon: FileText };
    case "license":
      return { label: "License Key", icon: Award };
  }
}

export function parseEnvBlock(raw: string): VaultEnvEntry[] {
  const parsed: VaultEnvEntry[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const k = trimmed.slice(0, eq).trim().replace(/^export\s+/, "");
    let v = trimmed.slice(eq + 1).trim();
    if (
      v.length >= 2 &&
      ((v.startsWith('"') && v.endsWith('"')) ||
        (v.startsWith("'") && v.endsWith("'")))
    ) {
      v = v.slice(1, -1);
    }
    if (k) parsed.push({ key: k, value: v });
  }
  return parsed;
}

export function computeFolderCounts(
  scopedItems: VaultItem[],
  folderMap: Map<string, VaultFolder>
): { byId: Record<string, number>; unfiled: number } {
  const byId: Record<string, number> = {};
  let unfiled = 0;
  for (const item of scopedItems) {
    const fid = item.payload.folderId;
    if (fid && folderMap.has(fid)) {
      byId[fid] = (byId[fid] ?? 0) + 1;
    } else {
      unfiled += 1;
    }
  }
  return { byId, unfiled };
}

export function filterVaultItems(
  scopedItems: VaultItem[],
  options: {
    folderFilter: string | null;
    folderMap: Map<string, VaultFolder>;
    filter: VaultFilter;
    searchQuery: string;
  }
): VaultItem[] {
  const { folderFilter, folderMap, filter, searchQuery } = options;
  const q = searchQuery.trim().toLowerCase();

  return scopedItems.filter((item) => {
    if (folderFilter === UNFILED_FOLDER_FILTER) {
      if (item.payload.folderId && folderMap.has(item.payload.folderId)) {
        return false;
      }
    } else if (folderFilter) {
      if (item.payload.folderId !== folderFilter) {
        return false;
      }
    }
    if (filter === "pinned" && !item.pinned) return false;
    if (filter !== "all" && filter !== "pinned" && item.itemType !== filter) {
      return false;
    }
    if (!q) return true;
    const p = item.payload;
    const folderName = folderMap.get(p.folderId)?.name.toLowerCase() ?? "";
    return (
      p.title.toLowerCase().includes(q) ||
      p.username.toLowerCase().includes(q) ||
      p.provider.toLowerCase().includes(q) ||
      p.fileName.toLowerCase().includes(q) ||
      p.registeredEmail.toLowerCase().includes(q) ||
      p.notes.toLowerCase().includes(q) ||
      folderName.includes(q) ||
      p.urls.some((u) => u.toLowerCase().includes(q)) ||
      p.tags.some((tag) => tag.toLowerCase().includes(q))
    );
  });
}

export function computeCategoryCounts(
  scopedItems: VaultItem[],
  folderFilter: string | null,
  folderMap: Map<string, VaultFolder>
): Record<VaultFilter, number> {
  const inFolder = scopedItems.filter((item) => {
    if (folderFilter === UNFILED_FOLDER_FILTER) {
      return !(item.payload.folderId && folderMap.has(item.payload.folderId));
    }
    if (folderFilter) {
      return item.payload.folderId === folderFilter;
    }
    return true;
  });

  return {
    all: inFolder.length,
    pinned: inFolder.filter((i) => i.pinned).length,
    login: inFolder.filter((i) => i.itemType === "login").length,
    api_key: inFolder.filter((i) => i.itemType === "api_key").length,
    recovery_key: inFolder.filter((i) => i.itemType === "recovery_key").length,
    file: inFolder.filter((i) => i.itemType === "file").length,
    note: inFolder.filter((i) => i.itemType === "note").length,
    license: inFolder.filter((i) => i.itemType === "license").length,
  };
}

export function getVaultItemSubtitle(item: VaultItem): string {
  switch (item.itemType) {
    case "login":
      return item.payload.username || item.payload.urls[0] || "Login";
    case "api_key":
      return (
        item.payload.provider || `${item.payload.envEntries.length} env vars`
      );
    case "recovery_key": {
      const codes = item.payload.recoveryCodes ?? [];
      let codeLabel = "Recovery Key";
      if (codes.length > 0) {
        const { total, unused } = countRecoveryCodes(codes);
        codeLabel = `${unused}/${total} codes unused`;
      } else if (item.payload.recoveryKey?.trim()) {
        codeLabel = "Raw recovery key";
      }
      const prefix = item.payload.provider || item.payload.registeredEmail;
      return prefix ? `${prefix} · ${codeLabel}` : codeLabel;
    }
    case "file":
      return `${item.payload.fileName} · ${formatBytes(
        item.payload.originalSizeBytes
      )}`;
    case "license":
      return item.payload.registeredEmail || "License Key";
    case "note":
      return (
        item.payload.notes.split("\n")[0]?.slice(0, 40) || "Encrypted Note"
      );
  }
}

export function showVaultToast(msg: string): void {
  const lower = msg.toLowerCase();
  const isErr =
    lower.includes("failed") ||
    lower.includes("error") ||
    lower.includes("invalid") ||
    lower.includes("incorrect") ||
    lower.includes("could not") ||
    lower.includes("denied") ||
    lower.includes("locked due to");
  if (isErr) {
    notifyError("Vault notice", msg, {
      category: "vault",
      source: "PLG.31 Vault",
    });
  } else if (lower.includes("copied") || lower.includes("locked")) {
    notifyInfo(msg, {
      category: "vault",
      source: "PLG.31 Vault",
    });
  } else {
    notifySuccess(msg, {
      category: "vault",
      source: "PLG.31 Vault",
    });
  }
}
