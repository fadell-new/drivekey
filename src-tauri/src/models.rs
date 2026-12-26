use serde::{Deserialize, Serialize};
use std::time::{SystemTime, UNIX_EPOCH};

pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WebsiteCategory {
    Productivity,
    Developer,
    Finance,
    Social,
    Shopping,
    Entertainment,
    Education,
    Government,
    Healthcare,
    Other,
}

impl WebsiteCategory {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Productivity => "productivity",
            Self::Developer => "developer",
            Self::Finance => "finance",
            Self::Social => "social",
            Self::Shopping => "shopping",
            Self::Entertainment => "entertainment",
            Self::Education => "education",
            Self::Government => "government",
            Self::Healthcare => "healthcare",
            Self::Other => "other",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        Some(match value {
            "productivity" => Self::Productivity,
            "developer" => Self::Developer,
            "finance" => Self::Finance,
            "social" => Self::Social,
            "shopping" => Self::Shopping,
            "entertainment" => Self::Entertainment,
            "education" => Self::Education,
            "government" => Self::Government,
            "healthcare" => Self::Healthcare,
            "other" => Self::Other,
            _ => return None,
        })
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AuthenticationType {
    BrowserSession,
    CredentialManager,
    Passkey,
    Manual,
}

impl AuthenticationType {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::BrowserSession => "browser_session",
            Self::CredentialManager => "credential_manager",
            Self::Passkey => "passkey",
            Self::Manual => "manual",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        Some(match value {
            "browser_session" => Self::BrowserSession,
            "credential_manager" => Self::CredentialManager,
            "passkey" => Self::Passkey,
            "manual" => Self::Manual,
            _ => return None,
        })
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SessionAvailability {
    Unknown,
    Pending,
    Available,
    Unavailable,
    Expired,
}

impl SessionAvailability {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Unknown => "unknown",
            Self::Pending => "pending",
            Self::Available => "available",
            Self::Unavailable => "unavailable",
            Self::Expired => "expired",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        Some(match value {
            "unknown" => Self::Unknown,
            "pending" => Self::Pending,
            "available" => Self::Available,
            "unavailable" => Self::Unavailable,
            "expired" => Self::Expired,
            _ => return None,
        })
    }
}

pub const PROVIDER_SESSION_VALIDITY: &str = "unknown";

// ---------------------------------------------------------------------------
// Command inputs
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InspectUrlInput {
    pub url: String,
    #[serde(default)]
    pub allow_http: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebsiteDraftInput {
    pub name: String,
    pub url: String,
    pub category: WebsiteCategory,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub icon_url: Option<String>,
    pub enforce_https: bool,
    #[serde(default)]
    pub domain_allowlist: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountFieldsInput {
    pub display_name: String,
    pub username_label: String,
    #[serde(default)]
    pub description: Option<String>,
    pub color: String,
    pub icon: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountCreateInput {
    #[serde(flatten)]
    pub fields: AccountFieldsInput,
    pub authentication_type: AuthenticationType,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CredentialInput {
    pub password: String,
}

// Write-only by convention: Debug output is always redacted so the secret cannot leak into logs.
impl std::fmt::Debug for CredentialInput {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("CredentialInput { password: \"[REDACTED]\" }")
    }
}

impl std::fmt::Debug for VaultPasswordInput {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("VaultPasswordInput { password: \"[REDACTED]\" }")
    }
}

impl std::fmt::Debug for CopyCredentialInput {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("CopyCredentialInput")
            .field("account_id", &self.account_id)
            .field("target_origin", &self.target_origin)
            .field(
                "master_password",
                &self.master_password.as_ref().map(|_| "[REDACTED]"),
            )
            .finish()
    }
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebsiteSettingsInput {
    #[serde(default)]
    pub auto_open: bool,
    #[serde(default = "default_true")]
    pub require_unlock: bool,
    #[serde(default = "default_true")]
    pub require_auth_before_autofill: bool,
    #[serde(default = "default_true")]
    pub enforce_https: bool,
    #[serde(default)]
    pub disable_autofill: bool,
    #[serde(default = "default_true")]
    pub clear_workspace_on_exit: bool,
    #[serde(default = "default_true")]
    pub reauth_notification: bool,
    #[serde(default = "default_true")]
    pub session_persistence: bool,
    #[serde(default)]
    pub domain_allowlist: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebsiteFieldsInput {
    pub name: String,
    pub url: String,
    pub category: WebsiteCategory,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub icon_url: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateWebsiteInput {
    pub website: WebsiteFieldsInput,
    pub account: AccountCreateInput,
    #[serde(default)]
    pub credential: Option<CredentialInput>,
    pub settings: WebsiteSettingsInput,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateWebsiteInput {
    pub website_id: String,
    pub website: WebsiteFieldsInput,
    pub settings: WebsiteSettingsInput,
    /// Optional account update applied in the SAME transaction as the website update so an edit
    /// either fully succeeds or fully rolls back.
    #[serde(default)]
    pub account: Option<UpdateAccountInput>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateAccountInput {
    pub website_id: String,
    pub account: AccountCreateInput,
    #[serde(default)]
    pub credential: Option<CredentialInput>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateAccountInput {
    pub account_id: String,
    pub account: AccountFieldsInput,
    #[serde(default)]
    pub credential: Option<CredentialInput>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebsiteIdInput {
    pub website_id: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountIdInput {
    pub account_id: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchWebsiteInput {
    pub account_id: String,
}

/// Write-only master password payload. Intentionally has no `Debug`.
#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultPasswordInput {
    pub password: String,
}

/// Write-only re-authentication payload for credential hand-off. No `Debug`.
#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CopyCredentialInput {
    pub account_id: String,
    pub target_origin: String,
    #[serde(default)]
    pub master_password: Option<String>,
}

// ---------------------------------------------------------------------------
// Validation / inspection outputs
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UrlInspection {
    pub input: String,
    pub url: String,
    pub origin: String,
    pub domain: String,
    pub unicode_domain: String,
    pub scheme: String,
    pub is_idn: bool,
    pub suggested_name: String,
    pub suggested_icon_url: String,
    pub suggested_category: WebsiteCategory,
    pub recognized_brand: bool,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ValidationIssue {
    pub field: String,
    pub code: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NormalizedWebsite {
    pub name: String,
    pub url: String,
    pub origin: String,
    pub domain: String,
    pub unicode_domain: String,
    pub category: WebsiteCategory,
    pub description: Option<String>,
    pub icon_url: Option<String>,
    pub enforce_https: bool,
    pub domain_allowlist: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ValidationReport {
    pub valid: bool,
    pub issues: Vec<ValidationIssue>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub normalized: Option<NormalizedWebsite>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub duplicate_of: Option<String>,
}

// ---------------------------------------------------------------------------
// Public views (metadata only — never secrets)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WebsiteProfile {
    pub id: String,
    pub name: String,
    pub url: String,
    pub domain: String,
    pub normalized_origin: String,
    pub category: WebsiteCategory,
    pub description: Option<String>,
    pub icon_url: Option<String>,
    pub authentication_type: AuthenticationType,
    pub auto_open: bool,
    pub require_vault_unlock: bool,
    pub require_auth_before_autofill: bool,
    pub enforce_https: bool,
    pub profile_id: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WebsiteSettingsView {
    pub auto_open: bool,
    pub require_unlock: bool,
    pub require_auth_before_autofill: bool,
    pub enforce_https: bool,
    pub disable_autofill: bool,
    pub clear_workspace_on_exit: bool,
    pub reauth_notification: bool,
    pub session_persistence: bool,
    pub domain_allowlist: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AccountView {
    pub id: String,
    pub website_id: String,
    pub display_name: String,
    pub username_label: String,
    pub description: Option<String>,
    pub color: String,
    pub icon: String,
    pub authentication_type: AuthenticationType,
    pub profile_id: Option<String>,
    pub credential_stored: bool,
    pub has_saved_profile: bool,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SessionStatusView {
    pub account_id: String,
    pub profile_id: Option<String>,
    pub availability: SessionAvailability,
    pub last_authenticated_at: Option<i64>,
    pub last_checked_at: Option<i64>,
    pub has_saved_profile: bool,
    pub provider_session_validity: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WebsiteDetail {
    pub website: WebsiteProfile,
    pub settings: WebsiteSettingsView,
    pub accounts: Vec<AccountView>,
    pub sessions: Vec<SessionStatusView>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct VaultStatusView {
    pub initialized: bool,
    pub unlocked: bool,
    pub emergency_locked: bool,
    pub kdf: Option<String>,
    pub memory_kib: Option<u32>,
    pub time_cost: Option<u32>,
    pub parallelism: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UsbStatusView {
    pub connected: bool,
    pub emergency_locked: bool,
    pub monitored: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BrowserInfo {
    pub available: bool,
    pub name: Option<String>,
    pub path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AppStatusView {
    pub vault: VaultStatusView,
    pub usb: UsbStatusView,
    pub browser: BrowserInfo,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LaunchResult {
    pub launched: bool,
    pub account_id: String,
    pub mode: String,
    pub browser_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AuthSessionView {
    pub session_id: String,
    pub account_id: String,
    pub status: String,
    pub started_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DeleteResult {
    pub deleted: bool,
    pub id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CopyCredentialResult {
    pub copied: bool,
    pub clear_after_seconds: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ClearWorkspacesResult {
    pub cleared: usize,
}
