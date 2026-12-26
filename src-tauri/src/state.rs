use crate::browser::BrowserLauncher;
use crate::browser::SystemBrowserLauncher;
use crate::db;
use crate::error::{AppError, AppResult};
use crate::models::now_ms;
use crate::vault_integration::{VaultParams, VaultService, PRODUCTION_VAULT_PARAMS};
use serde::Serialize;
use sqlx::SqlitePool;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use zeroize::Zeroizing;

pub const DEFAULT_CLIPBOARD_CLEAR_SECS: u64 = 30;

pub trait ClipboardWriter: Send + Sync {
    fn write_text(&self, text: &str) -> Result<(), String>;
    /// Clear the clipboard only if it still contains `expected`.
    fn clear_if_matches(&self, expected: &str) -> Result<(), String>;
}

pub struct SystemClipboard;

impl ClipboardWriter for SystemClipboard {
    fn write_text(&self, text: &str) -> Result<(), String> {
        let mut clipboard = arboard::Clipboard::new()
            .map_err(|_| "The system clipboard is not available.".to_string())?;
        clipboard
            .set_text(text.to_owned())
            .map_err(|_| "The system clipboard could not be updated.".to_string())
    }

    fn clear_if_matches(&self, expected: &str) -> Result<(), String> {
        let mut clipboard = arboard::Clipboard::new()
            .map_err(|_| "The system clipboard is not available.".to_string())?;
        match clipboard.get_text() {
            Ok(current) if current == expected => clipboard
                .set_text(String::new())
                .map_err(|_| "The system clipboard could not be cleared.".to_string()),
            _ => Ok(()),
        }
    }
}

#[derive(Debug, Clone)]
pub struct PendingAuth {
    pub session_id: String,
    pub started_at: i64,
}

/// Result of locking the Vault: whether temporary workspaces were actually removed and which
/// accounts had pending authentication (their session metadata is reset asynchronously).
#[derive(Debug, Clone)]
pub struct LockOutcome {
    pub wipe_ok: bool,
    pub pending_accounts: Vec<String>,
}

pub struct AppState {
    pub pool: SqlitePool,
    pub data_dir: PathBuf,
    /// Decrypted browser workspaces live in the OS temp directory (never on the USB key) so a
    /// disconnect or read-only volume cannot strand plaintext profile files on the USB drive.
    pub workspaces_dir: PathBuf,
    pub vault: VaultService,
    pub browser: Arc<dyn BrowserLauncher>,
    pub clipboard: Arc<dyn ClipboardWriter>,
    pub pending_auth: Mutex<HashMap<String, PendingAuth>>,
    /// Process ids of dedicated browser windows launched by this session. They are terminated
    /// before workspaces are wiped so profile file locks are released.
    pub active_browsers: Mutex<Vec<u32>>,
    /// The secret most recently placed on the clipboard, kept only to clear it on lock/disconnect.
    last_clipboard_secret: Mutex<Option<Zeroizing<String>>>,
    pub usb_connected: AtomicBool,
    pub usb_monitored: AtomicBool,
    pub emergency_locked: AtomicBool,
    wipe_failed: AtomicBool,
    pub app_handle: OnceLock<AppHandle>,
    pub clipboard_clear_secs: u64,
    pub vault_params: VaultParams,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct StateChangedPayload<'a> {
    domain: &'a str,
}

pub fn workspace_root() -> PathBuf {
    // A fixed directory under the OS temp dir; every launch/first-state sweep clears stale
    // workspaces left behind by a crash.
    std::env::temp_dir().join("usbkey-workspaces")
}

impl AppState {
    /// Production initialization: SQLite + migrations in `data_dir`, production KDF parameters,
    /// system browser launcher and system clipboard.
    pub async fn initialize(data_dir: PathBuf) -> AppResult<Self> {
        std::fs::create_dir_all(&data_dir).map_err(|_| {
            AppError::new(
                "storage_unavailable",
                "The local data folder could not be created on this volume.",
            )
        })?;
        let pool = db::connect(&data_dir.join("vault.db")).await?;
        let state = Self::from_parts(
            pool,
            data_dir,
            workspace_root(),
            PRODUCTION_VAULT_PARAMS,
            Arc::new(SystemBrowserLauncher),
            Arc::new(SystemClipboard),
            DEFAULT_CLIPBOARD_CLEAR_SECS,
        );
        // Startup sweep: never trust workspaces left over from a previous run or crash, and
        // reconcile pending session metadata (no pending authentication survives a restart).
        state.clear_all_workspaces();
        let _ = sqlx::query(
            "UPDATE session_metadata SET availability = 'unknown', updated_at = ? WHERE availability = 'pending'",
        )
        .bind(now_ms())
        .execute(&state.pool)
        .await;
        Ok(state)
    }

