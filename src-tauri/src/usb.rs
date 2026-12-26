//! USB volume availability monitoring. The data directory normally lives on the USB key; if the
//! volume disappears, the app locks the Vault, clears pending authentication and removes all
//! decrypted browser workspaces.

use std::path::{Path, PathBuf};

/// Determine the volume root that must stay present for the data directory to be usable.
/// `USBKEY_USB_ROOT` overrides detection (recommended on Linux/macOS, and for tests).
pub fn monitor_root(data_dir: &Path) -> Option<PathBuf> {
    if let Some(explicit) = std::env::var_os("USBKEY_USB_ROOT") {
        if !explicit.is_empty() {
            return Some(PathBuf::from(explicit));
        }
    }
    #[cfg(target_os = "windows")]
    {
        use std::path::Component;
        let root = match data_dir.components().next() {
            Some(Component::Prefix(prefix)) => {
                let text = prefix.as_os_str().to_string_lossy().to_string();
                PathBuf::from(format!("{text}\\"))
            }
            _ => return None,
        };
        // A portable USB build lives on a non-system drive (e.g. E:\). An installed/local build
        // on the fixed system drive is not treated as USB-monitored, so the UI never claims
        // disconnect protection it cannot provide.
        let system_drive = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".to_string());
        let is_system_root = root
            .as_os_str()
            .to_string_lossy()
            .trim_end_matches('\\')
            .eq_ignore_ascii_case(&system_drive);
        if is_system_root {
            None
        } else {
            Some(root)
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = data_dir;
        None
    }
}

pub fn is_volume_available(root: &Path) -> bool {
    root.exists()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn existing_root_is_available_and_missing_root_is_not() {
        let dir = tempfile::tempdir().unwrap();
        assert!(is_volume_available(dir.path()));
        assert!(!is_volume_available(&dir.path().join("does-not-exist")));
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn windows_drive_root_can_be_resolved_for_a_data_dir() {
        let root = monitor_root(Path::new("E:\\DATA")).unwrap();
        assert_eq!(root, PathBuf::from("E:\\"));
    }
}
