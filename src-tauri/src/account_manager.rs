//! Account management: validation, creation, updates and removal. Accounts are metadata;
//! passwords live only as encrypted Vault rows.

use crate::credential_manager::upsert_credential_tx;
use crate::error::{usb_disconnected_error, validation_failed, AppError, AppResult};
use crate::models::{
    now_ms, AccountCreateInput, AccountFieldsInput, AccountView, AuthenticationType,
    CreateAccountInput, CredentialInput, DeleteResult, UpdateAccountInput, ValidationIssue,
    WebsiteSettingsView,
};
use crate::state::AppState;
use crate::vault_integration::vault_locked_error;
use crate::website_registry::load_settings;
use crate::website_validator::{
    validate_account_fields, validate_credential_password, SanitizedAccountFields,
};
use sqlx::sqlite::SqliteRow;
use sqlx::{Row, SqlitePool};

pub struct AccountRecord {
    pub account_id: String,
    pub website_id: String,
    pub authentication_type: AuthenticationType,
    pub website_url: String,
    pub normalized_origin: String,
    pub domain: String,
    pub profile_id: Option<String>,
    pub settings: WebsiteSettingsView,
}

fn prefix_issue(prefix: &str, mut issue: ValidationIssue) -> ValidationIssue {
    issue.field = format!("{prefix}.{}", issue.field);
    issue
}

/// Validate a new account + optional password. Issue fields are prefixed (`account.*`, `credential.*`).
pub fn validate_new_account(
    account: &AccountCreateInput,
    credential: Option<&CredentialInput>,
) -> Result<(SanitizedAccountFields, AuthenticationType), Vec<ValidationIssue>> {
    let (sanitized, issues) = validate_account_fields(&account.fields);
    let mut issues: Vec<ValidationIssue> = issues
        .into_iter()
        .map(|i| prefix_issue("account", i))
        .collect();

    match account.authentication_type {
        AuthenticationType::CredentialManager => match credential {
            None => issues.push(ValidationIssue {
                field: "credential.password".into(),
                code: "credential_required".into(),
                message: "Enter the password to store in the encrypted Vault.".into(),
            }),
            Some(c) => {
                if let Err(issue) = validate_credential_password(&c.password) {
                    issues.push(prefix_issue("credential", issue));
                }
            }
        },
        _ => {
            if credential.is_some() {
                issues.push(ValidationIssue {
                    field: "credential.password".into(),
                    code: "credential_unexpected".into(),
                    message: "A stored password is only supported for Credential Manager accounts."
                        .into(),
                });
            }
        }
    }

    if issues.is_empty() {
        if let Some(fields) = sanitized {
            return Ok((fields, account.authentication_type));
        }
    }
    Err(issues)
}

/// Validate update fields + optional replacement credential.
pub fn validate_account_update(
    fields: &AccountFieldsInput,
    auth_type: AuthenticationType,
    credential: Option<&CredentialInput>,
) -> Result<SanitizedAccountFields, Vec<ValidationIssue>> {
    let (sanitized, issues) = validate_account_fields(fields);
    let mut issues: Vec<ValidationIssue> = issues
        .into_iter()
        .map(|i| prefix_issue("account", i))
        .collect();
    if let Some(c) = credential {
        if auth_type != AuthenticationType::CredentialManager {
            issues.push(ValidationIssue {
                field: "credential.password".into(),
                code: "credential_unexpected".into(),
                message: "A stored password is only supported for Credential Manager accounts."
                    .into(),
            });
        } else if let Err(issue) = validate_credential_password(&c.password) {
            issues.push(prefix_issue("credential", issue));
        }
    }
    if issues.is_empty() {
        if let Some(fields) = sanitized {
            return Ok(fields);
        }
    }
    Err(issues)
}

pub(crate) fn account_view_from_row(row: &SqliteRow) -> AppResult<AccountView> {
    let auth_raw: String = row
        .try_get("authentication_type")
        .map_err(|_| AppError::database())?;
    let auth = AuthenticationType::parse(&auth_raw).ok_or_else(AppError::database)?;
    Ok(AccountView {
        id: row.try_get("id").map_err(|_| AppError::database())?,
        website_id: row
            .try_get("website_id")
            .map_err(|_| AppError::database())?,
        display_name: row
            .try_get("display_name")
            .map_err(|_| AppError::database())?,
        username_label: row
            .try_get("username_label")
            .map_err(|_| AppError::database())?,
        description: row
            .try_get("description")
            .map_err(|_| AppError::database())?,
        color: row.try_get("color").map_err(|_| AppError::database())?,
        icon: row.try_get("icon").map_err(|_| AppError::database())?,
        authentication_type: auth,
        profile_id: row
            .try_get("profile_id")
            .map_err(|_| AppError::database())?,
        credential_stored: row
            .try_get::<i64, _>("credential_stored")
            .map_err(|_| AppError::database())?
            != 0,
        has_saved_profile: row
            .try_get::<i64, _>("has_saved_profile")
            .map_err(|_| AppError::database())?
            != 0,
        created_at: row
            .try_get("created_at")
            .map_err(|_| AppError::database())?,
        updated_at: row
            .try_get("updated_at")
            .map_err(|_| AppError::database())?,
    })
}

