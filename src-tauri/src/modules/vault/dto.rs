use serde::{Deserialize, Serialize};

// ============================================================================
// Constants
// ============================================================================

pub(super) const KDF_DEFAULT_MEM_KIB: u32 = 65_536; // 64 MiB
pub(super) const KDF_DEFAULT_ITERATIONS: u32 = 3;
pub(super) const KDF_DEFAULT_PARALLELISM: u32 = 4;
pub(super) const RECOVERY_KEY_COUNT: usize = 6;
pub(super) const RECOVERY_KEY_LEN: usize = 32; // 32 Crockford Base32 chars = 160 bits of entropy
pub(super) const FILE_MAGIC: &[u8; 6] = b"ATVF01";
pub(super) const FILE_CHUNK_SIZE: usize = 64 * 1024;
pub(super) const MAX_TEXT_PREVIEW_BYTES: u64 = 1024 * 1024; // 1 MiB
pub(super) const MAX_IMAGE_PREVIEW_BYTES: u64 = 10 * 1024 * 1024; // 10 MiB
pub(super) const MAX_IMPORT_FILE_BYTES: u64 = 25 * 1024 * 1024; // 25 MiB

pub(super) const CROCKFORD_ALPHABET: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";
pub(super) const VAULT_MODULE_ID: &str = "vault";

// ============================================================================
// DTOs
// ============================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultStatusDto {
    pub initialized: bool,
    pub unlocked: bool,
    pub vault_id: String,
    pub item_count: i64,
    pub recovery_keys_remaining: i64,
    pub auto_lock_minutes: i64,
    pub clipboard_clear_seconds: i64,
    pub lockout_remaining_seconds: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultRecoveryKitDto {
    pub status: VaultStatusDto,
    pub recovery_codes: Vec<String>,
    pub recovery_kit_text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultEnvEntry {
    pub key: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct VaultRecoveryCodeEntry {
    pub code: String,
    #[serde(default)]
    pub used: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct VaultFolderPayload {
    pub(super) name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultFolderDto {
    pub id: String,
    pub name: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct VaultItemPayload {
    pub title: String,
    #[serde(default)]
    pub folder_id: String,
    #[serde(default)]
    pub username: String,
    #[serde(default)]
    pub password: String,
    #[serde(default)]
    pub urls: Vec<String>,
    #[serde(default)]
    pub totp_secret: String,
    #[serde(default)]
    pub recovery_key: String,
    #[serde(default)]
    pub recovery_codes: Vec<VaultRecoveryCodeEntry>,
    #[serde(default)]
    pub provider: String,
    #[serde(default)]
    pub api_key: String,
    #[serde(default)]
    pub env_entries: Vec<VaultEnvEntry>,
    #[serde(default)]
    pub license_key: String,
    #[serde(default)]
    pub registered_email: String,
    #[serde(default)]
    pub expires_at: String,
    #[serde(default)]
    pub file_name: String,
    #[serde(default)]
    pub file_ext: String,
    #[serde(default)]
    pub mime_type: String,
    #[serde(default)]
    pub original_size_bytes: u64,
    #[serde(default)]
    pub sha256: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultItemDto {
    pub id: String,
    pub item_type: String,
    pub workspace_id: String,
    pub pinned: bool,
    pub blob_size_bytes: u64,
    pub payload: VaultItemPayload,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateVaultItemInput {
    pub item_type: String,
    pub workspace_id: Option<String>,
    pub pinned: Option<bool>,
    pub payload: VaultItemPayload,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateVaultItemInput {
    pub id: String,
    pub item_type: Option<String>,
    pub workspace_id: Option<String>,
    pub pinned: Option<bool>,
    pub payload: VaultItemPayload,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultHistoryDto {
    pub id: String,
    pub item: VaultItemDto,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultFilePreviewDto {
    pub kind: String, // "text" | "image" | "binary"
    pub file_name: String,
    pub file_ext: String,
    pub mime_type: String,
    pub original_size_bytes: u64,
    pub sha256: String,
    pub text_content: Option<String>,
    pub image_data_url: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TotpCodeDto {
    pub code: String,
    pub period: u64,
    pub remaining_seconds: u64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PasswordGenOptions {
    pub mode: String, // "password" | "passphrase"
    pub length: Option<usize>,
    pub uppercase: Option<bool>,
    pub lowercase: Option<bool>,
    pub digits: Option<bool>,
    pub symbols: Option<bool>,
    pub avoid_ambiguous: Option<bool>,
    pub word_count: Option<usize>,
    pub separator: Option<String>,
    pub capitalize: Option<bool>,
    pub include_number: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultImportPreviewItemDto {
    pub item_type: String,
    pub title: String,
    pub username: String,
    pub primary_url: String,
    pub folder_name: String,
    pub is_duplicate: bool,
    pub existing_item_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultImportPreviewDto {
    pub detected_format: String,
    pub total_records: usize,
    pub login_count: usize,
    pub note_count: usize,
    pub other_count: usize,
    pub duplicate_count: usize,
    pub new_folders: Vec<String>,
    pub skipped_count: usize,
    pub warnings: Vec<String>,
    pub sample_items: Vec<VaultImportPreviewItemDto>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultImportResultDto {
    pub detected_format: String,
    pub imported_count: usize,
    pub updated_count: usize,
    pub skipped_count: usize,
    pub created_folders_count: usize,
    pub warnings: Vec<String>,
}

pub(super) struct VaultMetaRow {
    pub(super) vault_id: String,
    pub(super) kdf_mem_kib: u32,
    pub(super) kdf_iterations: u32,
    pub(super) kdf_parallelism: u32,
    pub(super) master_salt: String,
    pub(super) wrapped_dek_nonce: String,
    pub(super) wrapped_dek_ciphertext: String,
    pub(super) auto_lock_minutes: i64,
    pub(super) clipboard_clear_seconds: i64,
}
