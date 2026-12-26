pub mod account_manager;
pub mod authentication_manager;
pub mod browser;
pub mod commands;
pub mod credential_manager;
pub mod db;
pub mod domain_validator;
pub mod error;
pub mod models;
pub mod session_store;
pub mod state;
pub mod usb;
pub mod vault_integration;
pub mod website_registry;
pub mod website_validator;

#[cfg(test)]
pub mod test_support;

#[cfg(test)]
mod feature_tests;

use state::AppState;
use std::path::PathBuf;
use std::sync::atomic::Ordering;
use tauri::Manager;

/// Data directory resolution (portable first):
/// 1. `USBKEY_DATA_DIR` override,
/// 2. `usbkey-data` next to the executable (USB key / portable deployment),
/// 3. OS application data directory.
fn resolve_data_dir(app: &tauri::App) -> PathBuf {
    if let Some(explicit) = std::env::var_os("USBKEY_DATA_DIR") {
        if !explicit.is_empty() {
            return PathBuf::from(explicit);
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let portable = dir.join("usbkey-data");
            if std::fs::create_dir_all(&portable).is_ok() {
                return portable;
            }
        }
    }
    app.path()
        .app_local_data_dir()
        .unwrap_or_else(|_| PathBuf::from("usbkey-data"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let data_dir = resolve_data_dir(app);
            let state =
                tauri::async_runtime::block_on(AppState::initialize(data_dir)).map_err(|e| {
                    Box::new(std::io::Error::other(e.message)) as Box<dyn std::error::Error>
                })?;
            let _ = state.app_handle.set(app.handle().clone());

            let usb_root = usb::monitor_root(&state.data_dir);
            if usb_root.is_some() {
                state.usb_monitored.store(true, Ordering::SeqCst);
            }

            app.manage(state);

            if let Some(root) = usb_root {
                let handle = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    loop {
                        tokio::time::sleep(std::time::Duration::from_secs(2)).await;
                        let connected = usb::is_volume_available(&root);
                        let state = handle.state::<AppState>();
                        state.set_usb_connected(connected).await;
                    }
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::inspect_website_url,
            commands::validate_website,
            commands::create_website,
            commands::update_website,
            commands::delete_website,
            commands::get_website,
            commands::list_websites,
            commands::create_account,
            commands::update_account,
            commands::remove_account,
            commands::get_session_status,
            commands::mark_session_unavailable,
            commands::launch_website,
            commands::begin_website_authentication,
            commands::save_authenticated_profile,
            commands::vault_status,
            commands::vault_initialize,
            commands::vault_unlock,
            commands::vault_lock,
            commands::emergency_lock,
            commands::usb_status,
            commands::browser_info,
            commands::app_status,
            commands::copy_credential_to_clipboard,
            commands::clear_temporary_workspaces,
        ])
        .build(tauri::generate_context!())
        .expect("error while building USB KEY")
        .run(|app_handle, event| {
            if let tauri::RunEvent::Exit = event {
                let state = app_handle.state::<AppState>();
                // Always zeroize the Vault key, drop pending authentication and clear any
                // clipboard secret USB KEY copied. Workspaces for websites with
                // `clear_workspace_on_exit` (default on) are removed; startup sweeps the rest.
                state.vault.lock();
                state.clear_pending_auth();
                state.clear_sensitive_runtime();
                tauri::async_runtime::block_on(async {
                    authentication_manager::cleanup_workspaces_on_exit(&state).await;
                    let _ = sqlx::query("PRAGMA wal_checkpoint(TRUNCATE)")
                        .execute(&state.pool)
                        .await;
                });
            }
        });
}
