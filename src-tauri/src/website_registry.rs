//! Website registry: validation-backed registration, update, deletion and metadata views.
//! All writes use SQL transactions. Duplicate domains and database-level guards (domain lock,
//! last-account protection) are enforced.

use crate::account_manager::{
    account_view_from_row, load_account_record, validate_account_update, validate_new_account,
};
use crate::credential_manager::upsert_credential_tx;
use crate::error::{usb_disconnected_error, validation_failed, AppError, AppResult};
use crate::models::{
    now_ms, AccountView, AuthenticationType, CreateWebsiteInput, CredentialInput, DeleteResult,
    SessionAvailability, SessionStatusView, UpdateWebsiteInput, ValidationReport, WebsiteCategory,
    WebsiteDetail, WebsiteDraftInput, WebsiteProfile, WebsiteSettingsInput, WebsiteSettingsView,
    PROVIDER_SESSION_VALIDITY,
};
use crate::state::AppState;
use crate::vault_integration::vault_locked_error;
use crate::website_validator::{
    validate_website_draft, ExistingWebsiteKey, SanitizedAccountFields,
};
use serde_json::json;
use sqlx::sqlite::SqliteRow;
use sqlx::{Row, SqlitePool};

fn b(v: bool) -> i64 {
    if v {
        1
    } else {
        0
    }
}

fn json_i64(v: i64) -> bool {
    v != 0
}

fn domain_locked_error() -> AppError {
    AppError::new(
        "domain_locked",
        "The website address cannot be changed while encrypted credentials or a saved browser profile exist for it. Remove the website and register it again instead.",
    )
    .with_field("url")
}

fn duplicate_account_error() -> AppError {
    AppError::new(
        "duplicate_account",
        "An account with this username and authentication method already exists for this website.",
    )
    .with_field("account.usernameLabel")
}

fn duplicate_site_error() -> AppError {
    AppError::new("duplicate_website", "This website is already registered.").with_field("url")
}

/// SQLite trigger `RAISE(ABORT, 'domain_locked')` or `'last_account'` surfaces as a database
/// error; map those to the friendly typed errors.
fn trigger_error(err: &sqlx::Error) -> Option<AppError> {
    if let sqlx::Error::Database(db) = err {
        let message = db.message();
        if message.contains("domain_locked") {
            return Some(domain_locked_error());
        }
        if message.contains("last_account") {
            return Some(AppError::new(
                "last_account",
                "A website must keep at least one account. Remove the whole website instead.",
            ));
        }
    }
    None
}

/// Load website settings. Every website has a settings row created with it.
pub async fn load_settings(pool: &SqlitePool, website_id: &str) -> AppResult<WebsiteSettingsView> {
    let row = sqlx::query(
        "SELECT auto_open, require_unlock, require_auth_before_autofill, enforce_https, disable_autofill, \
                clear_workspace_on_exit, reauth_notification, session_persistence, domain_allowlist \
         FROM website_settings WHERE website_id = ?",
    )
    .bind(website_id)
    .fetch_optional(pool)
    .await
    .map_err(|_| AppError::database())?
    .ok_or_else(AppError::database)?;
    settings_from_row(&row)
}

pub fn settings_from_row(row: &SqliteRow) -> AppResult<WebsiteSettingsView> {
    let get =
        |name: &str| -> AppResult<i64> { row.try_get(name).map_err(|_| AppError::database()) };
    let allowlist_raw: String = row
        .try_get("domain_allowlist")
        .map_err(|_| AppError::database())?;
    // Fail closed: a corrupted allowlist must not silently become an empty/stricter or altered
    // policy; treat unreadable JSON as a database error.
    let domain_allowlist: Vec<String> =
        serde_json::from_str(&allowlist_raw).map_err(|_| AppError::database())?;
    Ok(WebsiteSettingsView {
        auto_open: json_i64(get("auto_open")?),
        require_unlock: json_i64(get("require_unlock")?),
        require_auth_before_autofill: json_i64(get("require_auth_before_autofill")?),
        enforce_https: json_i64(get("enforce_https")?),
        disable_autofill: json_i64(get("disable_autofill")?),
        clear_workspace_on_exit: json_i64(get("clear_workspace_on_exit")?),
        reauth_notification: json_i64(get("reauth_notification")?),
        session_persistence: json_i64(get("session_persistence")?),
        domain_allowlist,
    })
}