    #[cfg(test)]
    pub async fn new_for_tests(
        data_dir: PathBuf,
        browser: Arc<dyn BrowserLauncher>,
        clipboard: Arc<dyn ClipboardWriter>,
    ) -> AppResult<Self> {
        std::fs::create_dir_all(&data_dir).map_err(|_| {
            AppError::new(
                "storage_unavailable",
                "The local data folder could not be created on this volume.",
            )
        })?;
        let pool = db::connect(&data_dir.join("vault.db")).await?;
        // Isolate tests from each other (and from any real app workspace) with a unique temp root.
        let test_workspaces =
            std::env::temp_dir().join(format!("usbkey-workspaces-test-{}", uuid::Uuid::new_v4()));
        let state = Self::from_parts(
            pool,
            data_dir,
            test_workspaces,
            crate::vault_integration::TEST_VAULT_PARAMS,
            browser,
            clipboard,
            0,
        );
        state.clear_all_workspaces();
        let _ = sqlx::query(
            "UPDATE session_metadata SET availability = 'unknown', updated_at = ? WHERE availability = 'pending'",
        )
        .bind(now_ms())
        .execute(&state.pool)
        .await;
        Ok(state)
    }

    #[allow(clippy::too_many_arguments)]
    fn from_parts(
        pool: SqlitePool,
        data_dir: PathBuf,
        workspaces_dir: PathBuf,
        vault_params: VaultParams,
        browser: Arc<dyn BrowserLauncher>,
        clipboard: Arc<dyn ClipboardWriter>,
        clipboard_clear_secs: u64,
    ) -> Self {
        Self {
            pool,
            data_dir,
            workspaces_dir,
            vault: VaultService::new(),
            browser,
            clipboard,
            pending_auth: Mutex::new(HashMap::new()),
            active_browsers: Mutex::new(Vec::new()),
            last_clipboard_secret: Mutex::new(None),
            usb_connected: AtomicBool::new(true),
            usb_monitored: AtomicBool::new(false),
            emergency_locked: AtomicBool::new(false),
            wipe_failed: AtomicBool::new(false),
            app_handle: OnceLock::new(),
            clipboard_clear_secs,
            vault_params,
        }
    }

    /// Per-account workspace directory. Account ids are UUIDs; anything else is rejected to
    /// prevent path traversal.
    pub fn workspace_path(&self, account_id: &str) -> AppResult<PathBuf> {
        if account_id.is_empty()
            || account_id.len() > 64
            || !account_id
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-')
        {
            return Err(AppError::new(
                "invalid_input",
                "The account identifier is not valid.",
            ));
        }
        Ok(self.workspaces_dir.join(account_id))
    }

    fn remove_workspace_dir_with_retry(path: &std::path::Path) -> bool {
        if !path.exists() {
            return true;
        }
        for attempt in 0..6 {
            match std::fs::remove_dir_all(path) {
                Ok(_) => return !path.exists(),
                Err(err) if err.kind() == std::io::ErrorKind::NotFound => return true,
                Err(_) => {
                    if attempt < 5 {
                        std::thread::sleep(Duration::from_millis(80));
                    }
                }
            }
        }
        !path.exists()
    }

    pub fn clear_account_workspace(&self, account_id: &str) -> bool {
        match self.workspace_path(account_id) {
            Ok(path) => Self::remove_workspace_dir_with_retry(&path),
            Err(_) => true,
        }
    }

    pub fn register_browser(&self, pid: u32) {
        if let Ok(mut guard) = self.active_browsers.lock() {
            guard.push(pid);
        }
    }

    /// Terminate dedicated browser processes launched by this session and wait briefly for their
    /// profile file handles to be released.
    pub fn kill_browsers(&self) {
        let pids: Vec<u32> = match self.active_browsers.lock() {
            Ok(mut guard) => guard.drain(..).collect(),
            Err(_) => Vec::new(),
        };
        if pids.is_empty() {
            return;
        }
        for pid in &pids {
            self.browser.terminate(*pid);
        }
        std::thread::sleep(Duration::from_millis(120));
    }

    /// Terminate dedicated browsers, remove every workspace and recreate an empty root.
    /// Returns `true` only when the directory is verifiably gone afterwards.
    pub fn clear_all_workspaces(&self) -> bool {
        self.kill_browsers();
        let ok = Self::remove_workspace_dir_with_retry(&self.workspaces_dir);
        let recreated = std::fs::create_dir_all(&self.workspaces_dir).is_ok();
        let final_ok = ok && recreated;
        self.wipe_failed.store(!final_ok, Ordering::SeqCst);
        final_ok
    }

