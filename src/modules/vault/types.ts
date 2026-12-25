export type VaultItemType =
  | "login"
  | "api_key"
  | "recovery_key"
  | "note"
  | "license"
  | "file";

export interface VaultStatus {
  initialized: boolean;
  unlocked: boolean;
  vaultId: string;
  itemCount: number;
  recoveryKeysRemaining: number;
  autoLockMinutes: number;
  clipboardClearSeconds: number;
  lockoutRemainingSeconds: number;
}

export interface VaultRecoveryKit {
  status: VaultStatus;
  recoveryCodes: string[];
  recoveryKitText: string;
}

export interface VaultEnvEntry {
  key: string;
  value: string;
}

export interface VaultRecoveryCodeEntry {
  code: string;
  used: boolean;
}

export interface VaultFolder {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

export interface VaultItemPayload {
  title: string;
  folderId: string;
  username: string;
  password: string;
  urls: string[];
  totpSecret: string;
  recoveryKey: string;
  recoveryCodes: VaultRecoveryCodeEntry[];
  provider: string;
  apiKey: string;
  envEntries: VaultEnvEntry[];
  licenseKey: string;
  registeredEmail: string;
  expiresAt: string;
  fileName: string;
  fileExt: string;
  mimeType: string;
  originalSizeBytes: number;
  sha256: string;
  notes: string;
  tags: string[];
}

export interface VaultItem {
  id: string;
  itemType: VaultItemType;
  workspaceId: string;
  pinned: boolean;
  blobSizeBytes: number;
  payload: VaultItemPayload;
  createdAt: number;
  updatedAt: number;
}

export interface VaultFilePreview {
  kind: "text" | "image" | "binary";
  fileName: string;
  fileExt: string;
  mimeType: string;
  originalSizeBytes: number;
  sha256: string;
  textContent: string | null;
  imageDataUrl: string | null;
}

export interface TotpCode {
  code: string;
  period: number;
  remainingSeconds: number;
}

export interface PasswordGenOptions {
  mode: "password" | "passphrase";
  length?: number;
  uppercase?: boolean;
  lowercase?: boolean;
  digits?: boolean;
  symbols?: boolean;
  avoidAmbiguous?: boolean;
  wordCount?: number;
  separator?: string;
  capitalize?: boolean;
  includeNumber?: boolean;
}

export type VaultImportFormat =
  | "auto"
  | "bitwarden_json"
  | "bitwarden_csv"
  | "browser_csv"
  | "aterves_json";

export type VaultImportDuplicateStrategy = "skip" | "overwrite" | "keep_both";

export interface VaultImportPreviewItem {
  itemType: VaultItemType;
  title: string;
  username: string;
  primaryUrl: string;
  folderName: string;
  isDuplicate: boolean;
  existingItemId: string | null;
}

export interface VaultImportPreview {
  detectedFormat: Exclude<VaultImportFormat, "auto">;
  totalRecords: number;
  loginCount: number;
  noteCount: number;
  otherCount: number;
  duplicateCount: number;
  newFolders: string[];
  skippedCount: number;
  warnings: string[];
  sampleItems: VaultImportPreviewItem[];
}

export interface VaultImportResult {
  detectedFormat: Exclude<VaultImportFormat, "auto">;
  importedCount: number;
  updatedCount: number;
  skippedCount: number;
  createdFoldersCount: number;
  warnings: string[];
}

export function createEmptyPayload(overrides: Partial<VaultItemPayload> = {}): VaultItemPayload {
  return {
    title: "",
    folderId: "",
    username: "",
    password: "",
    urls: [],
    totpSecret: "",
    recoveryKey: "",
    recoveryCodes: [],
    provider: "",
    apiKey: "",
    envEntries: [],
    licenseKey: "",
    registeredEmail: "",
    expiresAt: "",
    fileName: "",
    fileExt: "",
    mimeType: "",
    originalSizeBytes: 0,
    sha256: "",
    notes: "",
    tags: [],
    ...overrides,
  };
}