async fn load_accounts(pool: &SqlitePool, website_id: &str) -> AppResult<Vec<AccountView>> {
    let rows = sqlx::query(
        "SELECT a.id, a.website_id, a.display_name, a.username_label, a.description, a.color, a.icon, \
                a.authentication_type, a.profile_id, a.created_at, a.updated_at, \
                EXISTS(SELECT 1 FROM vault_secrets s WHERE s.account_id = a.id AND s.kind = 'password') AS credential_stored, \
                EXISTS(SELECT 1 FROM vault_blobs b WHERE b.account_id = a.id AND b.kind = 'browser_profile') AS has_saved_profile \
         FROM accounts a WHERE a.website_id = ? ORDER BY a.created_at ASC, a.id ASC",
    )
    .bind(website_id)
    .fetch_all(pool)
    .await
    .map_err(|_| AppError::database())?;
    rows.iter().map(account_view_from_row).collect()
}

async fn load_sessions(
    pool: &SqlitePool,
    accounts: &[AccountView],
) -> AppResult<Vec<SessionStatusView>> {
    let rows = sqlx::query(
        "SELECT sm.account_id, sm.profile_id, sm.availability, sm.last_authenticated_at, sm.last_checked_at, \
                EXISTS(SELECT 1 FROM vault_blobs b WHERE b.account_id = sm.account_id AND b.kind = 'browser_profile') AS has_blob \
         FROM session_metadata sm JOIN accounts a ON a.id = sm.account_id WHERE a.website_id = ?",
    )
    .bind(accounts.first().map(|a| a.website_id.as_str()).unwrap_or(""))
    .fetch_all(pool)
    .await
    .map_err(|_| AppError::database())?;

    let mut sessions = Vec::new();
    for row in &rows {
        let account_id: String = row
            .try_get("account_id")
            .map_err(|_| AppError::database())?;
        let availability_raw: String = row
            .try_get("availability")
            .map_err(|_| AppError::database())?;
        sessions.push(SessionStatusView {
            account_id: account_id.clone(),
            profile_id: row
                .try_get("profile_id")
                .map_err(|_| AppError::database())?,
            availability: SessionAvailability::parse(&availability_raw)
                .unwrap_or(SessionAvailability::Unknown),
            last_authenticated_at: row
                .try_get("last_authenticated_at")
                .map_err(|_| AppError::database())?,
            last_checked_at: row
                .try_get("last_checked_at")
                .map_err(|_| AppError::database())?,
            has_saved_profile: row
                .try_get::<i64, _>("has_blob")
                .map_err(|_| AppError::database())?
                != 0,
            provider_session_validity: PROVIDER_SESSION_VALIDITY.to_string(),
        });
    }
    // Defensive: every account always exposes a status row.
    for account in accounts {
        if !sessions.iter().any(|s| s.account_id == account.id) {
            sessions.push(SessionStatusView {
                account_id: account.id.clone(),
                profile_id: account.profile_id.clone(),
                availability: SessionAvailability::Unknown,
                last_authenticated_at: None,
                last_checked_at: None,
                has_saved_profile: account.has_saved_profile,
                provider_session_validity: PROVIDER_SESSION_VALIDITY.to_string(),
            });
        }
    }
    Ok(sessions)
}

