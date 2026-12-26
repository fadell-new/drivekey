//! Encrypted credential storage and explicit, re-authenticated credential hand-off.
//!
//! Secrets are sealed with AES-256-GCM using AAD that binds the ciphertext to the exact
//! website, account and domain. Plaintext is never returned through IPC or written to logs.

use crate::domain_validator::normalize_website_url;
use crate::error::{AppError, AppResult};
use crate::models::{now_ms, CopyCredentialInput, CopyCredentialResult};
use crate::state::AppState;
use crate::vault_integration::{vault_locked_error, VaultService};
use sqlx::{Row, Sqlite, Transaction};
use std::time::Duration;
use zeroize::Zeroizing;

pub fn credential_aad(website_id: &str, account_id: &str, domain: &str) -> Vec<u8> {
    format!("usbkey:v1:credential:{website_id}:{account_id}:{domain}").into_bytes()
}

/// Insert or replace the encrypted password for an account. Requires an unlocked Vault.
pub async fn upsert_credential_tx(
    tx: &mut Transaction<'_, Sqlite>,
    vault: &VaultService,
    website_id: &str,
    account_id: &str,
    domain: &str,
    password: &str,
) -> AppResult<()> {
    let aad = credential_aad(website_id, account_id, domain);
    let sealed = vault.seal(password.as_bytes(), &aad)?;
    let now = now_ms();
    sqlx::query(
        "INSERT INTO vault_secrets (id, website_id, account_id, kind, nonce, ciphertext, created_at, updated_at) \
         VALUES (?, ?, ?, 'password', ?, ?, ?, ?) \
         ON CONFLICT(account_id, kind) DO UPDATE SET \
           nonce = excluded.nonce, ciphertext = excluded.ciphertext, updated_at = excluded.updated_at",
    )
    .bind(uuid::Uuid::new_v4().to_string())
    .bind(website_id)
    .bind(account_id)
    .bind(&sealed.nonce)
    .bind(&sealed.ciphertext)
    .bind(now)
    .bind(now)
    .execute(&mut **tx)
    .await
    .map_err(|_| AppError::database())?;
    Ok(())
}

