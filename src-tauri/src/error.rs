use serde::Serialize;
use serde_json::Value;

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
