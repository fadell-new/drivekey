//! Dedicated-browser authentication flow and encrypted browser profile persistence.
//!
//! Flow:
//! 1. `begin_website_authentication` / `launch_website` starts the dedicated browser (bundled
//!    Firefox Portable when present, otherwise a Chromium-based fallback) with a per-account
//!    profile workspace under the OS temp directory and opens the site.
//! 2. The user signs in directly with the provider in that browser window. USB KEY never sees
//!    passwords, cookies or MFA codes and never bypasses MFA or device trust.
//! 3. After the user signs in and closes the browser window, `save_authenticated_profile` archives
//!    the workspace (skipping caches) and seals it with AES-256-GCM into `vault_blobs`.
//! 4. Later launches materialize the sealed profile into the workspace so the site can be reused
//!    on this or another compatible computer. Firefox keeps its cookie store inside the profile;
//!    provider session rules still apply.

use crate::account_manager::load_account_record;
use crate::browser::{browser_kind_for, BrowserKind};
use crate::error::{usb_disconnected_error, wipe_failed_error, AppError, AppResult};
use crate::models::{
    now_ms, AccountIdInput, AuthSessionView, AuthenticationType, ClearWorkspacesResult,
    LaunchResult, LaunchWebsiteInput, SessionStatusView,
};
use crate::session_store::{get_session_status, mark_pending, touch_last_checked};
use crate::state::AppState;
use crate::vault_integration::vault_locked_error;
use sqlx::Row;
use std::collections::HashSet;
use std::path::{Component, Path};
use zeroize::Zeroizing;

pub const PROFILE_ARCHIVE_MAGIC: &[u8; 9] = b"USBKPROF1";
const PROFILE_ARCHIVE_HEADER_LEN: usize = 13;
pub const MAX_PROFILE_FILES: usize = 20_000;
pub const MAX_PROFILE_BYTES: u64 = 512 * 1024 * 1024;
pub const MAX_ARCHIVE_PATH_LEN: usize = 2048;

/// Browser cache / transient directories that are never needed to restore a signed-in profile.
const SKIP_DIR_NAMES: &[&str] = &[
    "Cache",
    "Code Cache",
    "GPUCache",
    "ShaderCache",
    "GrShaderCache",
    "GraphiteDawnCache",
    "DawnCache",
    "DawnGraphiteCache",
    "DawnWebGPUCache",
    "Crashpad",
    "BrowserMetrics",
    "component_crx_cache",
    "extensions_crx_cache",
    "Safe Browsing",
    "Subresource Filter",
    "cache2",
    "startupCache",
    "crashes",
    "minidumps",
    "saved-telemetry-pings",
    "shader-cache",
    "thumbnails",
];

/// Nested transient lock artifacts skipped while walking (root lock markers are stronger).
const SKIP_FILE_NAMES: &[&str] = &[
    "SingletonLock",
    "SingletonCookie",
    "SingletonSocket",
    "lockfile",
    "LOCK",
    "LOCK.old",
    "parent.lock",
    ".parentlock",
    "lock",
];

/// Root-level lock markers created while a Chromium-based or Firefox profile is open. If any is
/// present the browser is still using the workspace and saving must be refused rather than
/// producing a half-consistent archive.
const ROOT_LOCK_MARKERS: &[&str] = &[
    "lockfile",
    "SingletonLock",
    "SingletonCookie",
    "SingletonSocket",
    "parent.lock",
    ".parentlock",
    "lock",
];

pub fn profile_aad(website_id: &str, account_id: &str, domain: &str) -> Vec<u8> {
    format!("usbkey:v1:profile:{website_id}:{account_id}:{domain}").into_bytes()
}

fn browser_unavailable_error() -> AppError {
    AppError::new(
        "browser_unavailable",
        "No dedicated browser was found. Set up Firefox Portable next to usb-key.exe, install Edge/Chrome/Brave/Chromium, or set USBKEY_BROWSER_PATH.",
    )
}

