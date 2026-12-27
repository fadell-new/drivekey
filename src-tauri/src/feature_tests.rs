//! End-to-end service tests for the Add Website backend: registry, accounts, encrypted
//! credentials, browser-session profiles, recovery, locking and USB handling.

use crate::account_manager::{create_account, remove_account, update_account};
use crate::authentication_manager::{
    begin_website_authentication, cleanup_workspaces_on_exit, clear_temporary_workspaces,
    collect_profile_files, decode_archive, encode_archive, launch_website, materialize_profile,
    profile_aad, save_authenticated_profile, PROFILE_ARCHIVE_MAGIC,
};
use crate::browser::{BrowserLauncher, SystemBrowserLauncher};
use crate::credential_manager::{copy_credential_to_clipboard, credential_aad};
use crate::error::AppError;
use crate::models::*;
use crate::session_store::{get_session_status, mark_session_unavailable};
use crate::state::{AppState, ClipboardWriter};
use crate::test_support::*;
use crate::vault_integration::VaultService;
use crate::website_registry::{
    create_website, delete_website, get_website, list_websites, update_website, validate_website,
};
use sqlx::{Row, SqlitePool};
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

const MASTER: &str = "correct horse battery";

fn website_fields(name: &str, url: &str) -> WebsiteFieldsInput {
    WebsiteFieldsInput {
        name: name.into(),
        url: url.into(),
        category: WebsiteCategory::Productivity,
        description: None,
        icon_url: None,
    }
}

fn account_fields(display: &str, username: &str) -> AccountFieldsInput {
    AccountFieldsInput {
        display_name: display.into(),
        username_label: username.into(),
        description: None,
        color: "blue".into(),
        icon: "shield".into(),
    }
}

fn account_create(display: &str, username: &str, auth: AuthenticationType) -> AccountCreateInput {
    AccountCreateInput {
        fields: account_fields(display, username),
        authentication_type: auth,
    }
}

fn default_settings() -> WebsiteSettingsInput {
    WebsiteSettingsInput {
        auto_open: false,
        require_unlock: true,
        require_auth_before_autofill: true,
        enforce_https: true,
        disable_autofill: false,
        clear_workspace_on_exit: true,
        reauth_notification: true,
        session_persistence: true,
        domain_allowlist: Vec::new(),
    }
}

fn create_input(
    name: &str,
    url: &str,
    auth: AuthenticationType,
    password: Option<&str>,
) -> CreateWebsiteInput {
    CreateWebsiteInput {
        website: website_fields(name, url),
        account: account_create("Work account", "user@example.com", auth),
        credential: password.map(|p| CredentialInput {
            password: p.to_string(),
        }),
        settings: default_settings(),
    }
}

fn fields_from_detail(detail: &WebsiteDetail) -> WebsiteFieldsInput {
    WebsiteFieldsInput {
        name: detail.website.name.clone(),
        url: detail.website.url.clone(),
        category: detail.website.category,
        description: detail.website.description.clone(),
        icon_url: detail.website.icon_url.clone(),
    }
}

fn settings_from_detail(detail: &WebsiteDetail) -> WebsiteSettingsInput {
    WebsiteSettingsInput {
        auto_open: detail.settings.auto_open,
        require_unlock: detail.settings.require_unlock,
        require_auth_before_autofill: detail.settings.require_auth_before_autofill,
        enforce_https: detail.settings.enforce_https,
        disable_autofill: detail.settings.disable_autofill,
        clear_workspace_on_exit: detail.settings.clear_workspace_on_exit,
        reauth_notification: detail.settings.reauth_notification,
        session_persistence: detail.settings.session_persistence,
        domain_allowlist: detail.settings.domain_allowlist.clone(),
    }
}

async fn count(pool: &SqlitePool, table: &str) -> i64 {
    sqlx::query_scalar(&format!("SELECT COUNT(*) FROM {table}"))
        .fetch_one(pool)
        .await
        .unwrap()
}

fn contains(haystack: &[u8], needle: &[u8]) -> bool {
    !needle.is_empty() && haystack.windows(needle.len()).any(|w| w == needle)
}

fn write_file(path: &Path, data: &[u8]) {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).unwrap();
    }
    std::fs::write(path, data).unwrap();
}

async fn init_unlocked(h: &TestHarness) {
    init_vault(&h.state, MASTER).await.unwrap();
}

async fn harness_with_browser(
    browser: Arc<dyn BrowserLauncher>,
) -> (tempfile::TempDir, AppState, Arc<FakeClipboard>) {
    let dir = tempfile::tempdir().unwrap();
    let clipboard = FakeClipboard::new();
    let state = AppState::new_for_tests(dir.path().to_path_buf(), browser, clipboard.clone())
        .await
        .unwrap();
    (dir, state, clipboard)
}

// ---------------------------------------------------------------------------
// Registration, validation and duplicate detection
// ---------------------------------------------------------------------------

#[tokio::test]
async fn create_website_with_credential_stores_only_ciphertext_and_safe_metadata() {
    let h = harness().await;
    init_unlocked(&h).await;
    let mut input = create_input(
        "Example Site",
        "Example.com/login",
        AuthenticationType::CredentialManager,
        Some("S3cret!Passw0rd"),
    );
    input.settings.auto_open = true;
    input.settings.domain_allowlist = vec!["Accounts.Google.com".into(), "*.okta.com".into()];

    let detail = create_website(&h.state, input).await.unwrap();
    assert_eq!(detail.website.name, "Example Site");
    assert_eq!(detail.website.normalized_origin, "https://example.com");
    assert_eq!(detail.website.domain, "example.com");
    assert_eq!(detail.website.url, "https://example.com/login");
    assert_eq!(detail.accounts.len(), 1);
    let account = &detail.accounts[0];
    assert_eq!(
        account.authentication_type,
        AuthenticationType::CredentialManager
    );
    assert!(account.credential_stored);
    assert!(!account.has_saved_profile);
    assert!(account.profile_id.is_none());
    assert_eq!(
        detail.settings.domain_allowlist,
        vec!["accounts.google.com", "*.okta.com"]
    );
    assert_eq!(detail.website.category, WebsiteCategory::Productivity);

    // Returned metadata never contains the secret.
    let json = serde_json::to_string(&detail).unwrap();
    assert!(!json.contains("S3cret!Passw0rd"));

    // Session metadata is honest: unknown local + provider validity.
    let session = &detail.sessions[0];
    assert_eq!(session.availability, SessionAvailability::Unknown);
    assert!(session.last_authenticated_at.is_none());
    assert!(session.last_checked_at.is_none());
    assert!(!session.has_saved_profile);
    assert_eq!(session.provider_session_validity, "unknown");

    // Stored row is ciphertext only, decryptable only with the bound AAD.
    let row = sqlx::query("SELECT nonce, ciphertext FROM vault_secrets WHERE account_id = ?")
        .bind(&account.id)
        .fetch_one(&h.state.pool)
        .await
        .unwrap();
    let nonce: Vec<u8> = row.try_get("nonce").unwrap();
    let ciphertext: Vec<u8> = row.try_get("ciphertext").unwrap();
    assert_eq!(nonce.len(), 12);
    assert!(!contains(&ciphertext, b"S3cret!Passw0rd"));
    let opened = h
        .state
        .vault
        .open(
            &nonce,
            &ciphertext,
            &credential_aad(&detail.website.id, &account.id, "example.com"),
        )
        .unwrap();
    assert_eq!(opened, b"S3cret!Passw0rd");
    let wrong_aad = h.state.vault.open(
        &nonce,
        &ciphertext,
        &credential_aad(&detail.website.id, &account.id, "other.example"),
    );
    assert_eq!(wrong_aad.unwrap_err().code, "recovery_required");

    // Raw database files never contain the plaintext password.
    for suffix in ["vault.db", "vault.db-wal"] {
        let path = h.state.data_dir.join(suffix);
        if let Ok(bytes) = std::fs::read(&path) {
            assert!(
                !contains(&bytes, b"S3cret!Passw0rd"),
                "plaintext secret found in {suffix}"
            );
        }
    }
}

#[tokio::test]
async fn registration_enforces_https_and_blocks_unsafe_schemes() {
    let h = harness().await;
    init_unlocked(&h).await;

    let mut http_input = create_input(
        "Legacy",
        "http://legacy.example.com/app",
        AuthenticationType::Manual,
        None,
    );
    let err = create_website(&h.state, http_input.clone())
        .await
        .unwrap_err();
    assert_eq!(err.code, "validation_failed");
    let issues = err.details.unwrap()["issues"].as_array().unwrap().clone();
    assert!(issues
        .iter()
        .any(|i| i["field"] == "url" && i["code"] == "https_required"));

    let js = create_input(
        "Bad",
        "javascript:alert(1)",
        AuthenticationType::Manual,
        None,
    );
    let err = create_website(&h.state, js).await.unwrap_err();
    let issues = err.details.unwrap()["issues"].as_array().unwrap().clone();
    assert!(issues
        .iter()
        .any(|i| i["field"] == "url" && i["code"] == "unsupported_scheme"));

    let data = create_input(
        "Bad",
        "data:text/html,<script>alert(1)</script>",
        AuthenticationType::Manual,
        None,
    );
    assert_eq!(
        create_website(&h.state, data).await.unwrap_err().code,
        "validation_failed"
    );

    assert_eq!(count(&h.state.pool, "websites").await, 0);

    // Explicit opt-out allows HTTP and records it honestly.
    http_input.settings.enforce_https = false;
    let detail = create_website(&h.state, http_input).await.unwrap();
    assert_eq!(
        detail.website.normalized_origin,
        "http://legacy.example.com"
    );
    assert_eq!(detail.website.url, "http://legacy.example.com/app");
    assert!(!detail.website.enforce_https);
}