pub async fn load_website_detail(pool: &SqlitePool, website_id: &str) -> AppResult<WebsiteDetail> {
    let row = sqlx::query(
        "SELECT id, name, url, normalized_origin, domain, category, description, icon_url, created_at, updated_at \
         FROM websites WHERE id = ?",
    )
    .bind(website_id)
    .fetch_optional(pool)
    .await
    .map_err(|_| AppError::database())?
    .ok_or_else(|| AppError::new("website_not_found", "That website is no longer registered."))?;

    let category_raw: String = row.try_get("category").map_err(|_| AppError::database())?;
    let category = WebsiteCategory::parse(&category_raw).ok_or_else(AppError::database)?;
    let settings = load_settings(pool, website_id).await?;
    let accounts = load_accounts(pool, website_id).await?;
    let sessions = load_sessions(pool, &accounts).await?;
    let primary = accounts.first();

    let profile = WebsiteProfile {
        id: row.try_get("id").map_err(|_| AppError::database())?,
        name: row.try_get("name").map_err(|_| AppError::database())?,
        url: row.try_get("url").map_err(|_| AppError::database())?,
        domain: row.try_get("domain").map_err(|_| AppError::database())?,
        normalized_origin: row
            .try_get("normalized_origin")
            .map_err(|_| AppError::database())?,
        category,
        description: row
            .try_get("description")
            .map_err(|_| AppError::database())?,
        icon_url: row.try_get("icon_url").map_err(|_| AppError::database())?,
        authentication_type: primary
            .map(|a| a.authentication_type)
            .unwrap_or(AuthenticationType::Manual),
        auto_open: settings.auto_open,
        require_vault_unlock: settings.require_unlock,
        require_auth_before_autofill: settings.require_auth_before_autofill,
        enforce_https: settings.enforce_https,
        profile_id: primary.and_then(|a| a.profile_id.clone()),
        created_at: row
            .try_get("created_at")
            .map_err(|_| AppError::database())?,
        updated_at: row
            .try_get("updated_at")
            .map_err(|_| AppError::database())?,
    };

    Ok(WebsiteDetail {
        website: profile,
        settings,
        accounts,
        sessions,
    })
}

async fn existing_website_keys(pool: &SqlitePool) -> AppResult<Vec<ExistingWebsiteKey>> {
    let rows = sqlx::query("SELECT id, domain FROM websites")
        .fetch_all(pool)
        .await
        .map_err(|_| AppError::database())?;
    rows.iter()
        .map(|row| {
            Ok(ExistingWebsiteKey {
                id: row.try_get("id").map_err(|_| AppError::database())?,
                domain: row.try_get("domain").map_err(|_| AppError::database())?,
            })
        })
        .collect()
}

pub async fn validate_website(
    state: &AppState,
    draft: WebsiteDraftInput,
) -> AppResult<ValidationReport> {
    let existing = existing_website_keys(&state.pool).await?;
    Ok(validate_website_draft(&draft, &existing))
}

pub async fn list_websites(state: &AppState) -> AppResult<Vec<WebsiteDetail>> {
    let ids = sqlx::query_scalar::<_, String>(
        "SELECT id FROM websites ORDER BY created_at DESC, name COLLATE NOCASE ASC",
    )
    .fetch_all(&state.pool)
    .await
    .map_err(|_| AppError::database())?;
    let mut out = Vec::with_capacity(ids.len());
    for id in ids {
        out.push(load_website_detail(&state.pool, &id).await?);
    }
    Ok(out)
}

pub async fn get_website(state: &AppState, website_id: &str) -> AppResult<WebsiteDetail> {
    load_website_detail(&state.pool, website_id).await
}

fn build_draft(
    website: &crate::models::WebsiteFieldsInput,
    settings: &WebsiteSettingsInput,
) -> WebsiteDraftInput {
    WebsiteDraftInput {
        name: website.name.clone(),
        url: website.url.clone(),
        category: website.category,
        description: website.description.clone(),
        icon_url: website.icon_url.clone(),
        enforce_https: settings.enforce_https,
        domain_allowlist: settings.domain_allowlist.clone(),
    }
}