fn unsupported_auth_error(auth: AuthenticationType) -> AppError {
    let message = match auth {
        AuthenticationType::CredentialManager => {
            "Credential Manager accounts use the credential entry / hand-off flow instead of browser-session authentication."
        }
        AuthenticationType::Passkey => {
            "Passkeys stay in your platform or hardware authenticator. USB KEY opens the dedicated browser so the provider can invoke WebAuthn, but it never performs or exports the passkey itself."
        }
        AuthenticationType::Manual => {
            "Manual accounts have no browser-session profile to authenticate or save."
        }
        AuthenticationType::BrowserSession => {
            "Browser-session authentication is not available for this account."
        }
    };
    AppError::new("unsupported_auth_type", message)
}

// ---------------------------------------------------------------------------
// Profile archive format: "USBKPROF1" | u32 count | { u16 path_len, path, u32 data_len, data }*
// ---------------------------------------------------------------------------

/// Convert a relative filesystem path to a validated forward-slash archive path.
pub fn relative_to_archive_path(rel: &Path) -> AppResult<String> {
    let mut parts = Vec::new();
    for component in rel.components() {
        match component {
            Component::Normal(os) => {
                let text = os.to_str().ok_or_else(|| {
                    AppError::new(
                        "profile_read_failed",
                        "A browser profile file name could not be read. Close the browser and try again.",
                    )
                })?;
                if text.is_empty()
                    || text == "."
                    || text == ".."
                    || text.contains('/')
                    || text.contains('\\')
                    || text.contains(':')
                    || text.contains('\0')
                {
                    return Err(AppError::new(
                        "profile_read_failed",
                        "A browser profile file name is not supported for portable storage.",
                    ));
                }
                parts.push(text.to_string());
            }
            _ => {
                return Err(AppError::new(
                    "profile_read_failed",
                    "A browser profile path is not supported for portable storage.",
                ))
            }
        }
    }
    if parts.is_empty() {
        return Err(AppError::new("profile_read_failed", "Empty profile path."));
    }
    let joined = parts.join("/");
    validate_archive_path(&joined).map_err(|_| {
        AppError::new(
            "profile_read_failed",
            "A browser profile file name is not portable and cannot be stored in the Vault.",
        )
    })?;
    Ok(joined)
}

/// Validate an archive-relative path before it is ever written to disk or accepted from a blob.
/// The unit error is intentional: callers map any rejection to their own context-specific error.
#[allow(clippy::result_unit_err)]
pub fn validate_archive_path(path: &str) -> Result<(), ()> {
    if path.is_empty()
        || path.len() > MAX_ARCHIVE_PATH_LEN
        || path.starts_with('/')
        || path.ends_with('/')
        || path.contains('\\')
        || path.contains(':')
        || path.contains('\0')
    {
        return Err(());
    }
    for segment in path.split('/') {
        if segment.is_empty() || segment == "." || segment == ".." {
            return Err(());
        }
        if segment
            .chars()
            .any(|c| c.is_control() || is_bidi_control(c))
        {
            return Err(());
        }
        // Windows reserved device names (CON, PRN, AUX, NUL, COM1-9, LPT1-9).
        let stem = segment
            .split('.')
            .next()
            .unwrap_or(segment)
            .trim()
            .to_ascii_uppercase();
        let reserved = matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
            || (stem.len() == 4
                && (stem.starts_with("COM") || stem.starts_with("LPT"))
                && stem.as_bytes()[3].is_ascii_digit());
        if reserved {
            return Err(());
        }
    }
    Ok(())
}

fn is_bidi_control(c: char) -> bool {
    matches!(
        c,
        '\u{061C}' | '\u{200E}' | '\u{200F}' | '\u{202A}'..='\u{202E}' | '\u{2066}'..='\u{2069}'
    )
}

fn encode_error() -> AppError {
    AppError::new(
        "profile_encode_failed",
        "The browser profile contains entries that cannot be stored portably in the Vault.",
    )
}

