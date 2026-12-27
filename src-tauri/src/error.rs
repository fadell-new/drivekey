use serde::Serialize;
use serde_json::Value;
use std::io::Write;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

/// Append a backend diagnostic line (context + SQLite error message, never secrets or bound
/// values) to `%LOCALAPPDATA%\USBKEY\usbkey-errors.log` so field failures can be diagnosed
/// without exposing database internals in the UI.
pub fn log_backend_error(context: &str, detail: &str) {
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share")));
    let Some(base) = base else { return };
    let dir = base.join("USBKEY");
    let _ = std::fs::create_dir_all(&dir);
    let path = dir.join("usbkey-errors.log");
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    if let Ok(mut file) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
    {
        let _ = writeln!(file, "[{ts}] {context}: {detail}");
    }
}

/// Typed error returned to the frontend. Never contains secret material.
#[derive(Debug, Clone, Serialize, thiserror::Error)]
#[serde(rename_all = "camelCase")]
#[error("{message}")]
pub struct AppError {
    pub code: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub field: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub details: Option<Value>,
}

impl AppError {
    pub fn new(code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            code: code.into(),
            message: message.into(),
            field: None,
            details: None,
        }
    }

    pub fn with_field(mut self, field: impl Into<String>) -> Self {
        self.field = Some(field.into());
        self
    }

    pub fn with_details(mut self, details: Value) -> Self {
        self.details = Some(details);
        self
    }

    pub fn database() -> Self {
        Self::new(
            "database_error",
            "The local vault database could not complete the request.",
        )
    }

    /// Log the underlying SQLx/SQLite error (context = caller file:line) and return the generic
    /// `database_error` surfaced to the UI. Bound values/secrets are never logged.
    #[track_caller]
    pub fn db(err: impl std::fmt::Display) -> Self {
        let location = std::panic::Location::caller();
        log_backend_error(
            &format!("{}:{}", location.file(), location.line()),
            &err.to_string(),
        );
        Self::database()
    }
}

pub type AppResult<T> = Result<T, AppError>;

pub fn usb_disconnected_error() -> AppError {
    AppError::new(
        "usb_disconnected",
        "The USB key has been disconnected. Reconnect it and unlock the Vault.",
    )
}

pub fn wipe_failed_error() -> AppError {
    AppError::new(
        "wipe_failed",
        "Temporary browser workspaces could not be removed. Close any open USB KEY browser windows and try again.",
    )
}

/// Build a typed `validation_failed` error carrying all field issues for the UI.
pub fn validation_failed(
    issues: Vec<crate::models::ValidationIssue>,
    duplicate_of: Option<String>,
) -> AppError {
    let first_field = issues.first().map(|i| i.field.clone());
    let mut details = serde_json::json!({ "issues": issues });
    if let Some(id) = duplicate_of {
        details["duplicateOf"] = Value::String(id);
    }
    let mut err = AppError::new(
        "validation_failed",
        "Some details need your attention before saving.",
    )
    .with_details(details);
    if let Some(field) = first_field {
        err = err.with_field(field);
    }
    err
}