/// SQL for inserting/updating website_settings.
async fn upsert_settings_tx(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    website_id: &str,
    s: &WebsiteSettingsInput,
    allowlist_json: &str,
    now: i64,
) -> AppResult<()> {
    sqlx::query(
        "INSERT INTO website_settings (website_id, auto_open, require_unlock, require_auth_before_autofill, enforce_https, \
            disable_autofill, clear_workspace_on_exit, reauth_notification, session_persistence, domain_allowlist, updated_at) \
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) \
         ON CONFLICT(website_id) DO UPDATE SET \
            auto_open = excluded.auto_open, require_unlock = excluded.require_unlock, \
            require_auth_before_autofill = excluded.require_auth_before_autofill, \
            enforce_https = excluded.enforce_https, disable_autofill = excluded.disable_autofill, \
            clear_workspace_on_exit = excluded.clear_workspace_on_exit, \
            reauth_notification = excluded.reauth_notification, session_persistence = excluded.session_persistence, \
            domain_allowlist = excluded.domain_allowlist, updated_at = excluded.updated_at",
    )
    .bind(website_id)
    .bind(b(s.auto_open))
    .bind(b(s.require_unlock))
    .bind(b(s.require_auth_before_autofill))
    .bind(b(s.enforce_https))
    .bind(b(s.disable_autofill))
    .bind(b(s.clear_workspace_on_exit))
    .bind(b(s.reauth_notification))
    .bind(b(s.session_persistence))
    .bind(allowlist_json)
    .bind(now)
    .execute(&mut **tx)
    .await
    .map_err(|_| AppError::database())?;
    Ok(())
}

pub async fn create_website(
    state: &AppState,
    input: CreateWebsiteInput,
) -> AppResult<WebsiteDetail> {
    if !state.usb_connected() {
        return Err(usb_disconnected_error());
    }
    let existing = existing_website_keys(&state.pool).await?;
    let draft = build_draft(&input.website, &input.settings);
    let report = validate_website_draft(&draft, &existing);

    let account_result = validate_new_account(&input.account, input.credential.as_ref());
    let mut issues = report.issues.clone();
    let mut account_ok = None;
    match account_result {
        Ok(ok) => account_ok = Some(ok),
        Err(account_issues) => issues.extend(account_issues),
    }

    if let Some(dup) = &report.duplicate_of {
        if issues.len() == 1 && issues[0].code == "duplicate_website" {
            return Err(duplicate_site_error().with_details(json!({ "websiteId": dup })));
        }
    }
    if !issues.is_empty() {
        return Err(validation_failed(issues, report.duplicate_of.clone()));
    }
    let normalized = report
        .normalized
        .ok_or_else(|| AppError::new("invalid_input", "The website details are not valid."))?;
    let (account_fields, auth_type) = account_ok
        .ok_or_else(|| AppError::new("invalid_input", "The account details are not valid."))?;

    // Secrets can only be stored while the Vault is unlocked.
    if input.credential.is_some() && !state.vault.is_unlocked() {
        return Err(vault_locked_error());
    }

    let website_id = uuid::Uuid::new_v4().to_string();
    let account_id = uuid::Uuid::new_v4().to_string();
    let session_id = uuid::Uuid::new_v4().to_string();
    let now = now_ms();
    let allowlist_json =
        serde_json::to_string(&normalized.domain_allowlist).map_err(|_| AppError::database())?;

    let mut tx = state.pool.begin().await.map_err(|_| AppError::database())?;

    let insert_site = sqlx::query(
        "INSERT INTO websites (id, name, url, normalized_origin, domain, category, description, icon_url, created_at, updated_at) \
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&website_id)
    .bind(&normalized.name)
    .bind(&normalized.url)
    .bind(&normalized.origin)
    .bind(&normalized.domain)
    .bind(normalized.category.as_str())
    .bind(&normalized.description)
    .bind(&normalized.icon_url)
    .bind(now)
    .bind(now)
    .execute(&mut *tx)
    .await;
    if let Err(e) = insert_site {
        if crate::db::is_unique_violation(&e) {
            return Err(duplicate_site_error());
        }
        return Err(AppError::database());
    }

    upsert_settings_tx(&mut tx, &website_id, &input.settings, &allowlist_json, now).await?;

    sqlx::query(
        "INSERT INTO accounts (id, website_id, display_name, username_label, description, color, icon, authentication_type, profile_id, created_at, updated_at) \
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)",
    )
    .bind(&account_id)
    .bind(&website_id)
    .bind(&account_fields.display_name)
    .bind(&account_fields.username_label)
    .bind(&account_fields.description)
    .bind(&account_fields.color)
    .bind(&account_fields.icon)
    .bind(auth_type.as_str())
    .bind(now)
    .bind(now)
    .execute(&mut *tx)
    .await
    .map_err(|_| AppError::database())?;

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
            &website_id,
            &account_id,
            &normalized.domain,
            &credential.password,
        )
        .await?;
    }

    tx.commit().await.map_err(|_| AppError::database())?;

    state.emit("websites");
    state.emit("sessions");
    load_website_detail(&state.pool, &website_id).await
}