pub fn encode_archive(files: &[(String, Vec<u8>)]) -> AppResult<Vec<u8>> {
    if files.len() > MAX_PROFILE_FILES {
        return Err(AppError::new(
            "profile_too_large",
            "The browser profile exceeds the 20,000 file limit for the Vault.",
        ));
    }
    let mut seen_casefolded: HashSet<String> = HashSet::new();
    let mut out = Vec::new();
    out.extend_from_slice(PROFILE_ARCHIVE_MAGIC);
    out.extend_from_slice(&(files.len() as u32).to_le_bytes());
    for (path, data) in files {
        validate_archive_path(path).map_err(|_| encode_error())?;
        if !seen_casefolded.insert(path.to_lowercase()) {
            return Err(encode_error());
        }
        let path_bytes = path.as_bytes();
        if path_bytes.is_empty()
            || path_bytes.len() > MAX_ARCHIVE_PATH_LEN
            || data.len() > u32::MAX as usize
        {
            return Err(AppError::new(
                "profile_too_large",
                "The browser profile contains an entry that is too large to store in the Vault.",
            ));
        }
        out.extend_from_slice(&(path_bytes.len() as u16).to_le_bytes());
        out.extend_from_slice(path_bytes);
        out.extend_from_slice(&(data.len() as u32).to_le_bytes());
        out.extend_from_slice(data);
    }
    Ok(out)
}

fn archive_error() -> AppError {
    AppError::new(
        "recovery_required",
        "The saved browser profile archive is invalid or corrupted.",
    )
}

pub fn decode_archive(bytes: &[u8]) -> AppResult<Vec<(String, Vec<u8>)>> {
    if bytes.len() < PROFILE_ARCHIVE_HEADER_LEN || &bytes[..9] != PROFILE_ARCHIVE_MAGIC {
        return Err(archive_error());
    }
    let count = u32::from_le_bytes(bytes[9..13].try_into().map_err(|_| archive_error())?) as usize;
    if count > MAX_PROFILE_FILES {
        return Err(archive_error());
    }
    let mut cursor = PROFILE_ARCHIVE_HEADER_LEN;
    let mut files = Vec::with_capacity(count);
    let mut seen: HashSet<String> = HashSet::new();
    let mut seen_casefolded: HashSet<String> = HashSet::new();
    let mut total: u64 = 0;
    for _ in 0..count {
        if cursor + 2 > bytes.len() {
            return Err(archive_error());
        }
        let path_len = u16::from_le_bytes(
            bytes[cursor..cursor + 2]
                .try_into()
                .map_err(|_| archive_error())?,
        ) as usize;
        cursor += 2;
        if path_len == 0 || path_len > MAX_ARCHIVE_PATH_LEN || cursor + path_len > bytes.len() {
            return Err(archive_error());
        }
        let path = std::str::from_utf8(&bytes[cursor..cursor + path_len])
            .map_err(|_| archive_error())?
            .to_string();
        cursor += path_len;
        validate_archive_path(&path).map_err(|_| archive_error())?;
        if !seen.insert(path.clone()) || !seen_casefolded.insert(path.to_lowercase()) {
            return Err(archive_error());
        }
        if cursor + 4 > bytes.len() {
            return Err(archive_error());
        }
        let data_len = u32::from_le_bytes(
            bytes[cursor..cursor + 4]
                .try_into()
                .map_err(|_| archive_error())?,
        ) as usize;
        cursor += 4;
        if cursor + data_len > bytes.len() {
            return Err(archive_error());
        }
        total = total.saturating_add(data_len as u64);
        if total > MAX_PROFILE_BYTES {
            return Err(archive_error());
        }
        files.push((path, bytes[cursor..cursor + data_len].to_vec()));
        cursor += data_len;
    }
    if cursor != bytes.len() {
        return Err(archive_error());
    }
    Ok(files)
}

fn profile_read_error() -> AppError {
    AppError::new(
        "profile_read_failed",
        "The browser profile could not be read. Close the dedicated browser window and try again.",
    )
}

