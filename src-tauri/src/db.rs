use crate::error::{AppError, AppResult};
use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions, SqliteSynchronous};
use sqlx::SqlitePool;
use std::path::Path;
use std::time::Duration;

pub fn is_unique_violation(err: &sqlx::Error) -> bool {
    matches!(err, sqlx::Error::Database(db) if db.is_unique_violation())
}

pub fn is_foreign_key_violation(err: &sqlx::Error) -> bool {
    matches!(err, sqlx::Error::Database(db) if db.is_foreign_key_violation())
}

/// Open (creating if needed) the local SQLite database and run embedded migrations.
pub async fn connect(db_path: &Path) -> AppResult<SqlitePool> {
    if let Some(parent) = db_path.parent() {
        std::fs::create_dir_all(parent).map_err(|_| {
            AppError::new(
                "storage_unavailable",
                "The local data folder could not be created on this volume.",
            )
        })?;
    }
    let options = SqliteConnectOptions::new()
        .filename(db_path)
        .create_if_missing(true)
        .foreign_keys(true)
        .journal_mode(SqliteJournalMode::Wal)
        .synchronous(SqliteSynchronous::Full)
        .busy_timeout(Duration::from_secs(5));
    // Keep at least one connection alive for the app lifetime: on removable/exFAT volumes,
    // letting the pool drop to zero connections closes the last WAL handle (auto-checkpoint +
    // WAL deletion), which can leave later reconnects fragile. A persistent local SQLite
    // connection is cheap and keeps WAL state stable.
    let pool = SqlitePoolOptions::new()
        .max_connections(5)
        .min_connections(1)
        .idle_timeout(None)
        .max_lifetime(None)
        .acquire_timeout(Duration::from_secs(15))
        .connect_with(options)
        .await
        .map_err(|_| {
            AppError::new(
                "storage_unavailable",
                "The local vault database could not be opened.",
            )
        })?;
    sqlx::migrate!("./migrations")
        .run(&pool)
        .await
        .map_err(|_| {
            AppError::new(
                "storage_unavailable",
                "The local vault database could not be migrated.",
            )
        })?;
    Ok(pool)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn connects_and_migrates_with_foreign_keys_enabled() {
        let dir = tempfile::tempdir().unwrap();
        let pool = connect(&dir.path().join("usbkey.db")).await.unwrap();
        // Foreign key enforcement must be on.
        let result = sqlx::query(
            "INSERT INTO accounts (id, website_id, display_name, username_label, color, icon, authentication_type, created_at, updated_at) \
             VALUES ('a1', 'missing-site', 'Name', 'user', 'blue', 'letter', 'manual', 1, 1)",
        )
        .execute(&pool)
        .await;
        assert!(result.is_err(), "foreign key violation expected");
        let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM websites")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(count, 0);
    }
}