struct AccountUpdatePlan {
    account_id: String,
    fields: SanitizedAccountFields,
    credential: Option<CredentialInput>,
}

/// Update website metadata, settings and (optionally) its account in ONE transaction. If any
/// step fails — duplicate account, locked/absent Vault, DB guard — nothing is committed.
pub async fn update_website(
    state: &AppState,
    input: UpdateWebsiteInput,
) -> AppResult<WebsiteDetail> {
    if !state.usb_connected() {
        return Err(usb_disconnected_error());
    }
    let existing_row =
        sqlx::query("SELECT id, domain, normalized_origin FROM websites WHERE id = ?")
            .bind(&input.website_id)
            .fetch_optional(&state.pool)
            .await
            .map_err(|_| AppError::database())?
            .ok_or_else(|| {
                AppError::new("website_not_found", "That website is no longer registered.")
            })?;
    let old_domain: String = existing_row
        .try_get("domain")
        .map_err(|_| AppError::database())?;
    let old_origin: String = existing_row
        .try_get("normalized_origin")
        .map_err(|_| AppError::database())?;

    let existing: Vec<ExistingWebsiteKey> = existing_website_keys(&state.pool)
        .await?
        .into_iter()
        .filter(|k| k.id != input.website_id)
        .collect();
    let draft = build_draft(&input.website, &input.settings);
    let report = validate_website_draft(&draft, &existing);
    if let Some(dup) = &report.duplicate_of {
        if report.issues.len() == 1 && report.issues[0].code == "duplicate_website" {
            return Err(duplicate_site_error().with_details(json!({ "websiteId": dup })));
        }
    }
    if !report.valid {
        return Err(validation_failed(report.issues, report.duplicate_of));
    }
    let normalized = report
        .normalized
        .ok_or_else(|| AppError::new("invalid_input", "The website details are not valid."))?;

    // Validate the optional account update up front (including vault state); it is applied inside
    // the same transaction below so a failure rolls the whole edit back.
    let account_plan: Option<AccountUpdatePlan> = match input.account.as_ref() {
        Some(acc) => {
            let record = load_account_record(&state.pool, &acc.account_id).await?;
            if record.website_id != input.website_id {
                return Err(AppError::new(
                    "account_not_found",
                    "That account no longer exists.",
                ));
            }
            let fields = validate_account_update(
                &acc.account,
                record.authentication_type,
                acc.credential.as_ref(),
            )
            .map_err(|issues| validation_failed(issues, None))?;
            if acc.credential.is_some() && !state.vault.is_unlocked() {
                return Err(vault_locked_error());
            }
            Some(AccountUpdatePlan {
                account_id: acc.account_id.clone(),
                fields,
                credential: acc.credential.clone(),
            })
        }
        None => None,
    };

    let domain_changed = normalized.domain != old_domain || normalized.origin != old_origin;
    let now = now_ms();
    let s = &input.settings;
    let allowlist_json =
        serde_json::to_string(&normalized.domain_allowlist).map_err(|_| AppError::database())?;
    let mut tx = state.pool.begin().await.map_err(|_| AppError::database())?;

    // Domain/origin changes are refused while any AAD-bound encrypted material exists; the check
    // runs inside the write transaction (and a DB trigger enforces the same invariant).
    if domain_changed {
        let secret_count: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM vault_secrets WHERE website_id = ?")
                .bind(&input.website_id)
                .fetch_one(&mut *tx)
                .await
                .map_err(|_| AppError::database())?;
        let blob_count: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM vault_blobs WHERE website_id = ?")
                .bind(&input.website_id)
                .fetch_one(&mut *tx)
                .await
                .map_err(|_| AppError::database())?;
        if secret_count + blob_count > 0 {
            return Err(domain_locked_error());
        }
    }

    let updated = sqlx::query(
        "UPDATE websites SET name = ?, url = ?, normalized_origin = ?, domain = ?, category = ?, description = ?, icon_url = ?, updated_at = ? WHERE id = ?",
    )
    .bind(&normalized.name)
    .bind(&normalized.url)
    .bind(&normalized.origin)
    .bind(&normalized.domain)
    .bind(normalized.category.as_str())
    .bind(&normalized.description)
    .bind(&normalized.icon_url)
    .bind(now)
    .bind(&input.website_id)
    .execute(&mut *tx)
    .await;
    if let Err(e) = updated {
        if crate::db::is_unique_violation(&e) {
            return Err(duplicate_site_error());
        }
        if let Some(mapped) = trigger_error(&e) {
            return Err(mapped);
        }
        return Err(AppError::database());
    }

    upsert_settings_tx(&mut tx, &input.website_id, s, &allowlist_json, now).await?;

    if let Some(plan) = account_plan {
        let account_update = sqlx::query(
            "UPDATE accounts SET display_name = ?, username_label = ?, description = ?, color = ?, icon = ?, updated_at = ? WHERE id = ? AND website_id = ?",
        )
        .bind(&plan.fields.display_name)
        .bind(&plan.fields.username_label)
        .bind(&plan.fields.description)
        .bind(&plan.fields.color)
        .bind(&plan.fields.icon)
        .bind(now)
        .bind(&plan.account_id)
        .bind(&input.website_id)
        .execute(&mut *tx)
        .await;
        if let Err(e) = account_update {
            if crate::db::is_unique_violation(&e) {
                return Err(duplicate_account_error());
            }
            return Err(AppError::database());
        }
        if let Some(credential) = plan.credential.as_ref() {
            upsert_credential_tx(
                &mut tx,
                &state.vault,
                &input.website_id,
                &plan.account_id,
                &normalized.domain,
                &credential.password,
            )
            .await?;
        }
    }

    tx.commit().await.map_err(|_| AppError::database())?;

    state.emit("websites");
    state.emit("sessions");
    load_website_detail(&state.pool, &input.website_id).await
}

pub async fn delete_website(state: &AppState, website_id: &str) -> AppResult<DeleteResult> {
    if !state.usb_connected() {
        return Err(usb_disconnected_error());
    }
    let account_ids =
        sqlx::query_scalar::<_, String>("SELECT id FROM accounts WHERE website_id = ?")
            .bind(website_id)
            .fetch_all(&state.pool)
            .await
            .map_err(|_| AppError::database())?;

    let mut tx = state.pool.begin().await.map_err(|_| AppError::database())?;
    let result = sqlx::query("DELETE FROM websites WHERE id = ?")
        .bind(website_id)
        .execute(&mut *tx)
        .await
        .map_err(|_| AppError::database())?;
    if result.rows_affected() == 0 {
        return Err(AppError::new(
            "website_not_found",
            "That website is no longer registered.",
        ));
    }
    tx.commit().await.map_err(|_| AppError::database())?;

    for account_id in &account_ids {
        state.clear_account_workspace(account_id);
        state.clear_pending_auth_for(account_id);
    }
    state.emit("websites");
    state.emit("sessions");
    Ok(DeleteResult {
        deleted: true,
        id: website_id.to_string(),
    })
}
