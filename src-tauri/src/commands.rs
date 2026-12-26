//! Thin typed Tauri command wrappers. All validation and authorization happens in the service
//! modules; commands only translate inputs/outputs. No command ever returns plaintext secrets.

use crate::error::{usb_disconnected_error, wipe_failed_error, AppError, AppResult};
use crate::models::{
    AccountIdInput, AccountView, AppStatusView, AuthSessionView, BrowserInfo,
    ClearWorkspacesResult, CopyCredentialInput, CopyCredentialResult, CreateAccountInput,
    CreateWebsiteInput, DeleteResult, InspectUrlInput, LaunchResult, LaunchWebsiteInput,
    SessionStatusView, UpdateAccountInput, UpdateWebsiteInput, UrlInspection, UsbStatusView,
    ValidationReport, VaultPasswordInput, VaultStatusView, WebsiteDetail, WebsiteDraftInput,
    WebsiteIdInput,
};
use crate::state::AppState;
use std::sync::atomic::Ordering;
use tauri::State;

#[tauri::command]
pub async fn inspect_website_url(input: InspectUrlInput) -> AppResult<UrlInspection> {
    crate::website_validator::inspect_url(&input.url, input.allow_http)
        .map_err(|e| AppError::new(e.as_str(), e.message()).with_field("url"))
}

#[tauri::command]
pub async fn validate_website(
    state: State<'_, AppState>,
    input: WebsiteDraftInput,
) -> AppResult<ValidationReport> {
    crate::website_registry::validate_website(&state, input).await
}

#[tauri::command]
pub async fn create_website(
    state: State<'_, AppState>,
    input: CreateWebsiteInput,
) -> AppResult<WebsiteDetail> {
    crate::website_registry::create_website(&state, input).await
}

#[tauri::command]
pub async fn update_website(
    state: State<'_, AppState>,
    input: UpdateWebsiteInput,
) -> AppResult<WebsiteDetail> {
    crate::website_registry::update_website(&state, input).await
}

#[tauri::command]
pub async fn delete_website(
    state: State<'_, AppState>,
    input: WebsiteIdInput,
) -> AppResult<DeleteResult> {
    crate::website_registry::delete_website(&state, &input.website_id).await
}

#[tauri::command]
pub async fn get_website(
    state: State<'_, AppState>,
    input: WebsiteIdInput,
) -> AppResult<WebsiteDetail> {
    crate::website_registry::get_website(&state, &input.website_id).await
}

#[tauri::command]
pub async fn list_websites(state: State<'_, AppState>) -> AppResult<Vec<WebsiteDetail>> {
    crate::website_registry::list_websites(&state).await
}

#[tauri::command]
pub async fn create_account(
    state: State<'_, AppState>,
    input: CreateAccountInput,
) -> AppResult<AccountView> {
    crate::account_manager::create_account(&state, input).await
}

#[tauri::command]
pub async fn update_account(
    state: State<'_, AppState>,
    input: UpdateAccountInput,
) -> AppResult<AccountView> {
    crate::account_manager::update_account(&state, input).await
}

#[tauri::command]
pub async fn remove_account(
    state: State<'_, AppState>,
    input: AccountIdInput,
) -> AppResult<DeleteResult> {
    crate::account_manager::remove_account(&state, &input.account_id).await
}

#[tauri::command]
pub async fn get_session_status(
    state: State<'_, AppState>,
    input: AccountIdInput,
) -> AppResult<SessionStatusView> {
    crate::session_store::get_session_status(&state.pool, &input.account_id).await
}

#[tauri::command]
pub async fn mark_session_unavailable(
    state: State<'_, AppState>,
    input: AccountIdInput,
) -> AppResult<SessionStatusView> {
    crate::session_store::mark_session_unavailable(&state, &input.account_id).await
}

#[tauri::command]
pub async fn launch_website(
    state: State<'_, AppState>,
    input: LaunchWebsiteInput,
) -> AppResult<LaunchResult> {
    crate::authentication_manager::launch_website(&state, input).await
}

#[tauri::command]
pub async fn begin_website_authentication(
    state: State<'_, AppState>,
    input: AccountIdInput,
) -> AppResult<AuthSessionView> {
    crate::authentication_manager::begin_website_authentication(&state, input).await
}