#[tokio::test]
async fn duplicate_websites_are_rejected_but_lookalike_domains_are_distinct() {
    let h = harness().await;
    init_unlocked(&h).await;
    let first = create_website(
        &h.state,
        create_input(
            "GitHub",
            "https://github.com/login",
            AuthenticationType::Manual,
            None,
        ),
    )
    .await
    .unwrap();

    let err = create_website(
        &h.state,
        create_input(
            "GitHub again",
            "https://GitHub.com:443/other",
            AuthenticationType::Manual,
            None,
        ),
    )
    .await
    .unwrap_err();
    assert_eq!(err.code, "duplicate_website");
    assert_eq!(err.field.as_deref(), Some("url"));
    assert_eq!(err.details.unwrap()["websiteId"], first.website.id);

    // Same for IDN normalized to the same punycode.
    create_website(
        &h.state,
        create_input(
            "Münich",
            "https://münich.de",
            AuthenticationType::Manual,
            None,
        ),
    )
    .await
    .unwrap();
    let err = create_website(
        &h.state,
        create_input(
            "Munich puny",
            "https://xn--mnich-kva.de/other",
            AuthenticationType::Manual,
            None,
        ),
    )
    .await
    .unwrap_err();
    assert_eq!(err.code, "duplicate_website");

    // Lookalike domain is a different registered domain, never treated as github.com.
    let lookalike = create_website(
        &h.state,
        create_input(
            "Evil lookalike",
            "https://github.com.evil.test/login",
            AuthenticationType::Manual,
            None,
        ),
    )
    .await
    .unwrap();
    assert_eq!(lookalike.website.domain, "github.com.evil.test");
    assert_ne!(
        lookalike.website.normalized_origin,
        first.website.normalized_origin
    );
    assert_eq!(count(&h.state.pool, "websites").await, 3);
}

#[tokio::test]
async fn create_with_credential_while_locked_rolls_back_every_table() {
    let h = harness().await;
    let input = create_input(
        "Example Site",
        "https://example.com",
        AuthenticationType::CredentialManager,
        Some("secret-password"),
    );

    // Vault not initialized yet.
    assert_eq!(
        create_website(&h.state, input.clone())
            .await
            .unwrap_err()
            .code,
        "vault_locked"
    );
    for table in [
        "websites",
        "website_settings",
        "accounts",
        "session_metadata",
        "vault_secrets",
        "vault_blobs",
    ] {
        assert_eq!(
            count(&h.state.pool, table).await,
            0,
            "{table} should be empty"
        );
    }

    // Vault initialized then locked.
    init_unlocked(&h).await;
    h.state.vault.lock();
    assert_eq!(
        create_website(&h.state, input).await.unwrap_err().code,
        "vault_locked"
    );
    for table in [
        "websites",
        "website_settings",
        "accounts",
        "session_metadata",
        "vault_secrets",
    ] {
        assert_eq!(
            count(&h.state.pool, table).await,
            0,
            "{table} should be empty after rollback"
        );
    }
}

#[tokio::test]
async fn registration_reports_account_and_credential_validation_issues() {
    let h = harness().await;
    init_unlocked(&h).await;

    let mut input = create_input(
        "Example",
        "https://example.com",
        AuthenticationType::CredentialManager,
        None,
    );
    let err = create_website(&h.state, input.clone()).await.unwrap_err();
    let issues = err.details.unwrap()["issues"].as_array().unwrap().clone();
    assert!(issues
        .iter()
        .any(|i| i["field"] == "credential.password" && i["code"] == "credential_required"));

    input.credential = Some(CredentialInput {
        password: "pw".into(),
    });
    input.account.authentication_type = AuthenticationType::BrowserSession;
    let err = create_website(&h.state, input.clone()).await.unwrap_err();
    let issues = err.details.unwrap()["issues"].as_array().unwrap().clone();
    assert!(issues
        .iter()
        .any(|i| i["field"] == "credential.password" && i["code"] == "credential_unexpected"));

    // Account + website field validation across sections.
    input.credential = None;
    input.website.name = " ".into();
    input.website.url = "https://example.com".to_string();
    input.account.fields.display_name = "X".into();
    input.account.fields.username_label.clear();
    input.account.fields.color = "neon".into();
    input.account.fields.icon = "dragon".into();
    let err = create_website(&h.state, input).await.unwrap_err();
    let issues = err.details.unwrap()["issues"].as_array().unwrap().clone();
    for (field, code) in [
        ("name", "name_required"),
        ("account.displayName", "account_name_length"),
        ("account.usernameLabel", "username_required"),
        ("account.color", "invalid_account_color"),
        ("account.icon", "invalid_account_icon"),
    ] {
        assert!(
            issues
                .iter()
                .any(|i| i["field"] == field && i["code"] == code),
            "missing issue {field}/{code}: {issues:?}"
        );
    }
    assert_eq!(count(&h.state.pool, "websites").await, 0);
}

#[tokio::test]
async fn validate_website_reports_normalized_data_and_duplicates() {
    let h = harness().await;
    init_unlocked(&h).await;
    let detail = create_website(
        &h.state,
        create_input(
            "GitHub",
            "https://github.com/login",
            AuthenticationType::Manual,
            None,
        ),
    )
    .await
    .unwrap();

    let duplicate = validate_website(
        &h.state,
        WebsiteDraftInput {
            name: "GitHub copy".into(),
            url: "https://github.com/other".into(),
            category: WebsiteCategory::Developer,
            description: None,
            icon_url: None,
            enforce_https: true,
            domain_allowlist: vec![],
        },
    )
    .await
    .unwrap();
    assert!(!duplicate.valid);
    assert_eq!(
        duplicate.duplicate_of.as_deref(),
        Some(detail.website.id.as_str())
    );
    assert!(duplicate
        .issues
        .iter()
        .any(|i| i.code == "duplicate_website" && i.field == "url"));

    let fresh = validate_website(
        &h.state,
        WebsiteDraftInput {
            name: "  Fresh   Site ".into(),
            url: "Fresh.Example.org/login".into(),
            category: WebsiteCategory::Finance,
            description: Some("  Note ".into()),
            icon_url: None,
            enforce_https: true,
            domain_allowlist: vec!["accounts.google.com".into()],
        },
    )
    .await
    .unwrap();
    assert!(fresh.valid, "{:?}", fresh.issues);
    let normalized = fresh.normalized.unwrap();
    assert_eq!(normalized.name, "Fresh Site");
    assert_eq!(normalized.url, "https://fresh.example.org/login");
    assert_eq!(normalized.origin, "https://fresh.example.org");
    assert_eq!(normalized.domain, "fresh.example.org");
    assert_eq!(normalized.description.as_deref(), Some("Note"));
    assert_eq!(normalized.domain_allowlist, vec!["accounts.google.com"]);
    let _ = list_websites(&h.state).await.unwrap();
}

// ---------------------------------------------------------------------------
// Update / delete behaviour
// ---------------------------------------------------------------------------

#[tokio::test]
async fn website_updates_respect_domain_lock_once_encrypted_material_exists() {
    let h = harness().await;
    init_unlocked(&h).await;
    let detail = create_website(
        &h.state,
        create_input(
            "App",
            "https://app.example.com/login",
            AuthenticationType::CredentialManager,
            Some("pw-123456"),
        ),
    )
    .await
    .unwrap();
    let website_id = detail.website.id.clone();

    // Same-origin updates are allowed even with encrypted data.
    let mut fields = fields_from_detail(&detail);
    fields.name = "App Renamed".into();
    fields.url = "https://app.example.com/settings".into();
    let mut settings = settings_from_detail(&detail);
    settings.auto_open = true;
    let updated = update_website(
        &h.state,
        UpdateWebsiteInput {
            website_id: website_id.clone(),
            website: fields.clone(),
            settings: settings.clone(),
            account: None,
        },
    )
    .await
    .unwrap();
    assert_eq!(updated.website.name, "App Renamed");
    assert_eq!(updated.website.url, "https://app.example.com/settings");
    assert!(updated.website.auto_open);

    // Changing the domain/origin is refused while secrets exist.
    let mut moved = fields.clone();
    moved.url = "https://moved.example.org/login".into();
    let err = update_website(
        &h.state,
        UpdateWebsiteInput {
            website_id: website_id.clone(),
            website: moved,
            settings: settings.clone(),
            account: None,
        },
    )
    .await
    .unwrap_err();
    assert_eq!(err.code, "domain_locked");
    let still = list_websites(&h.state).await.unwrap();
    assert_eq!(still[0].website.domain, "app.example.com");

    // A website without encrypted material can move.
    let manual = create_website(
        &h.state,
        create_input(
            "Legacy",
            "https://legacy.example.com",
            AuthenticationType::Manual,
            None,
        ),
    )
    .await
    .unwrap();
    let mut manual_fields = fields_from_detail(&manual);
    manual_fields.url = "https://moved.example.org/home".into();
    let moved = update_website(
        &h.state,
        UpdateWebsiteInput {
            website_id: manual.website.id.clone(),
            website: manual_fields.clone(),
            settings: settings_from_detail(&manual),
            account: None,
        },
    )
    .await
    .unwrap();
    assert_eq!(moved.website.normalized_origin, "https://moved.example.org");

    // Moving onto an existing domain is a duplicate, not an overwrite.
    manual_fields.url = "https://app.example.com/".into();
    let err = update_website(
        &h.state,
        UpdateWebsiteInput {
            website_id: manual.website.id.clone(),
            website: manual_fields,
            settings: settings_from_detail(&manual),
            account: None,
        },
    )
    .await
    .unwrap_err();
    assert_eq!(err.code, "duplicate_website");
}