/// Explicit user-authorized credential hand-off:
/// 1. exact registered origin match (no lookalike, no subdomain, no allowlist),
/// 2. autofill must not be disabled for the website,
/// 3. Vault unlocked; master password re-entered and verified when required,
/// 4. decrypt and copy to the OS clipboard only — never auto-submit, never return the secret.
pub async fn copy_credential_to_clipboard(
    state: &AppState,
    input: CopyCredentialInput,
) -> AppResult<CopyCredentialResult> {
    if !state.usb_connected() {
        return Err(AppError::new(
            "usb_disconnected",
            "The USB key has been disconnected. Reconnect it and unlock the Vault.",
        ));
    }

    let target = normalize_website_url(&input.target_origin, true)
        .map_err(|e| AppError::new(e.as_str(), e.message()).with_field("targetOrigin"))?;

    let row = sqlx::query(
        "SELECT w.id AS website_id, w.normalized_origin, w.domain, a.authentication_type, \
                ws.disable_autofill, ws.require_auth_before_autofill \
         FROM accounts a \
         JOIN websites w ON w.id = a.website_id \
         JOIN website_settings ws ON ws.website_id = w.id \
         WHERE a.id = ?",
    )
    .bind(&input.account_id)
    .fetch_optional(&state.pool)
    .await
    .map_err(|_| AppError::database())?
    .ok_or_else(|| AppError::new("account_not_found", "That account no longer exists."))?;

    let website_id: String = row
        .try_get("website_id")
        .map_err(|_| AppError::database())?;
    let normalized_origin: String = row
        .try_get("normalized_origin")
        .map_err(|_| AppError::database())?;
    let domain: String = row.try_get("domain").map_err(|_| AppError::database())?;
    let auth_type: String = row
        .try_get("authentication_type")
        .map_err(|_| AppError::database())?;
    let disable_autofill: i64 = row
        .try_get("disable_autofill")
        .map_err(|_| AppError::database())?;
    let require_auth: i64 = row
        .try_get("require_auth_before_autofill")
        .map_err(|_| AppError::database())?;

    if auth_type != "credential_manager" {
        return Err(AppError::new(
            "credential_not_applicable",
            "This account does not use the Credential Manager.",
        ));
    }
    if disable_autofill != 0 {
        return Err(AppError::new(
            "autofill_disabled",
            "Credential autofill is disabled for this website in its security settings.",
        ));
    }
    // Exact-origin check: scheme, host and port must equal the registered origin.
    if !target.origin.eq_ignore_ascii_case(&normalized_origin)
        || !target.domain.eq_ignore_ascii_case(&domain)
    {
        return Err(AppError::new(
            "origin_mismatch",
            "Credentials can only be handed off on the exact registered website origin.",
        )
        .with_field("targetOrigin"));
    }
    // Fail closed for legacy plain-HTTP websites: a password must never be handed off over HTTP.
    if !normalized_origin.starts_with("https://") {
        return Err(AppError::new(
            "insecure_origin",
            "Credential hand-off is disabled for websites that do not use HTTPS.",
        ));
    }
    if !state.vault.is_unlocked() {
        return Err(vault_locked_error());
    }

    let must_verify = require_auth != 0 || input.master_password.is_some();
    if must_verify {
        let Some(password) = input.master_password.as_deref() else {
            return Err(AppError::new(
                "reauth_required",
                "Re-enter your master password to authorise this credential hand-off.",
            ));
        };
        if password.is_empty() {
            return Err(AppError::new(
                "reauth_required",
                "Re-enter your master password to authorise this credential hand-off.",
            ));
        }
        if !VaultService::verify_password(&state.pool, password).await? {
            return Err(AppError::new(
                "invalid_master_password",
                "That master password is not correct.",
            ));
        }
    }

    let secret_row = sqlx::query(
        "SELECT nonce, ciphertext FROM vault_secrets WHERE account_id = ? AND website_id = ? AND kind = 'password'",
    )
    .bind(&input.account_id)
    .bind(&website_id)
    .fetch_optional(&state.pool)
    .await
    .map_err(|_| AppError::database())?
    .ok_or_else(|| {
        AppError::new(
            "credential_missing",
            "No password is stored for this account.",
        )
    })?;
    let nonce: Vec<u8> = secret_row
        .try_get("nonce")
        .map_err(|_| AppError::database())?;
    let ciphertext: Vec<u8> = secret_row
        .try_get("ciphertext")
        .map_err(|_| AppError::database())?;

    let aad = credential_aad(&website_id, &input.account_id, &domain);
    let plaintext = state.vault.open(&nonce, &ciphertext, &aad)?;
    let secret = Zeroizing::new(String::from_utf8(plaintext).map_err(|_| {
        AppError::new(
            "recovery_required",
            "Stored credential data could not be decoded. Re-enter the credential to replace it.",
        )
    })?);

    // Drop any previous USB KEY clipboard secret before placing the new one; reject if the
    // Vault was locked while this operation was in flight.
    state.clear_sensitive_runtime();
    if !state.vault.is_unlocked() {
        return Err(vault_locked_error());
    }
    state.clipboard.write_text(&secret).map_err(|_| {
        AppError::new(
            "clipboard_unavailable",
            "The system clipboard is not available, so the credential could not be handed off.",
        )
    })?;
    state.remember_clipboard_secret(&secret);

    let clear_after = state.clipboard_clear_secs;
    if clear_after > 0 {
        let clipboard = state.clipboard.clone();
        let expected = Zeroizing::new(secret.to_string());
        tokio::spawn(async move {
            tokio::time::sleep(Duration::from_secs(clear_after)).await;
            let _ = clipboard.clear_if_matches(&expected);
        });
    }

    Ok(CopyCredentialResult {
        copied: true,
        clear_after_seconds: clear_after,
    })
}