fn profile_in_use_error() -> AppError {
    AppError::new(
        "profile_in_use",
        "The dedicated browser is still open and using this profile. Close its window, then save the profile again.",
    )
}

/// Recursively collect a browser workspace into (archive_path, bytes) pairs.
pub fn collect_profile_files(root: &Path) -> AppResult<Vec<(String, Vec<u8>)>> {
    if !root.is_dir() {
        return Ok(Vec::new());
    }
    // A Chromium- or Firefox-based browser keeps a root lock marker while the profile is open.
    // Refuse to snapshot a profile that is still live so the saved archive is consistent
    // (cookies/journal files flushed).
    for marker in ROOT_LOCK_MARKERS {
        if root.join(marker).exists() {
            return Err(profile_in_use_error());
        }
    }
    let mut out: Vec<(String, Vec<u8>)> = Vec::new();
    let mut total: u64 = 0;
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        let entries = std::fs::read_dir(&dir).map_err(|_| profile_read_error())?;
        for entry in entries {
            let entry = entry.map_err(|_| profile_read_error())?;
            let path = entry.path();
            let file_type = entry.file_type().map_err(|_| profile_read_error())?;
            if file_type.is_symlink() {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            if file_type.is_dir() {
                if SKIP_DIR_NAMES
                    .iter()
                    .any(|skip| skip.eq_ignore_ascii_case(&name))
                {
                    continue;
                }
                stack.push(path);
            } else if file_type.is_file() {
                if SKIP_FILE_NAMES
                    .iter()
                    .any(|skip| skip.eq_ignore_ascii_case(&name))
                {
                    continue;
                }
                if out.len() >= MAX_PROFILE_FILES {
                    return Err(AppError::new(
                        "profile_too_large",
                        "The browser profile exceeds the 20,000 file limit for the Vault.",
                    ));
                }
                let rel = path.strip_prefix(root).map_err(|_| profile_read_error())?;
                let archive_path = relative_to_archive_path(rel)?;
                let bytes = match std::fs::read(&path) {
                    Ok(bytes) => bytes,
                    Err(e)
                        if matches!(
                            e.kind(),
                            std::io::ErrorKind::PermissionDenied
                                | std::io::ErrorKind::WouldBlock
                                | std::io::ErrorKind::ResourceBusy
                        ) =>
                    {
                        return Err(profile_in_use_error());
                    }
                    Err(_) => return Err(profile_read_error()),
                };
                total = total.saturating_add(bytes.len() as u64);
                if total > MAX_PROFILE_BYTES {
                    return Err(AppError::new(
                        "profile_too_large",
                        "The browser profile is larger than the 512 MB Vault limit.",
                    ));
                }
                out.push((archive_path, bytes));
            }
        }
    }
    out.sort_by(|a, b| a.0.cmp(&b.0));
    Ok(out)
}

/// Decode and write a profile archive into `workspace`, replacing any previous contents. Every
/// path is validated first; on any failure the workspace is removed (never left half-restored).
pub fn materialize_profile(workspace: &Path, archive: &[u8]) -> AppResult<usize> {
    let files = decode_archive(archive)?;
    if workspace.exists() {
        std::fs::remove_dir_all(workspace).map_err(|_| {
            AppError::new(
                "profile_restore_failed",
                "The dedicated browser workspace is in use or could not be replaced. Close the dedicated browser window and try again.",
            )
        })?;
    }
    let result = (|| -> AppResult<usize> {
        std::fs::create_dir_all(workspace).map_err(|_| {
            AppError::new(
                "profile_restore_failed",
                "The dedicated browser workspace could not be prepared.",
            )
        })?;
        for (rel, data) in &files {
            let mut target = workspace.to_path_buf();
            for segment in rel.split('/') {
                target.push(segment);
            }
            if let Some(parent) = target.parent() {
                std::fs::create_dir_all(parent).map_err(|_| {
                    AppError::new(
                        "profile_restore_failed",
                        "The dedicated browser workspace could not be prepared.",
                    )
                })?;
            }
            std::fs::write(&target, data).map_err(|_| {
                AppError::new(
                    "profile_restore_failed",
                    "The saved browser profile could not be written to the workspace.",
                )
            })?;
        }
        Ok(files.len())
    })();
    if result.is_err() {
        let _ = std::fs::remove_dir_all(workspace);
    }
    result
}