#[tokio::test]
async fn delete_website_cascades_and_removes_workspace() {
    let h = harness().await;
    init_unlocked(&h).await;
    let detail = create_website(
        &h.state,
        create_input(
            "App",
            "https://app.example.com",
            AuthenticationType::CredentialManager,
            Some("pw-123456"),
        ),
    )
    .await
    .unwrap();
    let website_id = detail.website.id.clone();
    let account_id = detail.accounts[0].id.clone();
    let workspace = h.state.workspace_path(&account_id).unwrap();
    write_file(&workspace.join("Default/Cookies"), b"cookie");
    h.state.register_pending_auth(&account_id);

    let result = delete_website(&h.state, &website_id).await.unwrap();
    assert!(result.deleted);
    for table in [
        "websites",
        "website_settings",
        "accounts",
        "session_metadata",
        "vault_secrets",
    ] {
        assert_eq!(
            count(&h.state.pool, table).await,
            0,
            "{table} should cascade"
        );
    }
    assert!(!workspace.exists());
    assert!(!h.state.has_pending_auth(&account_id));
    let missing = delete_website(&h.state, &website_id).await.unwrap_err();
    assert_eq!(missing.code, "website_not_found");
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

#[tokio::test]
async fn account_lifecycle_validation_and_credential_updates() {
    let h = harness().await;
    init_unlocked(&h).await;
    let detail = create_website(
        &h.state,
        create_input(
            "App",
            "https://app.example.com",
            AuthenticationType::Manual,
            None,
        ),
    )
    .await
    .unwrap();
    let website_id = detail.website.id.clone();
    let first_account_id = detail.accounts[0].id.clone();

    // Duplicate identity (case-insensitive) for the same auth method is rejected.
    let dup = create_account(
        &h.state,
        CreateAccountInput {
            website_id: website_id.clone(),
            account: account_create("Second", "USER@example.com", AuthenticationType::Manual),
            credential: None,
        },
    )
    .await
    .unwrap_err();
    assert_eq!(dup.code, "duplicate_account");

    // Same identity under a different auth method is allowed.
    let second = create_account(
        &h.state,
        CreateAccountInput {
            website_id: website_id.clone(),
            account: account_create(
                "Second",
                "user@example.com",
                AuthenticationType::BrowserSession,
            ),
            credential: None,
        },
    )
    .await
    .unwrap();

    // Credential Manager account requires a password and an unlocked Vault.
    let missing = create_account(
        &h.state,
        CreateAccountInput {
            website_id: website_id.clone(),
            account: account_create(
                "Third",
                "third@example.com",
                AuthenticationType::CredentialManager,
            ),
            credential: None,
        },
    )
    .await
    .unwrap_err();
    assert_eq!(missing.code, "validation_failed");

    let third = create_account(
        &h.state,
        CreateAccountInput {
            website_id: website_id.clone(),
            account: account_create(
                "Third",
                "third@example.com",
                AuthenticationType::CredentialManager,
            ),
            credential: Some(CredentialInput {
                password: "first-pw".into(),
            }),
        },
    )
    .await
    .unwrap();
    assert!(third.credential_stored);

    // Updating account fields only.
    let updated = update_account(
        &h.state,
        UpdateAccountInput {
            account_id: second.id.clone(),
            account: AccountFieldsInput {
                display_name: "Second Renamed".into(),
                username_label: "second@example.com".into(),
                description: Some("Note".into()),
                color: "emerald".into(),
                icon: "key".into(),
            },
            credential: None,
        },
    )
    .await
    .unwrap();
    assert_eq!(updated.display_name, "Second Renamed");
    assert_eq!(updated.color, "emerald");

    // Credential supplied for a non-credential account is rejected.
    let bad = update_account(
        &h.state,
        UpdateAccountInput {
            account_id: second.id.clone(),
            account: account_fields("Second Renamed", "second@example.com"),
            credential: Some(CredentialInput {
                password: "nope".into(),
            }),
        },
    )
    .await
    .unwrap_err();
    assert_eq!(bad.code, "validation_failed");

    // Locked Vault: field + credential update rolls back completely.
    h.state.vault.lock();
    let locked = update_account(
        &h.state,
        UpdateAccountInput {
            account_id: third.id.clone(),
            account: {
                let mut f = account_fields("Third Changed", "third@example.com");
                f.color = "rose".into();
                f
            },
            credential: Some(CredentialInput {
                password: "second-pw".into(),
            }),
        },
    )
    .await
    .unwrap_err();
    assert_eq!(locked.code, "vault_locked");
    let unchanged = sqlx::query("SELECT display_name FROM accounts WHERE id = ?")
        .bind(&third.id)
        .fetch_one(&h.state.pool)
        .await
        .unwrap();
    let name: String = unchanged.try_get("display_name").unwrap();
    assert_eq!(name, "Third");

    // Unlocked: metadata-only update keeps the stored credential.
    h.state.vault.unlock(&h.state.pool, MASTER).await.unwrap();
    let renamed = update_account(
        &h.state,
        UpdateAccountInput {
            account_id: third.id.clone(),
            account: account_fields("Third Renamed", "third@example.com"),
            credential: None,
        },
    )
    .await
    .unwrap();
    assert!(renamed.credential_stored);
    let copied = copy_credential_to_clipboard(
        &h.state,
        CopyCredentialInput {
            account_id: third.id.clone(),
            target_origin: "https://app.example.com".into(),
            master_password: Some(MASTER.into()),
        },
    )
    .await
    .unwrap();
    assert!(copied.copied);
    assert_eq!(h.clipboard.content().as_deref(), Some("first-pw"));

    // Replacing the credential re-encrypts with a fresh nonce and new value.
    let replaced = update_account(
        &h.state,
        UpdateAccountInput {
            account_id: third.id.clone(),
            account: account_fields("Third Renamed", "third@example.com"),
            credential: Some(CredentialInput {
                password: "second-pw".into(),
            }),
        },
    )
    .await
    .unwrap();
    assert!(replaced.credential_stored);
    copy_credential_to_clipboard(
        &h.state,
        CopyCredentialInput {
            account_id: third.id.clone(),
            target_origin: "https://app.example.com".into(),
            master_password: Some(MASTER.into()),
        },
    )
    .await
    .unwrap();
    assert_eq!(h.clipboard.content().as_deref(), Some("second-pw"));

    // Removing accounts; the last account is protected.
    let removed_second = remove_account(&h.state, &second.id).await.unwrap();
    assert!(removed_second.deleted);
    let removed_third = remove_account(&h.state, &third.id).await.unwrap();
    assert!(removed_third.deleted);
    let last = remove_account(&h.state, &first_account_id)
        .await
        .unwrap_err();
    assert_eq!(last.code, "last_account");
    assert_eq!(count(&h.state.pool, "accounts").await, 1);
    assert_eq!(
        remove_account(&h.state, "missing").await.unwrap_err().code,
        "account_not_found"
    );
}

// ---------------------------------------------------------------------------
// Credentials: isolation, exact origin, re-auth, clipboard hand-off
// ---------------------------------------------------------------------------

#[tokio::test]
async fn credential_ciphertext_is_bound_to_account_and_domain() {
    let h = harness().await;
    init_unlocked(&h).await;
    let a = create_website(
        &h.state,
        create_input(
            "Mail",
            "https://mail.example.com",
            AuthenticationType::CredentialManager,
            Some("SAME-SECRET"),
        ),
    )
    .await
    .unwrap();
    let b = create_website(
        &h.state,
        create_input(
            "Bank",
            "https://bank.example.org",
            AuthenticationType::CredentialManager,
            Some("SAME-SECRET"),
        ),
    )
    .await
    .unwrap();
    let a_id = a.accounts[0].id.clone();
    let b_id = b.accounts[0].id.clone();

    let fetch = |account_id: String| {
        let pool = h.state.pool.clone();
        async move {
            let row =
                sqlx::query("SELECT nonce, ciphertext FROM vault_secrets WHERE account_id = ?")
                    .bind(account_id)
                    .fetch_one(&pool)
                    .await
                    .unwrap();
            (
                row.try_get::<Vec<u8>, _>("nonce").unwrap(),
                row.try_get::<Vec<u8>, _>("ciphertext").unwrap(),
            )
        }
    };
    let (a_nonce, a_ct) = fetch(a_id.clone()).await;
    let (b_nonce, b_ct) = fetch(b_id.clone()).await;
    // Identical plaintext still produces independent nonce + ciphertext.
    assert_ne!(a_nonce, b_nonce);
    assert_ne!(a_ct, b_ct);

    // Copy A's ciphertext into B's row: AAD binding must make decryption fail.
    sqlx::query("UPDATE vault_secrets SET nonce = ?, ciphertext = ? WHERE account_id = ?")
        .bind(&a_nonce)
        .bind(&a_ct)
        .bind(&b_id)
        .execute(&h.state.pool)
        .await
        .unwrap();
    let moved = copy_credential_to_clipboard(
        &h.state,
        CopyCredentialInput {
            account_id: b_id.clone(),
            target_origin: "https://bank.example.org".into(),
            master_password: Some(MASTER.into()),
        },
    )
    .await
    .unwrap_err();
    assert_eq!(moved.code, "recovery_required");
    assert!(h.clipboard.content().is_none());

    // Original account still works.
    let ok = copy_credential_to_clipboard(
        &h.state,
        CopyCredentialInput {
            account_id: a_id.clone(),
            target_origin: "https://mail.example.com".into(),
            master_password: Some(MASTER.into()),
        },
    )
    .await
    .unwrap();
    assert!(ok.copied);
    assert_eq!(ok.clear_after_seconds, 0);
    assert_eq!(h.clipboard.content().as_deref(), Some("SAME-SECRET"));
    let serialized = serde_json::to_string(&ok).unwrap();
    assert!(!serialized.contains("SAME-SECRET"));
}

#[tokio::test]
async fn credential_handoff_requires_exact_origin_reauth_and_unlocked_vault() {
    let h = harness().await;
    init_unlocked(&h).await;
    let detail = create_website(
        &h.state,
        create_input(
            "Mail",
            "https://mail.example.com/login",
            AuthenticationType::CredentialManager,
            Some("handoff-secret"),
        ),
    )
    .await
    .unwrap();
    let account_id = detail.accounts[0].id.clone();
    let website_id = detail.website.id.clone();

    let attempt = |origin: &str, master: Option<&str>| {
        let state = &h.state;
        let account_id = account_id.clone();
        let origin = origin.to_string();
        let master = master.map(str::to_string);
        async move {
            copy_credential_to_clipboard(
                state,
                CopyCredentialInput {
                    account_id,
                    target_origin: origin,
                    master_password: master,
                },
            )
            .await
        }
    };

    // Wrong / lookalike / subdomain / scheme targets are all refused.
    for target in [
        "https://mail.example.com.evil.test",
        "https://sub.mail.example.com",
        "http://mail.example.com",
        "https://evil.test/?next=https://mail.example.com",
        "https://mail.example.com:8443",
    ] {
        let err = attempt(target, Some(MASTER)).await.unwrap_err();
        assert!(
            matches!(
                err.code.as_str(),
                "origin_mismatch" | "credentials_in_url" | "invalid_url"
            ),
            "unexpected code {} for {target}",
            err.code
        );
        assert!(
            h.clipboard.content().is_none(),
            "clipboard written for {target}"
        );
    }

    // Re-authentication required by default.
    assert_eq!(
        attempt("https://mail.example.com", None)
            .await
            .unwrap_err()
            .code,
        "reauth_required"
    );
    assert_eq!(
        attempt("https://mail.example.com", Some("wrong master password"))
            .await
            .unwrap_err()
            .code,
        "invalid_master_password"
    );
    assert!(h.clipboard.content().is_none());
    assert!(
        attempt("https://mail.example.com", Some(MASTER))
            .await
            .unwrap()
            .copied
    );
    assert_eq!(h.clipboard.content().as_deref(), Some("handoff-secret"));

    // Clearing only when the clipboard still holds the secret.
    h.clipboard.clear_if_matches("something else").unwrap();
    assert_eq!(h.clipboard.content().as_deref(), Some("handoff-secret"));
    h.clipboard.clear_if_matches("handoff-secret").unwrap();
    assert!(h.clipboard.content().is_none());

    // disable_autofill blocks even with correct master password.
    let mut settings = settings_from_detail(&detail);
    settings.disable_autofill = true;
    update_website(
        &h.state,
        UpdateWebsiteInput {
            website_id: website_id.clone(),
            website: fields_from_detail(&detail),
            settings: settings.clone(),
            account: None,
        },
    )
    .await
    .unwrap();
    assert_eq!(
        attempt("https://mail.example.com", Some(MASTER))
            .await
            .unwrap_err()
            .code,
        "autofill_disabled"
    );
    assert!(h.clipboard.content().is_none());

    // Without the re-auth requirement, an unlocked Vault may hand off with no re-prompt.
    settings.disable_autofill = false;
    settings.require_auth_before_autofill = false;
    update_website(
        &h.state,
        UpdateWebsiteInput {
            website_id: website_id.clone(),
            website: fields_from_detail(&detail),
            settings,
            account: None,
        },
    )
    .await
    .unwrap();
    assert!(
        attempt("https://mail.example.com", None)
            .await
            .unwrap()
            .copied
    );
    assert_eq!(h.clipboard.content().as_deref(), Some("handoff-secret"));

    // Locked Vault always refuses before decrypting.
    h.clipboard.write_text("old").unwrap();
    h.state.vault.lock();
    assert_eq!(
        attempt("https://mail.example.com", Some(MASTER))
            .await
            .unwrap_err()
            .code,
        "vault_locked"
    );
    assert_eq!(h.clipboard.content().as_deref(), Some("old"));
}

// ---------------------------------------------------------------------------
// Session metadata + browser profile lifecycle
// ---------------------------------------------------------------------------

#[tokio::test]
async fn session_status_is_honest_and_supports_marking_unavailable() {
    let h = harness().await;
    init_unlocked(&h).await;
    let detail = create_website(
        &h.state,
        create_input(
            "GitHub",
            "https://github.com/login",
            AuthenticationType::BrowserSession,
            None,
        ),
    )
    .await
    .unwrap();
    let account_id = detail.accounts[0].id.clone();

    let status = get_session_status(&h.state.pool, &account_id)
        .await
        .unwrap();
    assert_eq!(status.availability, SessionAvailability::Unknown);
    assert_eq!(status.provider_session_validity, "unknown");
    assert!(!status.has_saved_profile);
    assert!(status.last_authenticated_at.is_none());

    let marked = mark_session_unavailable(&h.state, &account_id)
        .await
        .unwrap();
    assert_eq!(marked.availability, SessionAvailability::Unavailable);
    assert!(marked.last_checked_at.is_some());
    assert_eq!(marked.provider_session_validity, "unknown");
    assert_eq!(
        get_session_status(&h.state.pool, "missing")
            .await
            .unwrap_err()
            .code,
        "account_not_found"
    );
}

#[tokio::test]
async fn browser_profile_flow_saves_encrypted_archive_and_restores_without_caches() {
    let h = harness().await;
    init_unlocked(&h).await;
    let detail = create_website(
        &h.state,
        create_input(
            "GitHub",
            "https://github.com/login",
            AuthenticationType::BrowserSession,
            None,
        ),
    )
    .await
    .unwrap();
    let website_id = detail.website.id.clone();
    let account_id = detail.accounts[0].id.clone();
    let workspace = h.state.workspace_path(&account_id).unwrap();

    // Saving before any authentication attempt is refused.
    let early = save_authenticated_profile(
        &h.state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap_err();
    assert_eq!(early.code, "authentication_required");

    // Begin authentication launches the dedicated browser with the account workspace.
    let auth = begin_website_authentication(
        &h.state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap();
    assert_eq!(auth.status, "pending");
    assert_eq!(auth.account_id, account_id);
    let calls = h.browser.calls();
    assert_eq!(calls.len(), 1);
    assert_eq!(calls[0].0, "https://github.com/login");
    assert_eq!(calls[0].1, workspace);
    let pending = get_session_status(&h.state.pool, &account_id)
        .await
        .unwrap();
    assert_eq!(pending.availability, SessionAvailability::Pending);

    // Empty workspace cannot be sealed.
    let empty = save_authenticated_profile(
        &h.state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap_err();
    assert_eq!(empty.code, "profile_empty");

    // Simulate a signed-in browser profile plus cache/lock files.
    write_file(
        &workspace.join("Default/Cookies"),
        b"sessionid=SUPERSECRETCOOKIE",
    );
    write_file(&workspace.join("Default/Preferences"), b"{\"profile\":1}");
    write_file(&workspace.join("Local State"), b"{\"os_crypt\":{}}");
    write_file(&workspace.join("Cache/Cache_Data/big"), b"cache-bytes");
    write_file(&workspace.join("Default/Code Cache/js/a"), b"code-cache");
    write_file(&workspace.join("GPUCache/data"), b"gpu");
    write_file(&workspace.join("Default/SingletonLock"), b"lock");

    // A root lock marker means the browser is still open: saving must fail explicitly instead
    // of snapshotting a half-flushed profile.
    write_file(&workspace.join("lockfile"), b"in-use");
    let in_use = save_authenticated_profile(
        &h.state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap_err();
    assert_eq!(in_use.code, "profile_in_use");
    assert_eq!(count(&h.state.pool, "vault_blobs").await, 0);
    let still_pending = get_session_status(&h.state.pool, &account_id)
        .await
        .unwrap();
    assert_eq!(still_pending.availability, SessionAvailability::Pending);
    std::fs::remove_file(workspace.join("lockfile")).unwrap();

    let saved = save_authenticated_profile(
        &h.state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap();
    assert_eq!(saved.availability, SessionAvailability::Available);
    assert!(saved.has_saved_profile);
    assert!(saved.last_authenticated_at.is_some());
    assert!(saved.last_checked_at.is_some());
    let profile_id = saved.profile_id.clone().expect("profile id assigned");
    assert!(!h.state.has_pending_auth(&account_id));

    // Database stores ciphertext only; archive contents are inspectable only after decryption.
    let blob =
        sqlx::query("SELECT nonce, ciphertext, size_bytes FROM vault_blobs WHERE account_id = ?")
            .bind(&account_id)
            .fetch_one(&h.state.pool)
            .await
            .unwrap();
    let nonce: Vec<u8> = blob.try_get("nonce").unwrap();
    let ciphertext: Vec<u8> = blob.try_get("ciphertext").unwrap();
    let size: i64 = blob.try_get("size_bytes").unwrap();
    assert!(size > 0);
    assert!(!contains(&ciphertext, b"SUPERSECRETCOOKIE"));
    assert!(!contains(&ciphertext, PROFILE_ARCHIVE_MAGIC));
    let plain = h
        .state
        .vault
        .open(
            &nonce,
            &ciphertext,
            &profile_aad(&website_id, &account_id, "github.com"),
        )
        .unwrap();
    let entries = decode_archive(&plain).unwrap();
    let names: Vec<&str> = entries.iter().map(|(p, _)| p.as_str()).collect();
    assert_eq!(
        names,
        vec!["Default/Cookies", "Default/Preferences", "Local State"],
        "cache and lock files must be excluded"
    );
    for forbidden in [b"cache-bytes".as_slice(), b"code-cache", b"gpu"] {
        for suffix in ["vault.db", "vault.db-wal"] {
            if let Ok(bytes) = std::fs::read(h.state.data_dir.join(suffix)) {
                assert!(
                    !contains(&bytes, forbidden),
                    "cache data persisted in {suffix}"
                );
            }
        }
    }
    for suffix in ["vault.db", "vault.db-wal"] {
        if let Ok(bytes) = std::fs::read(h.state.data_dir.join(suffix)) {
            assert!(
                !contains(&bytes, b"SUPERSECRETCOOKIE"),
                "cookie plaintext persisted in {suffix}"
            );
        }
    }

    // Saving twice without a new authentication attempt is refused.
    let again = save_authenticated_profile(
        &h.state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap_err();
    assert_eq!(again.code, "authentication_required");

    // Launch restores the saved profile from the Vault into a clean workspace.
    std::fs::remove_dir_all(&workspace).unwrap();
    let launched = launch_website(
        &h.state,
        LaunchWebsiteInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap();
    assert!(launched.launched);
    assert_eq!(launched.mode, "savedProfile");
    assert_eq!(launched.browser_name.as_deref(), Some("Fake Edge"));
    assert_eq!(
        std::fs::read(workspace.join("Default/Cookies")).unwrap(),
        b"sessionid=SUPERSECRETCOOKIE"
    );
    assert_eq!(
        std::fs::read(workspace.join("Local State")).unwrap(),
        b"{\"os_crypt\":{}}"
    );
    assert!(!workspace.join("Cache/Cache_Data/big").exists());
    assert!(!workspace.join("Default/Code Cache/js/a").exists());
    let calls = h.browser.calls();
    assert_eq!(calls.len(), 2);
    assert_eq!(calls[1].1, workspace);
    let after_launch = get_session_status(&h.state.pool, &account_id)
        .await
        .unwrap();
    // Launching a saved profile opens a new authentication session for possible re-save; the
    // encrypted profile itself is still associated locally.
    assert_eq!(after_launch.availability, SessionAvailability::Pending);
    assert!(after_launch.has_saved_profile);
    assert_eq!(
        after_launch.profile_id.as_deref(),
        Some(profile_id.as_str())
    );
    // A browser launch registers a pending auth session so the user can save an updated profile.
    assert!(h.state.has_pending_auth(&account_id));
    assert!(
        h.browser.terminated().is_empty(),
        "browser is still open after launch"
    );

    // Locked Vault must not expose or restore a saved profile.
    h.state.vault.lock();
    let locked = launch_website(
        &h.state,
        LaunchWebsiteInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap_err();
    assert_eq!(locked.code, "vault_locked");
    h.state.vault.unlock(&h.state.pool, MASTER).await.unwrap();

    // Tampered profile fails closed.
    let mut tampered = ciphertext.clone();
    let last = tampered.len() - 1;
    tampered[last] ^= 0xFF;
    sqlx::query("UPDATE vault_blobs SET ciphertext = ? WHERE account_id = ?")
        .bind(&tampered)
        .bind(&account_id)
        .execute(&h.state.pool)
        .await
        .unwrap();
    std::fs::remove_dir_all(&workspace).unwrap();
    let corrupted = launch_website(
        &h.state,
        LaunchWebsiteInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap_err();
    assert_eq!(corrupted.code, "recovery_required");
    assert!(
        !workspace.exists(),
        "failed restore must not leave a half-written workspace"
    );

    // Recovery: re-authenticating discards the unreadable profile and opens a fresh workspace.
    let recovered = begin_website_authentication(
        &h.state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap();
    assert_eq!(recovered.status, "pending");
    assert!(!workspace.join("Default/Cookies").exists());
    let recovering = get_session_status(&h.state.pool, &account_id)
        .await
        .unwrap();
    assert_eq!(recovering.availability, SessionAvailability::Pending);
    assert!(!recovering.has_saved_profile);
    assert!(recovering.profile_id.is_none());
    assert_eq!(count(&h.state.pool, "vault_blobs").await, 0);

    // Sign in again and save a fresh encrypted profile.
    write_file(&workspace.join("Default/Cookies"), b"sessionid=NEWCOOKIE");
    let resaved = save_authenticated_profile(
        &h.state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap();
    assert_eq!(resaved.availability, SessionAvailability::Available);
    assert!(resaved.has_saved_profile);
    assert!(resaved.profile_id.is_some());
    assert_eq!(count(&h.state.pool, "vault_blobs").await, 1);
}

#[tokio::test]
async fn firefox_profile_archive_roundtrips_and_skips_caches() {
    let (_dir, state, _clipboard) = harness_with_browser(FakeBrowserLauncher::firefox()).await;
    init_vault(&state, MASTER).await.unwrap();
    let detail = create_website(
        &state,
        create_input(
            "ChatGPT",
            "https://chatgpt.com/",
            AuthenticationType::BrowserSession,
            None,
        ),
    )
    .await
    .unwrap();
    let account_id = detail.accounts[0].id.clone();
    let workspace = state.workspace_path(&account_id).unwrap();
    begin_website_authentication(
        &state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap();

    write_file(
        &workspace.join("cookies.sqlite"),
        b"SQLite format 3\0session=SECRETCOOKIE",
    );
    write_file(&workspace.join("prefs.js"), b"// prefs");
    write_file(&workspace.join("sessionstore.jsonlz4"), b"session");
    write_file(&workspace.join("key4.db"), b"keys");
    for cache in [
        "cache2/entries/x",
        "startupCache/x",
        "crashes/x",
        "minidumps/x",
        "saved-telemetry-pings/x",
        "shader-cache/x",
        "thumbnails/x",
    ] {
        write_file(&workspace.join(cache), b"cache-only");
    }
    for marker in ["parent.lock", "lock", ".parentlock"] {
        write_file(&workspace.join(marker), b"in-use");
        let err = save_authenticated_profile(
            &state,
            AccountIdInput {
                account_id: account_id.clone(),
            },
        )
        .await
        .unwrap_err();
        assert_eq!(err.code, "profile_in_use");
        assert_eq!(count(&state.pool, "vault_blobs").await, 0);
        std::fs::remove_file(workspace.join(marker)).unwrap();
    }

    let saved = save_authenticated_profile(
        &state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap();
    assert_eq!(saved.availability, SessionAvailability::Available);

    let blob = sqlx::query("SELECT nonce, ciphertext FROM vault_blobs WHERE account_id = ?")
        .bind(&account_id)
        .fetch_one(&state.pool)
        .await
        .unwrap();
    let nonce: Vec<u8> = blob.try_get("nonce").unwrap();
    let ciphertext: Vec<u8> = blob.try_get("ciphertext").unwrap();
    let plain = state
        .vault
        .open(
            &nonce,
            &ciphertext,
            &profile_aad(&detail.website.id, &account_id, "chatgpt.com"),
        )
        .unwrap();
    let entries = decode_archive(&plain).unwrap();
    let mut names: Vec<&str> = entries.iter().map(|(p, _)| p.as_str()).collect();
    names.sort();
    assert_eq!(
        names,
        vec![
            "cookies.sqlite",
            "key4.db",
            "prefs.js",
            "sessionstore.jsonlz4"
        ]
    );

    std::fs::remove_dir_all(&workspace).unwrap();
    let launched = launch_website(
        &state,
        LaunchWebsiteInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap();
    assert_eq!(launched.mode, "savedProfile");
    assert_eq!(launched.browser_name.as_deref(), Some("Fake Firefox"));
    assert_eq!(
        std::fs::read(workspace.join("cookies.sqlite")).unwrap(),
        b"SQLite format 3\0session=SECRETCOOKIE"
    );
    assert!(!workspace.join("cache2").exists());
    assert!(state.has_pending_auth(&account_id));
}

#[tokio::test]
async fn chromium_profile_saved_under_firefox_requires_reauth_and_is_discarded() {
    let (_dir, state, _clipboard) = harness_with_browser(FakeBrowserLauncher::firefox()).await;
    init_vault(&state, MASTER).await.unwrap();
    let detail = create_website(
        &state,
        create_input(
            "Legacy",
            "https://legacy.example.com/",
            AuthenticationType::BrowserSession,
            None,
        ),
    )
    .await
    .unwrap();
    let account_id = detail.accounts[0].id.clone();
    let workspace = state.workspace_path(&account_id).unwrap();
    begin_website_authentication(
        &state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap();
    write_file(&workspace.join("Local State"), b"{}");
    write_file(&workspace.join("Default/Cookies"), b"legacy-cookie");
    save_authenticated_profile(
        &state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap();

    std::fs::remove_dir_all(&workspace).unwrap();
    let err = launch_website(
        &state,
        LaunchWebsiteInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap_err();
    assert_eq!(err.code, "recovery_required");
    assert!(
        !workspace.exists(),
        "mismatched restore must remove the workspace"
    );

    let recovered = begin_website_authentication(
        &state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap();
    assert_eq!(recovered.status, "pending");
    assert!(!workspace.join("Default/Cookies").exists());
    let status = get_session_status(&state.pool, &account_id).await.unwrap();
    assert!(!status.has_saved_profile);
    assert_eq!(count(&state.pool, "vault_blobs").await, 0);
}

#[tokio::test]
async fn firefox_profile_saved_under_chromium_fallback_requires_reauth() {
    let h = harness().await; // Fake Edge => Chromium
    init_unlocked(&h).await;
    let detail = create_website(
        &h.state,
        create_input(
            "Portable",
            "https://portable.example.com/",
            AuthenticationType::BrowserSession,
            None,
        ),
    )
    .await
    .unwrap();
    let account_id = detail.accounts[0].id.clone();
    let workspace = h.state.workspace_path(&account_id).unwrap();
    begin_website_authentication(
        &h.state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap();
    write_file(&workspace.join("cookies.sqlite"), b"firefox-cookie");
    write_file(&workspace.join("prefs.js"), b"// prefs");
    save_authenticated_profile(
        &h.state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap();
    std::fs::remove_dir_all(&workspace).unwrap();
    let err = launch_website(
        &h.state,
        LaunchWebsiteInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap_err();
    assert_eq!(err.code, "recovery_required");
    assert!(!workspace.exists());
    let recovered = begin_website_authentication(
        &h.state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap();
    assert_eq!(recovered.status, "pending");
    assert_eq!(count(&h.state.pool, "vault_blobs").await, 0);
}

#[tokio::test]
async fn session_persistence_disabled_blocks_profile_save_but_allows_fresh_launch() {
    let h = harness().await;
    init_unlocked(&h).await;
    let mut input = create_input(
        "No Persist",
        "https://nopersist.example.com",
        AuthenticationType::BrowserSession,
        None,
    );
    input.settings.session_persistence = false;
    let detail = create_website(&h.state, input).await.unwrap();
    let account_id = detail.accounts[0].id.clone();
    let workspace = h.state.workspace_path(&account_id).unwrap();

    begin_website_authentication(
        &h.state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap();
    write_file(&workspace.join("Default/Cookies"), b"sessionid=TEMP");
    let err = save_authenticated_profile(
        &h.state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap_err();
    assert_eq!(err.code, "session_persistence_disabled");
    assert_eq!(count(&h.state.pool, "vault_blobs").await, 0);

    let launched = launch_website(
        &h.state,
        LaunchWebsiteInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap();
    assert_eq!(launched.mode, "freshSession");
}

#[tokio::test]
async fn auth_for_non_browser_accounts_and_unavailable_browser_fail_explicitly() {
    let h = harness().await;
    init_unlocked(&h).await;
    let manual = create_website(
        &h.state,
        create_input(
            "Manual",
            "https://manual.example.com",
            AuthenticationType::Manual,
            None,
        ),
    )
    .await
    .unwrap();
    let manual_account = manual.accounts[0].id.clone();
    let err = begin_website_authentication(
        &h.state,
        AccountIdInput {
            account_id: manual_account.clone(),
        },
    )
    .await
    .unwrap_err();
    assert_eq!(err.code, "unsupported_auth_type");
    let err = save_authenticated_profile(
        &h.state,
        AccountIdInput {
            account_id: manual_account.clone(),
        },
    )
    .await
    .unwrap_err();
    assert_eq!(err.code, "unsupported_auth_type");
    // Manual accounts still launch in the dedicated browser.
    let launched = launch_website(
        &h.state,
        LaunchWebsiteInput {
            account_id: manual_account,
        },
    )
    .await
    .unwrap();
    assert_eq!(launched.mode, "freshSession");
    assert_eq!(h.browser.calls().len(), 1);

    // No browser installed: explicit error, no pending state, no fake success.
    let (_dir, state, _clipboard) = harness_with_browser(FakeBrowserLauncher::unavailable()).await;
    init_vault(&state, MASTER).await.unwrap();
    let detail = create_website(
        &state,
        create_input(
            "GitHub",
            "https://github.com/login",
            AuthenticationType::BrowserSession,
            None,
        ),
    )
    .await
    .unwrap();
    let account_id = detail.accounts[0].id.clone();
    let err = begin_website_authentication(
        &state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap_err();
    assert_eq!(err.code, "browser_unavailable");
    assert!(!state.has_pending_auth(&account_id));
    let status = get_session_status(&state.pool, &account_id).await.unwrap();
    assert_eq!(status.availability, SessionAvailability::Unknown);
    let err = launch_website(
        &state,
        LaunchWebsiteInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap_err();
    assert_eq!(err.code, "browser_unavailable");
}

#[tokio::test]
async fn browser_launch_failure_does_not_leave_pending_state() {
    let h = harness().await;
    init_unlocked(&h).await;
    let detail = create_website(
        &h.state,
        create_input(
            "GitHub",
            "https://github.com/login",
            AuthenticationType::BrowserSession,
            None,
        ),
    )
    .await
    .unwrap();
    let account_id = detail.accounts[0].id.clone();

    h.browser.fail_next();
    let err = begin_website_authentication(
        &h.state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap_err();
    assert_eq!(err.code, "launch_failed");
    assert!(!h.state.has_pending_auth(&account_id));
    assert_eq!(
        get_session_status(&h.state.pool, &account_id)
            .await
            .unwrap()
            .availability,
        SessionAvailability::Unknown
    );

    h.browser.fail_next();
    let err = launch_website(
        &h.state,
        LaunchWebsiteInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap_err();
    assert_eq!(err.code, "launch_failed");
    assert!(!h.state.has_pending_auth(&account_id));
    assert_eq!(
        get_session_status(&h.state.pool, &account_id)
            .await
            .unwrap()
            .availability,
        SessionAvailability::Unknown
    );
}

// ---------------------------------------------------------------------------
// Archive safety
// ---------------------------------------------------------------------------

fn craft_archive(path: &str, data: &[u8]) -> Vec<u8> {
    let mut out = Vec::new();
    out.extend_from_slice(PROFILE_ARCHIVE_MAGIC);
    out.extend_from_slice(&1u32.to_le_bytes());
    let pb = path.as_bytes();
    out.extend_from_slice(&(pb.len() as u16).to_le_bytes());
    out.extend_from_slice(pb);
    out.extend_from_slice(&(data.len() as u32).to_le_bytes());
    out.extend_from_slice(data);
    out
}

#[test]
fn archive_roundtrip_and_malformed_inputs_fail_closed() {
    let files = vec![
        ("Default/Cookies".to_string(), b"abc".to_vec()),
        ("Local State".to_string(), b"{}".to_vec()),
        ("Default/Preferences".to_string(), vec![0u8; 64]),
    ];
    let archive = encode_archive(&files).unwrap();
    assert_eq!(decode_archive(&archive).unwrap(), files);

    assert_eq!(
        decode_archive(b"not-an-archive").unwrap_err().code,
        "recovery_required"
    );
    assert_eq!(decode_archive(&[]).unwrap_err().code, "recovery_required");

    let mut truncated = archive.clone();
    truncated.truncate(archive.len() - 1);
    assert!(decode_archive(&truncated).is_err());

    let mut bad_magic = archive.clone();
    bad_magic[0] = b'X';
    assert!(decode_archive(&bad_magic).is_err());

    let mut trailing = archive.clone();
    trailing.push(0);
    assert!(decode_archive(&trailing).is_err());

    // Duplicate entries are rejected.
    let mut dup = Vec::new();
    dup.extend_from_slice(PROFILE_ARCHIVE_MAGIC);
    dup.extend_from_slice(&2u32.to_le_bytes());
    for _ in 0..2 {
        let pb = b"Default/Cookies";
        dup.extend_from_slice(&(pb.len() as u16).to_le_bytes());
        dup.extend_from_slice(pb);
        dup.extend_from_slice(&1u32.to_le_bytes());
        dup.push(b'x');
    }
    assert!(decode_archive(&dup).is_err());

    // Paths that differ only by case, or Windows-reserved device names, cannot be encoded.
    let mixed_case = vec![
        ("Default/Cookies".to_string(), b"a".to_vec()),
        ("default/cookies".to_string(), b"b".to_vec()),
    ];
    assert_eq!(
        encode_archive(&mixed_case).unwrap_err().code,
        "profile_encode_failed"
    );
    let reserved = vec![("CON".to_string(), b"x".to_vec())];
    assert_eq!(
        encode_archive(&reserved).unwrap_err().code,
        "profile_encode_failed"
    );
    let traversal = vec![("../escape.txt".to_string(), b"x".to_vec())];
    assert_eq!(
        encode_archive(&traversal).unwrap_err().code,
        "profile_encode_failed"
    );

    // Absurd entry count is rejected before allocation.
    let mut many = Vec::new();
    many.extend_from_slice(PROFILE_ARCHIVE_MAGIC);
    many.extend_from_slice(&u32::MAX.to_le_bytes());
    assert!(decode_archive(&many).is_err());
}

#[test]
fn archive_paths_block_traversal_and_windows_device_names() {
    let dir = tempfile::tempdir().unwrap();
    for bad in [
        "../escape.txt",
        "Default/../../escape.txt",
        "..\\escape.txt",
        "/etc/passwd",
        "C:\\Windows\\evil.txt",
        "Default//x",
        "Default/./x",
        "Default/",
        "",
        "CON",
        "a/CON.txt",
        "Default/NUL",
        "COM1",
        "Dev/LPT9.log",
        "bad\0name",
    ] {
        let archive = craft_archive(bad, b"payload");
        assert!(
            decode_archive(&archive).is_err(),
            "archive path accepted: {bad:?}"
        );
        let target = dir.path().join("ws-bad");
        let result = materialize_profile(&target, &archive);
        assert_eq!(
            result.unwrap_err().code,
            "recovery_required",
            "path {bad:?}"
        );
        assert!(!target.exists(), "nothing may be written for {bad:?}");
        assert!(!dir.path().join("escape.txt").exists());
        assert!(!dir.path().join("ws-bad").exists());
    }

    // A valid archive writes inside the workspace only.
    let good = encode_archive(&[
        ("Default/Cookies".to_string(), b"c".to_vec()),
        ("Local State".to_string(), b"s".to_vec()),
    ])
    .unwrap();
    let target = dir.path().join("ws-good");
    assert_eq!(materialize_profile(&target, &good).unwrap(), 2);
    assert_eq!(std::fs::read(target.join("Default/Cookies")).unwrap(), b"c");
    assert_eq!(std::fs::read(target.join("Local State")).unwrap(), b"s");
}

#[test]
fn profile_collection_skips_caches_and_transient_lock_files() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("ws");
    write_file(&root.join("Default/Cookies"), b"c");
    write_file(&root.join("Default/Preferences"), b"p");
    write_file(&root.join("Local State"), b"s");
    write_file(&root.join("Cache/Cache_Data/x"), b"cache");
    write_file(&root.join("Code Cache/js/x"), b"cache");
    write_file(&root.join("GPUCache/x"), b"cache");
    write_file(&root.join("DawnCache/x"), b"cache");
    write_file(&root.join("Crashpad/x"), b"cache");
    write_file(&root.join("Default/LOCK"), b"lock");
    write_file(&root.join("Default/lockfile"), b"lock");

    let files = collect_profile_files(&root).unwrap();
    let names: Vec<&str> = files.iter().map(|(p, _)| p.as_str()).collect();
    assert_eq!(
        names,
        vec!["Default/Cookies", "Default/Preferences", "Local State"]
    );

    // Root lock markers mean the browser is still using the profile: refuse to snapshot.
    write_file(&root.join("lockfile"), b"in-use");
    assert_eq!(
        collect_profile_files(&root).unwrap_err().code,
        "profile_in_use"
    );
    std::fs::remove_file(root.join("lockfile")).unwrap();
    write_file(&root.join("SingletonLock"), b"in-use");
    assert_eq!(
        collect_profile_files(&root).unwrap_err().code,
        "profile_in_use"
    );
    std::fs::remove_file(root.join("SingletonLock")).unwrap();

    // Collection on a missing workspace is empty, never an error or fake profile.
    assert!(collect_profile_files(&dir.path().join("missing"))
        .unwrap()
        .is_empty());
}

// ---------------------------------------------------------------------------
// USB removal, emergency lock, workspace lifecycle
// ---------------------------------------------------------------------------

#[tokio::test]
async fn usb_disconnect_and_emergency_lock_zeroize_and_clear_workspaces() {
    let h = harness().await;
    init_unlocked(&h).await;
    let browser_site = create_website(
        &h.state,
        create_input(
            "GitHub",
            "https://github.com/login",
            AuthenticationType::BrowserSession,
            None,
        ),
    )
    .await
    .unwrap();
    let browser_account = browser_site.accounts[0].id.clone();
    let cloud = create_website(
        &h.state,
        create_input(
            "Mail",
            "https://mail.example.com",
            AuthenticationType::CredentialManager,
            Some("mail-secret"),
        ),
    )
    .await
    .unwrap();
    let cloud_account = cloud.accounts[0].id.clone();
    let workspace = h.state.workspace_path(&browser_account).unwrap();

    // Start an authentication and write a decrypted workspace file.
    begin_website_authentication(
        &h.state,
        AccountIdInput {
            account_id: browser_account.clone(),
        },
    )
    .await
    .unwrap();
    write_file(&workspace.join("Default/Cookies"), b"sessionid=LIVE");
    assert_eq!(
        get_session_status(&h.state.pool, &browser_account)
            .await
            .unwrap()
            .availability,
        SessionAvailability::Pending
    );
    assert!(h.state.vault.is_unlocked());

    // USB removed: key zeroized, workspace wiped, pending auth dropped.
    h.state.set_usb_connected(false).await;
    assert!(!h.state.usb_connected());
    assert!(!h.state.vault.is_unlocked());
    assert!(!workspace.exists());
    assert!(!h.state.has_pending_auth(&browser_account));
    assert!(!h
        .state
        .emergency_locked
        .load(std::sync::atomic::Ordering::SeqCst));
    // The dedicated browser process was terminated so its profile locks were released.
    assert!(!h.browser.terminated().is_empty());

    // Pending session metadata is reset by the awaited disconnect handler.
    let reset = get_session_status(&h.state.pool, &browser_account)
        .await
        .unwrap();
    assert_eq!(reset.availability, SessionAvailability::Unknown);

    // Operations fail explicitly while disconnected.
    assert_eq!(
        launch_website(
            &h.state,
            LaunchWebsiteInput {
                account_id: browser_account.clone()
            }
        )
        .await
        .unwrap_err()
        .code,
        "usb_disconnected"
    );
    assert_eq!(
        copy_credential_to_clipboard(
            &h.state,
            CopyCredentialInput {
                account_id: cloud_account.clone(),
                target_origin: "https://mail.example.com".into(),
                master_password: Some(MASTER.into()),
            },
        )
        .await
        .unwrap_err()
        .code,
        "usb_disconnected"
    );
    assert_eq!(
        save_authenticated_profile(
            &h.state,
            AccountIdInput {
                account_id: browser_account.clone()
            }
        )
        .await
        .unwrap_err()
        .code,
        "usb_disconnected"
    );
    assert!(h.clipboard.content().is_none());

    // Reconnect: the Vault stays locked until the master password is entered again.
    h.state.set_usb_connected(true).await;
    assert!(h.state.usb_connected());
    assert!(!h.state.vault.is_unlocked());
    h.state.vault.unlock(&h.state.pool, MASTER).await.unwrap();

    // Emergency lock: immediate lock, emergency flag, workspace removed, pending cleared.
    begin_website_authentication(
        &h.state,
        AccountIdInput {
            account_id: browser_account.clone(),
        },
    )
    .await
    .unwrap();
    write_file(&workspace.join("Default/Cookies"), b"sessionid=SECOND");
    h.state.lock_vault(true);
    assert!(!h.state.vault.is_unlocked());
    assert!(h
        .state
        .emergency_locked
        .load(std::sync::atomic::Ordering::SeqCst));
    assert!(!workspace.exists());
    assert!(!h.state.has_pending_auth(&browser_account));
    let status = h.state.vault.status(&h.state.pool, true).await.unwrap();
    assert!(status.emergency_locked);
    assert!(!status.unlocked);
    assert!(status.initialized);

    // Normal lock also removes workspaces without setting the emergency flag.
    h.state
        .emergency_locked
        .store(false, std::sync::atomic::Ordering::SeqCst);
    h.state.vault.unlock(&h.state.pool, MASTER).await.unwrap();
    begin_website_authentication(
        &h.state,
        AccountIdInput {
            account_id: browser_account.clone(),
        },
    )
    .await
    .unwrap();
    write_file(&workspace.join("Default/Cookies"), b"sessionid=THIRD");
    h.state.lock_vault(false);
    assert!(!h.state.vault.is_unlocked());
    assert!(!h
        .state
        .emergency_locked
        .load(std::sync::atomic::Ordering::SeqCst));
    assert!(!workspace.exists());
}

#[tokio::test]
async fn clearing_workspaces_removes_files_resets_pending_and_exit_cleanup_applies() {
    let h = harness().await;
    init_unlocked(&h).await;
    let detail = create_website(
        &h.state,
        create_input(
            "GitHub",
            "https://github.com/login",
            AuthenticationType::BrowserSession,
            None,
        ),
    )
    .await
    .unwrap();
    let account_id = detail.accounts[0].id.clone();
    let workspace = h.state.workspace_path(&account_id).unwrap();

    begin_website_authentication(
        &h.state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap();
    write_file(&workspace.join("Default/Cookies"), b"sessionid=TEMP");
    assert!(workspace.exists());

    let cleared = clear_temporary_workspaces(&h.state).await.unwrap();
    assert_eq!(cleared.cleared, 1);
    assert!(!workspace.exists());
    assert!(!h.state.has_pending_auth(&account_id));
    let status = get_session_status(&h.state.pool, &account_id)
        .await
        .unwrap();
    assert_eq!(status.availability, SessionAvailability::Unknown);

    // Unlock/launch fresh again, then simulate exit cleanup.
    launch_website(
        &h.state,
        LaunchWebsiteInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap();
    write_file(&workspace.join("Default/Cookies"), b"sessionid=EXIT");
    cleanup_workspaces_on_exit(&h.state).await;
    assert!(!workspace.exists());
    assert!(
        h.state
            .vault
            .status(&h.state.pool, false)
            .await
            .unwrap()
            .unlocked
    );
}

#[tokio::test]
async fn exit_cleanup_terminates_tracked_browsers_before_clearing_workspaces() {
    let h = harness().await;
    init_unlocked(&h).await;
    let detail = create_website(
        &h.state,
        create_input(
            "Exit Kill",
            "https://exit-kill.example.com/",
            AuthenticationType::BrowserSession,
            None,
        ),
    )
    .await
    .unwrap();
    let account_id = detail.accounts[0].id.clone();
    let workspace = h.state.workspace_path(&account_id).unwrap();
    begin_website_authentication(
        &h.state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap();
    write_file(
        &workspace.join("cookies.sqlite"),
        b"SQLite format 3\0session=EXIT",
    );
    write_file(&workspace.join("prefs.js"), b"// prefs");

    // Mirror the RunEvent::Exit sequence: zeroize + clear runtime state, then terminate/cleanup.
    h.state.vault.lock();
    h.state.clear_pending_auth();
    crate::authentication_manager::cleanup_on_exit(&h.state).await;

    assert_eq!(
        h.browser.terminated(),
        vec![4243],
        "exit cleanup must terminate tracked dedicated browsers"
    );
    assert!(
        !workspace.exists(),
        "default clear_workspace_on_exit removes the workspace"
    );
    assert!(!h.state.has_pending_auth(&account_id));
}

// ---------------------------------------------------------------------------
// Misc invariants
// ---------------------------------------------------------------------------

#[tokio::test]
async fn account_workspace_ids_reject_path_traversal() {
    let dir = tempfile::tempdir().unwrap();
    let state = AppState::new_for_tests(
        dir.path().to_path_buf(),
        FakeBrowserLauncher::available(),
        FakeClipboard::new(),
    )
    .await
    .unwrap();
    for bad in ["../escape", "a/b", "a\\b", "", "acc id", "..", "a.b", "a:b"] {
        assert!(
            state.workspace_path(bad).is_err(),
            "accepted bad account id {bad:?}"
        );
    }
    let good = state.workspace_path("acc-1234").unwrap();
    assert!(good.starts_with(&state.workspaces_dir));
    assert_eq!(good.file_name().unwrap(), "acc-1234");
}

#[test]
fn write_only_secret_inputs_are_redacted_in_debug_output() {
    let credential = CredentialInput {
        password: "TOPSECRET-CREDENTIAL".into(),
    };
    let vault_input = VaultPasswordInput {
        password: "TOPSECRET-MASTER".into(),
    };
    let copy_input = CopyCredentialInput {
        account_id: "acc-1".into(),
        target_origin: "https://example.com".into(),
        master_password: Some("TOPSECRET-MASTER".into()),
    };
    assert!(!format!("{credential:?}").contains("TOPSECRET"));
    assert!(!format!("{vault_input:?}").contains("TOPSECRET"));
    assert!(!format!("{copy_input:?}").contains("TOPSECRET"));
    assert!(format!("{copy_input:?}").contains("acc-1"));
}

#[tokio::test]
async fn system_browser_launcher_detection_shape_is_safe() {
    // Only detection is asserted here; launching a real browser is never part of automated tests.
    let info = SystemBrowserLauncher.detect();
    if info.available {
        assert!(info.name.is_some());
        assert!(info.path.is_some());
    } else {
        assert!(info.name.is_none());
    }
    let _ = validate_hostname_dummy();
}

fn validate_hostname_dummy() -> bool {
    crate::domain_validator::normalize_domain("example.com").is_ok()
}

#[test]
fn app_error_serialization_shape_is_stable_and_secret_free() {
    let err = AppError::new("vault_locked", "The Vault is locked.")
        .with_field("credential.password")
        .with_details(
            serde_json::json!({ "issues": [{ "field": "x", "code": "y", "message": "z" }] }),
        );
    let value = serde_json::to_value(&err).unwrap();
    assert_eq!(value["code"], "vault_locked");
    assert_eq!(value["field"], "credential.password");
    assert_eq!(value["message"], "The Vault is locked.");
    assert!(value["details"]["issues"].is_array());

    let plain = AppError::new("vault_locked", "The Vault is locked.");
    let plain_value = serde_json::to_value(&plain).unwrap();
    assert!(plain_value.get("field").is_none());
    assert!(plain_value.get("details").is_none());
    let _ = VaultService::new();
}

// ---------------------------------------------------------------------------
// Transaction integrity, restart persistence & additional edge cases
// ---------------------------------------------------------------------------

#[tokio::test]
async fn update_website_with_account_is_single_transaction() {
    let h = harness().await;
    init_unlocked(&h).await;
    let detail = create_website(
        &h.state,
        create_input(
            "App",
            "https://app.example.com",
            AuthenticationType::Manual,
            None,
        ),
    )
    .await
    .unwrap();
    let website_id = detail.website.id.clone();
    let account_id = detail.accounts[0].id.clone();
    create_account(
        &h.state,
        CreateAccountInput {
            website_id: website_id.clone(),
            account: account_create("Taken", "taken@example.com", AuthenticationType::Manual),
            credential: None,
        },
    )
    .await
    .unwrap();

    // A failing account update rolls back the website metadata in the same transaction.
    let mut fields = fields_from_detail(&detail);
    fields.name = "Should Not Commit".into();
    let err = update_website(
        &h.state,
        UpdateWebsiteInput {
            website_id: website_id.clone(),
            website: fields.clone(),
            settings: settings_from_detail(&detail),
            account: Some(UpdateAccountInput {
                account_id: account_id.clone(),
                account: account_fields("Work", "TAKEN@example.com"),
                credential: None,
            }),
        },
    )
    .await
    .unwrap_err();
    assert_eq!(err.code, "duplicate_account");
    let after = get_website(&h.state, &website_id).await.unwrap();
    assert_eq!(after.website.name, "App");
    assert_eq!(after.accounts[0].username_label, "user@example.com");

    // A valid edit commits website + account together and returns the fresh detail.
    fields.name = "App Updated".into();
    let updated = update_website(
        &h.state,
        UpdateWebsiteInput {
            website_id: website_id.clone(),
            website: fields,
            settings: settings_from_detail(&detail),
            account: Some(UpdateAccountInput {
                account_id: account_id.clone(),
                account: account_fields("Renamed Account", "renamed@example.com"),
                credential: None,
            }),
        },
    )
    .await
    .unwrap();
    assert_eq!(updated.website.name, "App Updated");
    assert_eq!(updated.accounts[0].display_name, "Renamed Account");
    assert_eq!(updated.accounts[0].username_label, "renamed@example.com");

    // A locked Vault rejects a credential update before anything else commits.
    let mut cred_site = create_input(
        "Mail",
        "https://mail.example.com",
        AuthenticationType::CredentialManager,
        Some("first-password"),
    );
    cred_site.account.fields.username_label = "mail@example.com".into();
    let mail = create_website(&h.state, cred_site).await.unwrap();
    h.state.vault.lock();
    let mut mail_fields = fields_from_detail(&mail);
    mail_fields.name = "Mail Locked".into();
    let err = update_website(
        &h.state,
        UpdateWebsiteInput {
            website_id: mail.website.id.clone(),
            website: mail_fields.clone(),
            settings: settings_from_detail(&mail),
            account: Some(UpdateAccountInput {
                account_id: mail.accounts[0].id.clone(),
                account: account_fields("Mail Account", "mail@example.com"),
                credential: Some(CredentialInput {
                    password: "second-password".into(),
                }),
            }),
        },
    )
    .await
    .unwrap_err();
    assert_eq!(err.code, "vault_locked");
    let mail_after = get_website(&h.state, &mail.website.id).await.unwrap();
    assert_eq!(mail_after.website.name, "Mail");
}

#[tokio::test]
async fn mid_transaction_failures_roll_back_every_table() {
    let h = harness().await;
    init_unlocked(&h).await;

    // Force a failure AFTER the website/settings/account/session rows were inserted.
    sqlx::query(
        "CREATE TRIGGER test_fail_secret_insert BEFORE INSERT ON vault_secrets BEGIN SELECT RAISE(ABORT, 'forced_failure'); END",
    )
    .execute(&h.state.pool)
    .await
    .unwrap();
    let err = create_website(
        &h.state,
        create_input(
            "Example",
            "https://example.com",
            AuthenticationType::CredentialManager,
            Some("secret-pw"),
        ),
    )
    .await
    .unwrap_err();
    assert_eq!(err.code, "database_error");
    for table in [
        "websites",
        "website_settings",
        "accounts",
        "session_metadata",
        "vault_secrets",
    ] {
        assert_eq!(
            count(&h.state.pool, table).await,
            0,
            "{table} must be empty after rollback"
        );
    }
    sqlx::query("DROP TRIGGER test_fail_secret_insert")
        .execute(&h.state.pool)
        .await
        .unwrap();

    // Profile save failing at the blob insert leaves prior state intact and retryable.
    let detail = create_website(
        &h.state,
        create_input(
            "GitHub",
            "https://github.com/login",
            AuthenticationType::BrowserSession,
            None,
        ),
    )
    .await
    .unwrap();
    let account_id = detail.accounts[0].id.clone();
    begin_website_authentication(
        &h.state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap();
    let workspace = h.state.workspace_path(&account_id).unwrap();
    write_file(&workspace.join("Default/Cookies"), b"sessionid=X");
    sqlx::query(
        "CREATE TRIGGER test_fail_blob_insert BEFORE INSERT ON vault_blobs BEGIN SELECT RAISE(ABORT, 'forced_failure'); END",
    )
    .execute(&h.state.pool)
    .await
    .unwrap();
    let err = save_authenticated_profile(
        &h.state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap_err();
    assert_eq!(err.code, "database_error");
    assert_eq!(count(&h.state.pool, "vault_blobs").await, 0);
    let status = get_session_status(&h.state.pool, &account_id)
        .await
        .unwrap();
    assert_eq!(status.availability, SessionAvailability::Pending);
    assert!(status.profile_id.is_none());
    assert!(h.state.has_pending_auth(&account_id));
    let account_row = sqlx::query("SELECT profile_id FROM accounts WHERE id = ?")
        .bind(&account_id)
        .fetch_one(&h.state.pool)
        .await
        .unwrap();
    let profile_id: Option<String> = account_row.try_get("profile_id").unwrap();
    assert!(
        profile_id.is_none(),
        "account association must roll back with the blob"
    );
    sqlx::query("DROP TRIGGER test_fail_blob_insert")
        .execute(&h.state.pool)
        .await
        .unwrap();
    let saved = save_authenticated_profile(
        &h.state,
        AccountIdInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap();
    assert_eq!(saved.availability, SessionAvailability::Available);
    assert_eq!(count(&h.state.pool, "vault_blobs").await, 1);
}

#[tokio::test]
async fn vault_and_encrypted_records_persist_across_restart_locked() {
    let dir = tempfile::tempdir().unwrap();
    let account_id;
    {
        let state = AppState::new_for_tests(
            dir.path().to_path_buf(),
            FakeBrowserLauncher::available(),
            FakeClipboard::new(),
        )
        .await
        .unwrap();
        init_vault(&state, MASTER).await.unwrap();
        let detail = create_website(
            &state,
            create_input(
                "Mail",
                "https://mail.example.com",
                AuthenticationType::CredentialManager,
                Some("restart-secret"),
            ),
        )
        .await
        .unwrap();
        account_id = detail.accounts[0].id.clone();
        assert!(state.vault.is_unlocked());
        state.pool.close().await;
    }

    // A fresh process/instance on the same data directory starts locked.
    let clipboard = FakeClipboard::new();
    let state = AppState::new_for_tests(
        dir.path().to_path_buf(),
        FakeBrowserLauncher::available(),
        clipboard.clone(),
    )
    .await
    .unwrap();
    let status = state.vault.status(&state.pool, false).await.unwrap();
    assert!(status.initialized);
    assert!(!status.unlocked);
    assert_eq!(
        state
            .vault
            .unlock(&state.pool, "wrong password!!")
            .await
            .unwrap_err()
            .code,
        "invalid_master_password"
    );
    state.vault.unlock(&state.pool, MASTER).await.unwrap();
    let copied = copy_credential_to_clipboard(
        &state,
        CopyCredentialInput {
            account_id: account_id.clone(),
            target_origin: "https://mail.example.com".into(),
            master_password: Some(MASTER.into()),
        },
    )
    .await
    .unwrap();
    assert!(copied.copied);
    assert_eq!(clipboard.content().as_deref(), Some("restart-secret"));
    let refused = copy_credential_to_clipboard(
        &state,
        CopyCredentialInput {
            account_id,
            target_origin: "https://mail.example.com.evil.test".into(),
            master_password: Some(MASTER.into()),
        },
    )
    .await
    .unwrap_err();
    assert_eq!(refused.code, "origin_mismatch");
    assert_eq!(list_websites(&state).await.unwrap().len(), 1);
    state.pool.close().await;
}

#[tokio::test]
async fn clipboard_handoff_clears_on_lock_and_refuses_http_origins() {
    let h = harness().await;
    init_unlocked(&h).await;
    let detail = create_website(
        &h.state,
        create_input(
            "Mail",
            "https://mail.example.com",
            AuthenticationType::CredentialManager,
            Some("mail-secret"),
        ),
    )
    .await
    .unwrap();
    let account_id = detail.accounts[0].id.clone();
    copy_credential_to_clipboard(
        &h.state,
        CopyCredentialInput {
            account_id,
            target_origin: "https://mail.example.com".into(),
            master_password: Some(MASTER.into()),
        },
    )
    .await
    .unwrap();
    assert_eq!(h.clipboard.content().as_deref(), Some("mail-secret"));

    let outcome = h.state.lock_vault(false);
    assert!(outcome.wipe_ok);
    assert!(
        h.clipboard.content().is_none(),
        "locking must clear a copied credential"
    );
    assert!(*h.clipboard.clears.lock().unwrap() >= 1);

    h.state.vault.unlock(&h.state.pool, MASTER).await.unwrap();
    let mut http = create_input(
        "Legacy",
        "http://legacy.example.com/login",
        AuthenticationType::CredentialManager,
        Some("legacy-secret"),
    );
    http.settings.enforce_https = false;
    let legacy = create_website(&h.state, http).await.unwrap();
    let err = copy_credential_to_clipboard(
        &h.state,
        CopyCredentialInput {
            account_id: legacy.accounts[0].id.clone(),
            target_origin: "http://legacy.example.com".into(),
            master_password: Some(MASTER.into()),
        },
    )
    .await
    .unwrap_err();
    assert_eq!(err.code, "insecure_origin");
    assert!(h.clipboard.content().is_none());
}

#[tokio::test]
async fn clipboard_secret_auto_clears_after_configured_delay() {
    let mut h = harness().await;
    init_unlocked(&h).await;
    h.state.clipboard_clear_secs = 1;
    let detail = create_website(
        &h.state,
        create_input(
            "Mail",
            "https://mail.example.com",
            AuthenticationType::CredentialManager,
            Some("timer-secret"),
        ),
    )
    .await
    .unwrap();
    copy_credential_to_clipboard(
        &h.state,
        CopyCredentialInput {
            account_id: detail.accounts[0].id.clone(),
            target_origin: "https://mail.example.com".into(),
            master_password: Some(MASTER.into()),
        },
    )
    .await
    .unwrap();
    assert_eq!(h.clipboard.content().as_deref(), Some("timer-secret"));
    tokio::time::sleep(Duration::from_millis(1400)).await;
    assert!(
        h.clipboard.content().is_none(),
        "clipboard should auto-clear after the delay"
    );
}

#[tokio::test]
async fn security_toggles_control_launch_and_exit_cleanup() {
    let h = harness().await;
    init_unlocked(&h).await;
    let mut input = create_input(
        "No Lock",
        "https://nolock.example.com",
        AuthenticationType::BrowserSession,
        None,
    );
    input.settings.require_unlock = false;
    let detail = create_website(&h.state, input).await.unwrap();
    let account_id = detail.accounts[0].id.clone();
    h.state.vault.lock();
    // require_unlock=false with no saved profile allows a fresh session while the Vault is locked.
    let launched = launch_website(
        &h.state,
        LaunchWebsiteInput {
            account_id: account_id.clone(),
        },
    )
    .await
    .unwrap();
    assert_eq!(launched.mode, "freshSession");
    // Explicit authentication still requires an unlocked Vault.
    assert_eq!(
        begin_website_authentication(
            &h.state,
            AccountIdInput {
                account_id: account_id.clone()
            }
        )
        .await
        .unwrap_err()
        .code,
        "vault_locked"
    );
    h.state.vault.unlock(&h.state.pool, MASTER).await.unwrap();

    let mut keep = create_input(
        "Keep",
        "https://keep.example.com",
        AuthenticationType::Manual,
        None,
    );
    keep.settings.clear_workspace_on_exit = false;
    let keep_detail = create_website(&h.state, keep).await.unwrap();
    let keep_account = keep_detail.accounts[0].id.clone();
    launch_website(
        &h.state,
        LaunchWebsiteInput {
            account_id: keep_account.clone(),
        },
    )
    .await
    .unwrap();
    let keep_ws = h.state.workspace_path(&keep_account).unwrap();
    write_file(&keep_ws.join("Default/Cookies"), b"keep");
    cleanup_workspaces_on_exit(&h.state).await;
    assert!(
        keep_ws.exists(),
        "clear_workspace_on_exit=false keeps its workspace at exit"
    );
    assert!(!h.state.workspace_path(&account_id).unwrap().exists());

    // Any lock wipes every workspace regardless of the per-site exit preference.
    let outcome = h.state.lock_vault(false);
    assert!(outcome.wipe_ok);
    assert!(!keep_ws.exists());
}

#[tokio::test]
async fn vault_kdf_parameters_from_a_tampered_database_are_rejected() {
    let h = harness().await;
    init_unlocked(&h).await;
    h.state.vault.lock();
    sqlx::query("UPDATE vault_meta SET m_cost = 999999999 WHERE id = 1")
        .execute(&h.state.pool)
        .await
        .unwrap();
    let err = h
        .state
        .vault
        .unlock(&h.state.pool, MASTER)
        .await
        .unwrap_err();
    assert_eq!(err.code, "vault_error");
    assert!(!h.state.vault.is_unlocked());
}