    pub fn wipe_failed(&self) -> bool {
        self.wipe_failed.load(Ordering::SeqCst)
    }

    /// Remember the secret placed on the clipboard so it can be cleared on lock/disconnect.
    pub fn remember_clipboard_secret(&self, secret: &str) {
        if let Ok(mut guard) = self.last_clipboard_secret.lock() {
            *guard = Some(Zeroizing::new(secret.to_string()));
        }
    }

    /// Clear the clipboard if it still holds a secret USB KEY copied, then forget that secret.
    pub fn clear_sensitive_runtime(&self) {
        let taken = self
            .last_clipboard_secret
            .lock()
            .ok()
            .and_then(|mut guard| guard.take());
        if let Some(secret) = taken {
            let _ = self.clipboard.clear_if_matches(&secret);
        }
    }

    pub fn clear_pending_auth(&self) {
        if let Ok(mut guard) = self.pending_auth.lock() {
            guard.clear();
        }
    }

    /// Remove and return all accounts that had pending authentication.
    pub fn take_pending_accounts(&self) -> Vec<String> {
        match self.pending_auth.lock() {
            Ok(mut guard) => guard.drain().map(|(account_id, _)| account_id).collect(),
            Err(_) => Vec::new(),
        }
    }

    pub fn has_pending_auth(&self, account_id: &str) -> bool {
        self.pending_auth
            .lock()
            .map(|g| g.contains_key(account_id))
            .unwrap_or(false)
    }

    pub fn register_pending_auth(&self, account_id: &str) -> PendingAuth {
        let pending = PendingAuth {
            session_id: uuid::Uuid::new_v4().to_string(),
            started_at: now_ms(),
        };
        if let Ok(mut guard) = self.pending_auth.lock() {
            guard.insert(account_id.to_string(), pending.clone());
        }
        pending
    }

    pub fn clear_pending_auth_for(&self, account_id: &str) {
        if let Ok(mut guard) = self.pending_auth.lock() {
            guard.remove(account_id);
        }
    }

    pub fn usb_connected(&self) -> bool {
        self.usb_connected.load(Ordering::SeqCst)
    }

    /// Update USB availability. On disconnect the Vault is locked immediately, clipboard secrets
    /// and pending auth are cleared, dedicated browsers are terminated and workspaces removed.
    pub async fn set_usb_connected(&self, connected: bool) {
        let previous = self.usb_connected.swap(connected, Ordering::SeqCst);
        if previous == connected {
            return;
        }
        if !connected {
            let outcome = self.lock_vault(false);
            self.reset_pending_accounts(&outcome.pending_accounts).await;
        }
        self.emit("usb");
    }

    /// Reset session metadata for accounts whose pending authentication was cancelled by a lock,
    /// emergency lock, USB removal or workspace wipe.
    pub async fn reset_pending_accounts(&self, account_ids: &[String]) {
        if account_ids.is_empty() {
            return;
        }
        let now = now_ms();
        for account_id in account_ids {
            let _ = sqlx::query(
                "UPDATE session_metadata SET availability = 'unknown', updated_at = ? WHERE account_id = ? AND availability = 'pending'",
            )
            .bind(now)
            .bind(account_id)
            .execute(&self.pool)
            .await;
        }
        self.emit("sessions");
    }

    /// Lock the Vault, zeroize the key, clear pending auth/clipboard state, terminate dedicated
    /// browsers and remove all decrypted workspaces. The returned pending account ids should be
    /// passed to [`Self::reset_pending_accounts`] in async contexts.
    pub fn lock_vault(&self, emergency: bool) -> LockOutcome {
        self.vault.lock();
        if emergency {
            self.emergency_locked.store(true, Ordering::SeqCst);
        }
        let pending_accounts = self.take_pending_accounts();
        self.clear_sensitive_runtime();
        let wipe_ok = self.clear_all_workspaces();
        self.emit("vault");
        LockOutcome {
            wipe_ok,
            pending_accounts,
        }
    }

    /// Async wrapper used by commands: locks and resets pending session metadata.
    pub async fn lock_vault_and_reset(&self, emergency: bool) -> LockOutcome {
        let outcome = self.lock_vault(emergency);
        self.reset_pending_accounts(&outcome.pending_accounts).await;
        outcome
    }

    pub fn emit(&self, domain: &str) {
        if let Some(handle) = self.app_handle.get() {
            let _ = handle.emit("state-changed", StateChangedPayload { domain });
        }
    }
}