async fn load_profile_blob(
    state: &AppState,
    account_id: &str,
) -> AppResult<Option<(Vec<u8>, Vec<u8>)>> {
    let row = sqlx::query(
        "SELECT nonce, ciphertext FROM vault_blobs WHERE account_id = ? AND kind = 'browser_profile'",
    )
    .bind(account_id)
    .fetch_optional(&state.pool)
    .await
    .map_err(AppError::db)?;
    match row {
        Some(row) => Ok(Some((
            row.try_get("nonce").map_err(AppError::db)?,
            row.try_get("ciphertext").map_err(AppError::db)?,
        ))),
        None => Ok(None),
    }
}

/// Ensure a workspace exists, reusing a non-empty workspace from the current app run.
fn ensure_workspace_dir(workspace: &Path) -> AppResult<()> {
    let empty = !workspace.exists()
        || std::fs::read_dir(workspace)
            .map(|mut it| it.next().is_none())
            .unwrap_or(true);
    if empty {
        let _ = std::fs::remove_dir_all(workspace);
        std::fs::create_dir_all(workspace).map_err(|_| {
            AppError::new(
                "workspace_error",
                "The dedicated browser workspace could not be prepared.",
            )
        })?;
    }
    Ok(())
}

/// Replace a workspace with a brand-new empty directory (used for fresh authentication so stale
/// plaintext profile data is never mixed into a new sign-in).
fn reset_workspace_dir(workspace: &Path) -> AppResult<()> {
    if workspace.exists() {
        std::fs::remove_dir_all(workspace).map_err(|_| {
            AppError::new(
                "workspace_error",
                "The dedicated browser workspace could not be reset. Close any open USB KEY browser window and try again.",
            )
        })?;
    }
    std::fs::create_dir_all(workspace).map_err(|_| {
        AppError::new(
            "workspace_error",
            "The dedicated browser workspace could not be prepared.",
        )
    })
}

/// Identify which browser family produced a saved profile archive from the marker files the
/// browsers themselves create. Ambiguous or unmarked workspaces return `None` and are treated as
/// incompatible rather than silently restored into the wrong browser.
pub fn detect_profile_browser(workspace: &Path) -> Option<BrowserKind> {
    let is_file = |name: &str| workspace.join(name).is_file();
    let firefox = is_file("cookies.sqlite") || is_file("prefs.js") || is_file("key4.db");
    let chromium = is_file("Local State") || workspace.join("Default").is_dir();
    match (firefox, chromium) {
        (true, false) => Some(BrowserKind::Firefox),
        (false, true) => Some(BrowserKind::Chromium),
        _ => None,
    }
}