pub async fn load_account_view(pool: &SqlitePool, account_id: &str) -> AppResult<AccountView> {
    let row = sqlx::query(
        "SELECT a.id, a.website_id, a.display_name, a.username_label, a.description, a.color, a.icon, \
                a.authentication_type, a.profile_id, a.created_at, a.updated_at, \
                EXISTS(SELECT 1 FROM vault_secrets s WHERE s.account_id = a.id AND s.kind = 'password') AS credential_stored, \
                EXISTS(SELECT 1 FROM vault_blobs b WHERE b.account_id = a.id AND b.kind = 'browser_profile') AS has_saved_profile \
         FROM accounts a WHERE a.id = ?",
    )
    .bind(account_id)
    .fetch_optional(pool)
    .await
    .map_err(|_| AppError::database())?
    .ok_or_else(|| AppError::new("account_not_found", "That account no longer exists."))?;
    account_view_from_row(&row)
}

pub async fn load_account_record(pool: &SqlitePool, account_id: &str) -> AppResult<AccountRecord> {
    let row = sqlx::query(
        "SELECT a.id, a.website_id, a.authentication_type, a.profile_id, w.url AS website_url, \
                w.normalized_origin, w.domain \
         FROM accounts a JOIN websites w ON w.id = a.website_id WHERE a.id = ?",
    )
    .bind(account_id)
    .fetch_optional(pool)
    .await
    .map_err(|_| AppError::database())?
    .ok_or_else(|| AppError::new("account_not_found", "That account no longer exists."))?;
    let auth_raw: String = row
        .try_get("authentication_type")
        .map_err(|_| AppError::database())?;
    let authentication_type =
        AuthenticationType::parse(&auth_raw).ok_or_else(AppError::database)?;
    let website_id: String = row
        .try_get("website_id")
        .map_err(|_| AppError::database())?;
    let settings = load_settings(pool, &website_id).await?;
    Ok(AccountRecord {
        account_id: account_id.to_string(),
        website_id,
        authentication_type,
        website_url: row
            .try_get("website_url")
            .map_err(|_| AppError::database())?,
        normalized_origin: row
            .try_get("normalized_origin")
            .map_err(|_| AppError::database())?,
        domain: row.try_get("domain").map_err(|_| AppError::database())?,
        profile_id: row
            .try_get("profile_id")
            .map_err(|_| AppError::database())?,
        settings,
    })
}

pub async fn create_account(state: &AppState, input: CreateAccountInput) -> AppResult<AccountView> {
    if !state.usb_connected() {
        return Err(usb_disconnected_error());
    }
    let website = sqlx::query("SELECT domain FROM websites WHERE id = ?")
        .bind(&input.website_id)
        .fetch_optional(&state.pool)
        .await
        .map_err(|_| AppError::database())?
        .ok_or_else(|| {
            AppError::new("website_not_found", "That website is no longer registered.")
        })?;
    let domain: String = website
        .try_get("domain")
        .map_err(|_| AppError::database())?;

    let (fields, auth_type) = match validate_new_account(&input.account, input.credential.as_ref())
    {
        Ok(ok) => ok,
        Err(issues) => return Err(validation_failed(issues, None)),
    };
    if input.credential.is_some() && !state.vault.is_unlocked() {
        return Err(vault_locked_error());
    }

    let account_id = uuid::Uuid::new_v4().to_string();
    let session_id = uuid::Uuid::new_v4().to_string();
    let now = now_ms();
    let mut tx = state.pool.begin().await.map_err(|_| AppError::database())?;
    let insert = sqlx::query(
        "INSERT INTO accounts (id, website_id, display_name, username_label, description, color, icon, authentication_type, profile_id, created_at, updated_at) \
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)",
    )
    .bind(&account_id)
    .bind(&input.website_id)
    .bind(&fields.display_name)
    .bind(&fields.username_label)
    .bind(&fields.description)
    .bind(&fields.color)
    .bind(&fields.icon)
    .bind(auth_type.as_str())
    .bind(now)
    .bind(now)
    .execute(&mut *tx)
    .await;
    if let Err(e) = insert {
        if crate::db::is_unique_violation(&e) {
            return Err(duplicate_account_error());
        }
        return Err(AppError::database());
    }
    sqlx::query(
        "INSERT INTO session_metadata (id, account_id, profile_id, availability, last_authenticated_at, last_checked_at, updated_at) \
         VALUES (?, ?, NULL, 'unknown', NULL, NULL, ?)",
    )
    .bind(&session_id)
    .bind(&account_id)
    .bind(now)
    .execute(&mut *tx)
    .await
    .map_err(|_| AppError::database())?;

    if let Some(credential) = input.credential.as_ref() {
        upsert_credential_tx(
            &mut tx,
            &state.vault,
            &input.website_id,
            &account_id,
            &domain,
            &credential.password,
        )
        .await?;
    }
    sqlx::query("UPDATE websites SET updated_at = ? WHERE id = ?")
        .bind(now)
        .bind(&input.website_id)
        .execute(&mut *tx)
        .await
        .map_err(|_| AppError::database())?;
    tx.commit().await.map_err(|_| AppError::database())?;

    state.emit("websites");
    state.emit("sessions");
    load_account_view(&state.pool, &account_id).await
}

