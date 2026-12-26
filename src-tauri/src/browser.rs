//! Dedicated browser launcher: starts a Chromium-based browser with a per-account
//! `--user-data-dir` workspace so the website session lives in its own profile, never in the
//! user's everyday browser. No cookies are extracted from other browsers.

use crate::models::BrowserInfo;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

pub trait BrowserLauncher: Send + Sync {
    fn detect(&self) -> BrowserInfo;
    /// Launch `url` in an app window using `user_data_dir` as the dedicated profile.
    /// Returns the spawned process id. Must return an explicit error when unavailable.
    fn launch(&self, url: &str, user_data_dir: &Path) -> Result<u32, String>;
    /// Best-effort termination of a dedicated browser process previously returned by `launch`.
    fn terminate(&self, pid: u32);
}

pub struct SystemBrowserLauncher;

fn candidate_paths() -> Vec<PathBuf> {
    if let Some(override_path) = std::env::var_os("USBKEY_BROWSER_PATH") {
        return vec![PathBuf::from(override_path)];
    }
    let mut out = Vec::new();
    #[cfg(target_os = "windows")]
    {
        for base in ["ProgramFiles", "ProgramFiles(x86)", "LocalAppData"] {
            if let Some(root) = std::env::var_os(base) {
                let root = PathBuf::from(root);
                out.push(root.join("Microsoft/Edge/Application/msedge.exe"));
                out.push(root.join("Google/Chrome/Application/chrome.exe"));
                out.push(root.join("BraveSoftware/Brave-Browser/Application/brave.exe"));
                out.push(root.join("Chromium/Application/chrome.exe"));
            }
        }
    }
    #[cfg(target_os = "macos")]
    {
        out.push(PathBuf::from(
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        ));
        out.push(PathBuf::from(
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        ));
        out.push(PathBuf::from(
            "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
        ));
        out.push(PathBuf::from(
            "/Applications/Chromium.app/Contents/MacOS/Chromium",
        ));
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        if let Some(path_var) = std::env::var_os("PATH") {
            for dir in std::env::split_paths(&path_var) {
                for name in [
                    "google-chrome",
                    "chromium",
                    "chromium-browser",
                    "microsoft-edge",
                    "brave-browser",
                ] {
                    out.push(dir.join(name));
                }
            }
        }
    }
    out
}

fn friendly_name(path: &Path) -> String {
    let file = path
        .file_name()
        .map(|n| n.to_string_lossy().to_ascii_lowercase())
        .unwrap_or_default();
    if file.contains("msedge") || file.contains("microsoft-edge") {
        "Microsoft Edge".to_string()
    } else if file.contains("brave") {
        "Brave".to_string()
    } else if file.contains("chromium") {
        "Chromium".to_string()
    } else if file.contains("chrome") {
        "Google Chrome".to_string()
    } else {
        "Dedicated browser".to_string()
    }
}

pub fn find_browser() -> Option<(String, PathBuf)> {
    candidate_paths()
        .into_iter()
        .find(|p| p.is_file())
        .map(|p| (friendly_name(&p), p))
}

/// Arguments passed to the dedicated browser. Pure function so it can be unit-tested without
/// spawning any process.
pub fn launch_args(url: &str, user_data_dir: &Path) -> Vec<String> {
    vec![
        format!("--user-data-dir={}", user_data_dir.display()),
        format!("--app={url}"),
        "--no-first-run".to_string(),
        "--no-default-browser-check".to_string(),
        "--disable-sync".to_string(),
    ]
}

impl BrowserLauncher for SystemBrowserLauncher {
    fn detect(&self) -> BrowserInfo {
        match find_browser() {
            Some((name, path)) => BrowserInfo {
                available: true,
                name: Some(name),
                path: Some(path.to_string_lossy().to_string()),
            },
            None => BrowserInfo {
                available: false,
                name: None,
                path: None,
            },
        }
    }

    fn launch(&self, url: &str, user_data_dir: &Path) -> Result<u32, String> {
        if !(url.starts_with("https://") || url.starts_with("http://")) {
            return Err("Refusing to launch a non-web address.".to_string());
        }
        let (name, path) = find_browser().ok_or_else(|| {
            "No Chromium-based browser (Edge, Chrome, Brave or Chromium) was found. Install one or set USBKEY_BROWSER_PATH.".to_string()
        })?;
        std::fs::create_dir_all(user_data_dir)
            .map_err(|_| "The dedicated browser workspace could not be created.".to_string())?;
        let mut cmd = Command::new(&path);
        cmd.args(launch_args(url, user_data_dir))
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
            const DETACHED_PROCESS: u32 = 0x0000_0008;
            cmd.creation_flags(CREATE_NEW_PROCESS_GROUP | DETACHED_PROCESS);
        }
        let child = cmd
            .spawn()
            .map_err(|_| format!("{name} could not be started."))?;
        Ok(child.id())
    }

    fn terminate(&self, pid: u32) {
        // The spawned browser is a dedicated window owned by USB KEY; terminating its process
        // tree releases profile file locks before workspaces are wiped.
        let status = if pid == 0 {
            return;
        } else {
            #[cfg(target_os = "windows")]
            {
                use std::os::windows::process::CommandExt;
                const CREATE_NO_WINDOW: u32 = 0x0800_0000;
                Command::new("taskkill")
                    .args(["/PID", &pid.to_string(), "/T", "/F"])
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .creation_flags(CREATE_NO_WINDOW)
                    .status()
            }
            #[cfg(not(target_os = "windows"))]
            {
                Command::new("kill")
                    .args(["-TERM", &pid.to_string()])
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .status()
            }
        };
        let _ = status;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn launch_args_use_dedicated_profile_and_app_window() {
        let args = launch_args(
            "https://example.com/login",
            Path::new("/tmp/usbkey/workspace-1"),
        );
        assert_eq!(args[0], "--user-data-dir=/tmp/usbkey/workspace-1");
        assert_eq!(args[1], "--app=https://example.com/login");
        assert!(args.contains(&"--no-first-run".to_string()));
        assert!(args.contains(&"--no-default-browser-check".to_string()));
        assert!(args.contains(&"--disable-sync".to_string()));
        // Never pass credentials or remote debugging flags.
        for arg in &args {
            assert!(!arg.contains("password"));
            assert!(!arg.contains("remote-debugging"));
            assert!(!arg.contains("--incognito"));
        }
    }

    #[test]
    fn launch_rejects_non_web_urls_before_spawning() {
        let launcher = SystemBrowserLauncher;
        let dir = tempfile::tempdir().unwrap();
        assert!(launcher
            .launch("javascript:alert(1)", &dir.path().join("p"))
            .is_err());
        assert!(launcher
            .launch("file:///C:/Windows", &dir.path().join("p"))
            .is_err());
    }

    #[test]
    fn detect_never_panics() {
        let info = SystemBrowserLauncher.detect();
        if info.available {
            assert!(info.name.is_some());
        }
    }
}