async fn open_profile_into_workspace(
    state: &AppState,
    workspace: &Path,
    website_id: &str,
    account_id: &str,
    domain: &str,
    blob: (Vec<u8>, Vec<u8>),
    browser_kind: BrowserKind,
) -> AppResult<()> {
    let aad = profile_aad(website_id, account_id, domain);
    let archive = state.vault.open(&blob.0, &blob.1, &aad)?;
    materialize_profile(workspace, &archive)?;
    if detect_profile_browser(workspace) != Some(browser_kind) {
        let _ = std::fs::remove_dir_all(workspace);
        return Err(AppError::new(
            "recovery_required",
            "The saved browser profile was created by a different browser. Re-authenticate to create a fresh profile in the dedicated browser.",
        ));
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Public service operations
// ---------------------------------------------------------------------------

pub async fn launch_website(
    state: &AppState,
    input: LaunchWebsiteInput,
) -> AppResult<LaunchResult> {
    if !state.usb_connected() {
        return Err(usb_disconnected_error());
    }
    let record = load_account_record(&state.pool, &input.account_id).await?;
    let blob = load_profile_blob(state, &record.account_id).await?;
    let has_saved_profile = blob.is_some() && record.profile_id.is_some();
    let restore_profile = has_saved_profile && record.settings.session_persistence;
    let is_browser_session = record.authentication_type == AuthenticationType::BrowserSession;

    if record.settings.require_unlock && !state.vault.is_unlocked() {
        return Err(vault_locked_error());
    }
    if restore_profile && !state.vault.is_unlocked() {
        return Err(vault_locked_error());
    }
    let info = state.browser.detect();
    if !info.available {
        return Err(browser_unavailable_error());
    }
    let kind = browser_kind_for(&info);

    let workspace = state.workspace_path(&record.account_id)?;
    let mode = if restore_profile {
        let (nonce, ciphertext) = blob.expect("checked above");
        open_profile_into_workspace(
            state,
            &workspace,
            &record.website_id,
            &record.account_id,
            &record.domain,
            (nonce, ciphertext),
            kind,
        )
        .await?;
        "savedProfile"
    } else {
        ensure_workspace_dir(&workspace)?;
        "freshSession"
    };

    let pid = state
        .browser
        .launch(&record.website_url, &workspace)
        .map_err(|message| AppError::new("launch_failed", message))?;
    state.register_browser(pid);

    let now = now_ms();
    touch_last_checked(&state.pool, &record.account_id, now).await?;
    if is_browser_session {
        state.register_pending_auth(&record.account_id);
        if let Err(err) = mark_pending(&state.pool, &record.account_id, now).await {
            state.clear_pending_auth_for(&record.account_id);
            return Err(err);
        }
    }
    state.emit("sessions");
    Ok(LaunchResult {
        launched: true,
        account_id: record.account_id,
        mode: mode.to_string(),
        browser_name: info.name,
    })
}

pub async fn begin_website_authentication(
    state: &AppState,
    input: AccountIdInput,
) -> AppResult<AuthSessionView> {
    if !state.usb_connected() {
        return Err(usb_disconnected_error());
    }
    let record = load_account_record(&state.pool, &input.account_id).await?;
    if record.authentication_type != AuthenticationType::BrowserSession {
        return Err(unsupported_auth_error(record.authentication_type));
    }
    if !state.vault.is_unlocked() {
        return Err(vault_locked_error());
    }
    let info = state.browser.detect();
    if !info.available {
        return Err(browser_unavailable_error());
    }
    let kind = browser_kind_for(&info);

    let workspace = state.workspace_path(&record.account_id)?;
    let has_pending = state.has_pending_auth(&record.account_id);
    let blob = load_profile_blob(state, &record.account_id).await?;
    let mut restored = false;
    if record.settings.session_persistence && record.profile_id.is_some() {
        if let Some((nonce, ciphertext)) = blob {
            restored = true;
            match open_profile_into_workspace(
                state,
                &workspace,
                &record.website_id,
                &record.account_id,
                &record.domain,
                (nonce, ciphertext),
                kind,
            )
            .await
            {
                Ok(()) => {}
                // A saved profile that cannot be decrypted (corrupted, tampered or bound to
                // other data) is discarded so the user can re-authenticate into a fresh
                // workspace.
                Err(err) if err.code == "recovery_required" => {
                    let _ = std::fs::remove_dir_all(&workspace);
                    discard_unreadable_profile(state, &record.website_id, &record.account_id)
                        .await?;
                    reset_workspace_dir(&workspace)?;
                }
                Err(err) => return Err(err),
            }
        }
    }
    if !restored {
        if has_pending {
            // Re-opening the same active authentication keeps its workspace.
            ensure_workspace_dir(&workspace)?;
        } else {
            // A fresh authentication never reuses stale plaintext profile data.
            reset_workspace_dir(&workspace)?;
        }
    }

    let pid = state
        .browser
        .launch(&record.website_url, &workspace)
        .map_err(|message| AppError::new("launch_failed", message))?;
    state.register_browser(pid);

    let pending = state.register_pending_auth(&record.account_id);
    if let Err(err) = mark_pending(&state.pool, &record.account_id, now_ms()).await {
        state.clear_pending_auth_for(&record.account_id);
        return Err(err);
    }
    state.emit("sessions");
    Ok(AuthSessionView {
        session_id: pending.session_id,
        account_id: record.account_id,
        status: "pending".to_string(),
        started_at: pending.started_at,
    })
}

/// Remove an unreadable sealed profile and mark the session unavailable so the user can
/// re-authenticate. Called only from the explicit re-authentication flow.
async fn discard_unreadable_profile(
    state: &AppState,
    website_id: &str,
    account_id: &str,
) -> AppResult<()> {
    let now = now_ms();
    let mut tx = state.pool.begin().await.map_err(AppError::db)?;
    sqlx::query("DELETE FROM vault_blobs WHERE account_id = ? AND kind = 'browser_profile'")
        .bind(account_id)
        .execute(&mut *tx)
        .await
        .map_err(AppError::db)?;
    sqlx::query("UPDATE accounts SET profile_id = NULL, updated_at = ? WHERE id = ?")
        .bind(now)
        .bind(account_id)
        .execute(&mut *tx)
        .await
        .map_err(AppError::db)?;
    sqlx::query(
        "UPDATE session_metadata SET profile_id = NULL, availability = 'unavailable', last_checked_at = ?, updated_at = ? WHERE account_id = ?",
    )
    .bind(now)
    .bind(now)
    .bind(account_id)
    .execute(&mut *tx)
    .await
    .map_err(AppError::db)?;
    sqlx::query("UPDATE websites SET updated_at = ? WHERE id = ?")
        .bind(now)
        .bind(website_id)
        .execute(&mut *tx)
        .await
        .map_err(AppError::db)?;
    tx.commit().await.map_err(AppError::db)?;
    state.emit("sessions");
    state.emit("websites");
    Ok(())
}

pub async fn save_authenticated_profile(
    state: &AppState,
    input: AccountIdInput,
) -> AppResult<SessionStatusView> {
    if !state.usb_connected() {
        return Err(usb_disconnected_error());
    }
    let record = load_account_record(&state.pool, &input.account_id).await?;
    if record.authentication_type != AuthenticationType::BrowserSession {
        return Err(unsupported_auth_error(record.authentication_type));
    }
    if !record.settings.session_persistence {
        return Err(AppError::new(
            "session_persistence_disabled",
            "Session persistence is disabled for this website. Enable it in the website's session settings before saving a profile.",
        ));
    }
    if !state.vault.is_unlocked() {
        return Err(vault_locked_error());
    }
    if !state.has_pending_auth(&record.account_id) {
        return Err(AppError::new(
            "authentication_required",
            "Start authentication in the dedicated browser first, then close the browser window and save the profile.",
        ));
    }

    let workspace = state.workspace_path(&record.account_id)?;
    // Collect before sealing: verifies root lock markers are gone (browser closed) and builds a
    // consistent archive. Errors leave the pending authentication and availability untouched.
    let files = collect_profile_files(&workspace)?;
    if files.is_empty() {
        return Err(AppError::new(
            "profile_empty",
            "The dedicated browser workspace has no profile data yet. Sign in first, close the browser window, then save again.",
        ));
    }
    let archive = Zeroizing::new(encode_archive(&files)?);
    let aad = profile_aad(&record.website_id, &record.account_id, &record.domain);
    let sealed = state.vault.seal(&archive, &aad)?;
    let profile_id = record
        .profile_id
        .clone()
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    let size_bytes = archive.len() as i64;
    let now = now_ms();

    let mut tx = state.pool.begin().await.map_err(AppError::db)?;
    sqlx::query(
        "INSERT INTO vault_blobs (id, website_id, account_id, kind, nonce, ciphertext, size_bytes, created_at, updated_at) \
         VALUES (?, ?, ?, 'browser_profile', ?, ?, ?, ?, ?) \
         ON CONFLICT(account_id, kind) DO UPDATE SET \
            nonce = excluded.nonce, ciphertext = excluded.ciphertext, \
            size_bytes = excluded.size_bytes, updated_at = excluded.updated_at",
    )
    .bind(uuid::Uuid::new_v4().to_string())
    .bind(&record.website_id)
    .bind(&record.account_id)
    .bind(&sealed.nonce)
    .bind(&sealed.ciphertext)
    .bind(size_bytes)
    .bind(now)
    .bind(now)
    .execute(&mut *tx)
    .await
    .map_err(AppError::db)?;
    sqlx::query("UPDATE accounts SET profile_id = ?, updated_at = ? WHERE id = ?")
        .bind(&profile_id)
        .bind(now)
        .bind(&record.account_id)
        .execute(&mut *tx)
        .await
        .map_err(AppError::db)?;
    sqlx::query(
        "UPDATE session_metadata SET profile_id = ?, availability = 'available', last_authenticated_at = ?, last_checked_at = ?, updated_at = ? WHERE account_id = ?",
    )
    .bind(&profile_id)
    .bind(now)
    .bind(now)
    .bind(now)
    .bind(&record.account_id)
    .execute(&mut *tx)
    .await
    .map_err(AppError::db)?;
    sqlx::query("UPDATE websites SET updated_at = ? WHERE id = ?")
        .bind(now)
        .bind(&record.website_id)
        .execute(&mut *tx)
        .await
        .map_err(AppError::db)?;
    tx.commit().await.map_err(AppError::db)?;

    state.clear_pending_auth_for(&record.account_id);
    state.emit("sessions");
    state.emit("websites");
    get_session_status(&state.pool, &record.account_id).await
}

/// Terminate dedicated browsers, remove every decrypted browser workspace and clear pending
/// authentication state. Fails explicitly (never reports success) if files remain.
pub async fn clear_temporary_workspaces(state: &AppState) -> AppResult<ClearWorkspacesResult> {
    let mut cleared = 0usize;
    if let Ok(entries) = std::fs::read_dir(&state.workspaces_dir) {
        cleared = entries
            .flatten()
            .filter(|entry| entry.path().is_dir())
            .count();
    }
    let pending = state.take_pending_accounts();
    state.clear_sensitive_runtime();
    let ok = state.clear_all_workspaces();
    state.reset_pending_accounts(&pending).await;
    if !ok {
        return Err(wipe_failed_error());
    }
    state.emit("sessions");
    Ok(ClearWorkspacesResult { cleared })
}

/// On application exit, remove workspaces for accounts whose website opted into
/// `clear_workspace_on_exit`. Locking the Vault (key zeroization) happens in the exit handler.
pub async fn cleanup_workspaces_on_exit(state: &AppState) {
    let rows = sqlx::query(
        "SELECT a.id FROM accounts a JOIN website_settings ws ON ws.website_id = a.website_id WHERE ws.clear_workspace_on_exit = 1",
    )
    .fetch_all(&state.pool)
    .await;
    if let Ok(rows) = rows {
        for row in rows {
            if let Ok(account_id) = row.try_get::<String, _>("id") {
                state.clear_account_workspace(&account_id);
            }
        }
    }
}

/// Normal application exit cleanup: terminate tracked dedicated browser processes first so their
/// profile handles are released, remove workspaces whose website opted into
/// `clear_workspace_on_exit`, then checkpoint the SQLite WAL. The caller zeroizes the Vault key.
pub async fn cleanup_on_exit(state: &AppState) {
    state.kill_browsers();
    cleanup_workspaces_on_exit(state).await;
    let _ = sqlx::query("PRAGMA wal_checkpoint(TRUNCATE)")
        .execute(&state.pool)
        .await;
}