#[tauri::command]
pub async fn save_authenticated_profile(
    state: State<'_, AppState>,
    input: AccountIdInput,
) -> AppResult<SessionStatusView> {
    crate::authentication_manager::save_authenticated_profile(&state, input).await
}

#[tauri::command]
pub async fn vault_status(state: State<'_, AppState>) -> AppResult<VaultStatusView> {
    state
        .vault
        .status(&state.pool, state.emergency_locked.load(Ordering::SeqCst))
        .await
}

#[tauri::command]
pub async fn vault_initialize(
    state: State<'_, AppState>,
    input: VaultPasswordInput,
) -> AppResult<VaultStatusView> {
    if !state.usb_connected() {
        return Err(usb_disconnected_error());
    }
    state
        .vault
        .initialize(&state.pool, &input.password, state.vault_params)
        .await?;
    // If the USB key disappeared while Argon2 was running, do not leave an unlocked key in RAM.
    if !state.usb_connected() {
        state.vault.lock();
        return Err(usb_disconnected_error());
    }
    state.emergency_locked.store(false, Ordering::SeqCst);
    state.emit("vault");
    state
        .vault
        .status(&state.pool, state.emergency_locked.load(Ordering::SeqCst))
        .await
}

#[tauri::command]
pub async fn vault_unlock(
    state: State<'_, AppState>,
    input: VaultPasswordInput,
) -> AppResult<VaultStatusView> {
    if !state.usb_connected() {
        return Err(usb_disconnected_error());
    }
    state.vault.unlock(&state.pool, &input.password).await?;
    // USB removal during key derivation must win: zeroize and fail explicitly.
    if !state.usb_connected() {
        state.vault.lock();
        return Err(usb_disconnected_error());
    }
    state.emergency_locked.store(false, Ordering::SeqCst);
    state.emit("vault");
    state
        .vault
        .status(&state.pool, state.emergency_locked.load(Ordering::SeqCst))
        .await
}

#[tauri::command]
pub async fn vault_lock(state: State<'_, AppState>) -> AppResult<VaultStatusView> {
    let outcome = state.lock_vault_and_reset(false).await;
    if !outcome.wipe_ok {
        return Err(wipe_failed_error());
    }
    state
        .vault
        .status(&state.pool, state.emergency_locked.load(Ordering::SeqCst))
        .await
}

#[tauri::command]
pub async fn emergency_lock(state: State<'_, AppState>) -> AppResult<VaultStatusView> {
    let outcome = state.lock_vault_and_reset(true).await;
    if !outcome.wipe_ok {
        return Err(wipe_failed_error());
    }
    state
        .vault
        .status(&state.pool, state.emergency_locked.load(Ordering::SeqCst))
        .await
}

#[tauri::command]
pub async fn usb_status(state: State<'_, AppState>) -> AppResult<UsbStatusView> {
    Ok(UsbStatusView {
        connected: state.usb_connected(),
        emergency_locked: state.emergency_locked.load(Ordering::SeqCst),
        monitored: state.usb_monitored.load(Ordering::SeqCst),
    })
}

#[tauri::command]
pub async fn browser_info(state: State<'_, AppState>) -> AppResult<BrowserInfo> {
    Ok(state.browser.detect())
}

#[tauri::command]
pub async fn app_status(state: State<'_, AppState>) -> AppResult<AppStatusView> {
    let vault = state
        .vault
        .status(&state.pool, state.emergency_locked.load(Ordering::SeqCst))
        .await?;
    Ok(AppStatusView {
        vault,
        usb: UsbStatusView {
            connected: state.usb_connected(),
            emergency_locked: state.emergency_locked.load(Ordering::SeqCst),
            monitored: state.usb_monitored.load(Ordering::SeqCst),
        },
        browser: state.browser.detect(),
    })
}

#[tauri::command]
pub async fn copy_credential_to_clipboard(
    state: State<'_, AppState>,
    input: CopyCredentialInput,
) -> AppResult<CopyCredentialResult> {
    crate::credential_manager::copy_credential_to_clipboard(&state, input).await
}

#[tauri::command]
pub async fn clear_temporary_workspaces(
    state: State<'_, AppState>,
) -> AppResult<ClearWorkspacesResult> {
    crate::authentication_manager::clear_temporary_workspaces(&state).await
}
