export type VaultItemType = "login" | "api_key" | "note" | "license" | "file";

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

export interface VaultItemPayload {
  title: string;
  username: string;
  password: string;
  urls: string[];
  totpSecret: string;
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

export function createEmptyPayload(overrides: Partial<VaultItemPayload> = {}): VaultItemPayload {
  return {
    title: "",
    username: "",
    password: "",
    urls: [],
    totpSecret: "",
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