pub async fn update_account(state: &AppState, input: UpdateAccountInput) -> AppResult<AccountView> {
    if !state.usb_connected() {
        return Err(usb_disconnected_error());
    }
    let record = load_account_record(&state.pool, &input.account_id).await?;
    let fields = match validate_account_update(
        &input.account,
        record.authentication_type,
        input.credential.as_ref(),
    ) {
        Ok(f) => f,
        Err(issues) => return Err(validation_failed(issues, None)),
    };
    if input.credential.is_some() && !state.vault.is_unlocked() {
        return Err(vault_locked_error());
    }

    let now = now_ms();
    let mut tx = state.pool.begin().await.map_err(|_| AppError::database())?;
    let update = sqlx::query(
        "UPDATE accounts SET display_name = ?, username_label = ?, description = ?, color = ?, icon = ?, updated_at = ? WHERE id = ?",
    )
    .bind(&fields.display_name)
    .bind(&fields.username_label)
    .bind(&fields.description)
    .bind(&fields.color)
    .bind(&fields.icon)
    .bind(now)
    .bind(&input.account_id)
    .execute(&mut *tx)
    .await;
    if let Err(e) = update {
        if crate::db::is_unique_violation(&e) {
            return Err(duplicate_account_error());
        }
        return Err(AppError::database());
    }
    if let Some(credential) = input.credential.as_ref() {
        upsert_credential_tx(
            &mut tx,
            &state.vault,
            &record.website_id,
            &record.account_id,
            &record.domain,
            &credential.password,
        )
        .await?;
    }
    sqlx::query("UPDATE websites SET updated_at = ? WHERE id = ?")
        .bind(now)
        .bind(&record.website_id)
        .execute(&mut *tx)
        .await
        .map_err(|_| AppError::database())?;
    tx.commit().await.map_err(|_| AppError::database())?;

    state.emit("websites");
    load_account_view(&state.pool, &input.account_id).await
}

pub async fn remove_account(state: &AppState, account_id: &str) -> AppResult<DeleteResult> {
    if !state.usb_connected() {
        return Err(usb_disconnected_error());
    }
    let record = load_account_record(&state.pool, account_id).await?;
    let now = now_ms();
    let mut tx = state.pool.begin().await.map_err(|_| AppError::database())?;
    // Count inside the write transaction so concurrent removals cannot delete the last account.
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM accounts WHERE website_id = ?")
        .bind(&record.website_id)
        .fetch_one(&mut *tx)
        .await
        .map_err(|_| AppError::database())?;
    if count <= 1 {
        return Err(last_account_error());
    }
    let deleted = sqlx::query("DELETE FROM accounts WHERE id = ?")
        .bind(account_id)
        .execute(&mut *tx)
        .await;
    if let Err(e) = deleted {
        if let sqlx::Error::Database(db) = &e {
            if db.message().contains("last_account") {
                return Err(last_account_error());
            }
        }
        return Err(AppError::database());
    }
    sqlx::query("UPDATE websites SET updated_at = ? WHERE id = ?")
        .bind(now)
        .bind(&record.website_id)
        .execute(&mut *tx)
        .await
        .map_err(|_| AppError::database())?;
    tx.commit().await.map_err(|_| AppError::database())?;

    state.clear_account_workspace(account_id);
    state.clear_pending_auth_for(account_id);
    state.emit("websites");
    state.emit("sessions");
    Ok(DeleteResult {
        deleted: true,
        id: account_id.to_string(),
    })
}

fn last_account_error() -> AppError {
    AppError::new(
        "last_account",
        "A website must keep at least one account. Remove the whole website instead.",
    )
}

fn duplicate_account_error() -> AppError {
    AppError::new(
        "duplicate_account",
        "An account with this username and authentication method already exists for this website.",
    )
    .with_field("account.usernameLabel")
}
