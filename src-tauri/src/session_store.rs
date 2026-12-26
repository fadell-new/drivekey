//! Local session metadata. `availability` describes what USB KEY knows locally (e.g. a saved
//! encrypted profile). It is NOT a claim about remote provider session validity, which is unknown.

use crate::error::{AppError, AppResult};
use crate::models::{now_ms, SessionAvailability, SessionStatusView, PROVIDER_SESSION_VALIDITY};
use crate::state::AppState;
use sqlx::{Row, SqlitePool};

pub async fn get_session_status(
    pool: &SqlitePool,
    account_id: &str,
) -> AppResult<SessionStatusView> {
    let account = sqlx::query("SELECT profile_id FROM accounts WHERE id = ?")
        .bind(account_id)
        .fetch_optional(pool)
        .await
        .map_err(|_| AppError::database())?
        .ok_or_else(|| AppError::new("account_not_found", "That account no longer exists."))?;
    let account_profile_id: Option<String> = account
        .try_get("profile_id")
        .map_err(|_| AppError::database())?;

    let has_blob: i64 = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM vault_blobs WHERE account_id = ? AND kind = 'browser_profile')",
    )
    .bind(account_id)
    .fetch_one(pool)
    .await
    .map_err(|_| AppError::database())?;

    let session = sqlx::query(
        "SELECT profile_id, availability, last_authenticated_at, last_checked_at \
         FROM session_metadata WHERE account_id = ?",
    )
    .bind(account_id)
    .fetch_optional(pool)
    .await
    .map_err(|_| AppError::database())?;

    let (availability, last_authenticated_at, last_checked_at) = match session {
        Some(row) => {
            let raw: String = row
                .try_get("availability")
                .map_err(|_| AppError::database())?;
            (
                SessionAvailability::parse(&raw).unwrap_or(SessionAvailability::Unknown),
                row.try_get::<Option<i64>, _>("last_authenticated_at")
                    .map_err(|_| AppError::database())?,
                row.try_get::<Option<i64>, _>("last_checked_at")
                    .map_err(|_| AppError::database())?,
            )
        }
        None => (SessionAvailability::Unknown, None, None),
    };

    Ok(SessionStatusView {
        account_id: account_id.to_string(),
        profile_id: account_profile_id,
        availability,
        last_authenticated_at,
        last_checked_at,
        has_saved_profile: has_blob != 0,
        provider_session_validity: PROVIDER_SESSION_VALIDITY.to_string(),
    })
}

/// Mark an account as pending while the dedicated browser is open / profile is being saved.
pub async fn mark_pending(pool: &SqlitePool, account_id: &str, now: i64) -> AppResult<()> {
    sqlx::query(
        "UPDATE session_metadata SET availability = 'pending', last_checked_at = ?, updated_at = ? WHERE account_id = ?",
    )
    .bind(now)
    .bind(now)
    .bind(account_id)
    .execute(pool)
    .await
    .map_err(|_| AppError::database())?;
    Ok(())
}

/// Record that the dedicated browser was launched (does not assert provider validity).
pub async fn touch_last_checked(pool: &SqlitePool, account_id: &str, now: i64) -> AppResult<()> {
    sqlx::query(
        "UPDATE session_metadata SET last_checked_at = ?, updated_at = ? WHERE account_id = ?",
    )
    .bind(now)
    .bind(now)
    .bind(account_id)
    .execute(pool)
    .await
    .map_err(|_| AppError::database())?;
    Ok(())
}

/// Explicit user report that the saved profile no longer signs in. Keeps the encrypted profile.
pub async fn mark_session_unavailable(
    state: &AppState,
    account_id: &str,
) -> AppResult<SessionStatusView> {
    // Ensure the account exists before updating.
    get_session_status(&state.pool, account_id).await?;
    let now = now_ms();
    sqlx::query(
        "UPDATE session_metadata SET availability = 'unavailable', last_checked_at = ?, updated_at = ? WHERE account_id = ?",
    )
    .bind(now)
    .bind(now)
    .bind(account_id)
    .execute(&state.pool)
    .await
    .map_err(|_| AppError::database())?;
    state.emit("sessions");
    get_session_status(&state.pool, account_id).await
}
