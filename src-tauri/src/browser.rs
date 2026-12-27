//! Dedicated browser launcher: prefers the bundled portable Firefox runtime next to the
//! executable (or `USBKEY_BROWSER_PATH` when set), falling back to an installed Chromium-based
//! browser. Each account gets a per-profile workspace so the website session never lives in the
//! user's everyday browser. No cookies are extracted from other browsers.

use crate::models::BrowserInfo;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BrowserKind {
    Chromium,
    Firefox,
}

#[derive(Debug, Clone)]
struct DetectedBrowser {
    kind: BrowserKind,
    name: String,
    path: PathBuf,
}

/// Preferences written into every Firefox workspace before launch. `user.js` is re-applied by
/// Firefox on every start, so restored profiles pick up the app-controlled prefs. Session restore
/// plus HTTPS sessionstore data keeps session-only login cookies in the encrypted profile.
pub const FIREFOX_USER_JS: &str = r#"// Managed by USB KEY. Overwritten on every launch.
user_pref("app.update.auto", false);
user_pref("app.update.enabled", false);
user_pref("app.shield.optoutstudies.enabled", false);
user_pref("browser.aboutwelcome.enabled", false);
user_pref("browser.shell.checkDefaultBrowser", false);
user_pref("browser.startup.homepage_override.mstone", "ignore");
user_pref("browser.startup.page", 3);
user_pref("browser.sessionstore.privacy_level", 0);
user_pref("browser.sessionstore.privacy_level_deferred", 0);
user_pref("browser.sessionstore.resume_from_crash", true);
user_pref("browser.tabs.warnOnClose", false);
user_pref("browser.warnOnQuit", false);
user_pref("datareporting.healthreport.uploadEnabled", false);
user_pref("datareporting.policy.dataSubmissionEnabled", false);
user_pref("signon.rememberSignons", false);
user_pref("toolkit.telemetry.enabled", false);
"#;

pub trait BrowserLauncher: Send + Sync {
    fn detect(&self) -> BrowserInfo;
    /// Launch `url` using `user_data_dir` as the dedicated profile.
    /// Returns the spawned process id. Must return an explicit error when unavailable.
    fn launch(&self, url: &str, user_data_dir: &Path) -> Result<u32, String>;
    /// Best-effort termination of a dedicated browser process previously returned by `launch`.
    fn terminate(&self, pid: u32);
}

pub struct SystemBrowserLauncher;

/// Classify which launch/profile rules apply to a detected browser. Only the display name and
/// the executable's file name are inspected — never parent directories, because a Chromium
/// executable stored under a folder containing "firefox" is still Chromium. `Fake Firefox`
/// test doubles are classified by name; real detections use `Firefox Portable`/`firefox.exe`.
pub fn browser_kind_for(info: &BrowserInfo) -> BrowserKind {
    let name = info
        .name
        .as_deref()
        .unwrap_or_default()
        .to_ascii_lowercase();
    let file_name = info
        .path
        .as_deref()
        .and_then(|path| Path::new(path).file_name())
        .map(|name| name.to_string_lossy().to_ascii_lowercase())
        .unwrap_or_default();
    if name.contains("firefox") || file_name.contains("firefox") {
        BrowserKind::Firefox
    } else {
        BrowserKind::Chromium
    }
}

fn classify_browser(path: &Path) -> (String, BrowserKind) {
    let file = path
        .file_name()
        .map(|n| n.to_string_lossy().to_ascii_lowercase())
        .unwrap_or_default();
    if file.contains("firefox") {
        ("Firefox Portable".to_string(), BrowserKind::Firefox)
    } else if file.contains("msedge") || file.contains("microsoft-edge") {
        ("Microsoft Edge".to_string(), BrowserKind::Chromium)
    } else if file.contains("brave") {
        ("Brave".to_string(), BrowserKind::Chromium)
    } else if file.contains("chromium") {
        ("Chromium".to_string(), BrowserKind::Chromium)
    } else if file.contains("chrome") {
        ("Google Chrome".to_string(), BrowserKind::Chromium)
    } else {
        ("Dedicated browser".to_string(), BrowserKind::Chromium)
    }
}

fn detected_browser(path: PathBuf) -> DetectedBrowser {
    let (name, kind) = classify_browser(&path);
    DetectedBrowser { kind, name, path }
}

/// Choose the dedicated browser. An explicit `USBKEY_BROWSER_PATH` is authoritative even when it
/// points at a missing file (no silent fallback); otherwise bundled Firefox wins over Chromium.
fn select_browser(
    override_path: Option<&Path>,
    bundled_firefox: Option<&Path>,
    system_candidates: &[PathBuf],
) -> Option<DetectedBrowser> {
    if let Some(path) = override_path {
        return path.is_file().then(|| detected_browser(path.to_path_buf()));
    }
    if let Some(path) = bundled_firefox.filter(|p| p.is_file()) {
        return Some(DetectedBrowser {
            kind: BrowserKind::Firefox,
            name: "Firefox Portable".to_string(),
            path: path.to_path_buf(),
        });
    }
    system_candidates
        .iter()
        .find(|p| p.is_file())
        .map(|p| detected_browser(p.clone()))
}

fn bundled_firefox_near_current_exe() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    Some(
        exe.parent()?
            .join("browsers")
            .join("firefox")
            .join("firefox.exe"),
    )
}

fn system_browser_candidates() -> Vec<PathBuf> {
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

fn detect_browser() -> Option<DetectedBrowser> {
    let override_path = std::env::var_os("USBKEY_BROWSER_PATH").map(PathBuf::from);
    let bundled = bundled_firefox_near_current_exe();
    let system = system_browser_candidates();
    select_browser(override_path.as_deref(), bundled.as_deref(), &system)
}

/// Arguments passed to a Chromium-based dedicated browser. Pure function so it can be unit-tested
/// without spawning any process.
pub fn launch_args(url: &str, user_data_dir: &Path) -> Vec<String> {
    vec![
        format!("--user-data-dir={}", user_data_dir.display()),
        format!("--app={url}"),
        "--no-first-run".to_string(),
        "--no-default-browser-check".to_string(),
        "--disable-sync".to_string(),
    ]
}

/// Arguments passed to the bundled Firefox Portable runtime. The per-account profile directory is
/// explicit and `-no-remote` keeps this instance isolated from any everyday Firefox windows.
pub fn firefox_launch_args(url: &str, user_data_dir: &Path) -> Vec<String> {
    vec![
        "-profile".to_string(),
        user_data_dir.to_string_lossy().into_owned(),
        "-no-remote".to_string(),
        url.to_string(),
    ]
}

/// Create the workspace and write app-controlled Firefox preferences before every launch.
pub fn prepare_firefox_profile(user_data_dir: &Path) -> Result<(), String> {
    std::fs::create_dir_all(user_data_dir)
        .map_err(|_| "The dedicated browser workspace could not be created.".to_string())?;
    std::fs::write(user_data_dir.join("user.js"), FIREFOX_USER_JS)
        .map_err(|_| "The Firefox profile preferences could not be written.".to_string())
}

/// Pick a direct child process of `parent_pid` with the expected executable name. Firefox on
/// Windows launches through a short-lived launcher stub that spawns the real browser process as a
/// child; tracking the stub PID would make lock/wipe termination fail.
#[cfg(any(target_os = "windows", test))]
fn select_direct_child_pid(
    entries: &[(u32, u32, &str)],
    parent_pid: u32,
    exe_name: &str,
) -> Option<u32> {
    entries.iter().find_map(|(pid, ppid, name)| {
        (*ppid == parent_pid && *pid != parent_pid && name.eq_ignore_ascii_case(exe_name))
            .then_some(*pid)
    })
}

#[cfg(target_os = "windows")]
fn snapshot_processes() -> Vec<(u32, u32, String)> {
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };

    let mut out = Vec::new();
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snapshot == INVALID_HANDLE_VALUE {
            return out;
        }
        let mut entry: PROCESSENTRY32W = std::mem::zeroed();
        entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        let mut ok = Process32FirstW(snapshot, &mut entry);
        while ok != 0 {
            let len = entry
                .szExeFile
                .iter()
                .position(|&c| c == 0)
                .unwrap_or(entry.szExeFile.len());
            let name = String::from_utf16_lossy(&entry.szExeFile[..len]);
            out.push((entry.th32ProcessID, entry.th32ParentProcessID, name));
            ok = Process32NextW(snapshot, &mut entry);
        }
        CloseHandle(snapshot);
    }
    out
}

#[cfg(target_os = "windows")]
fn current_firefox_child_pid(stub_pid: u32) -> Option<u32> {
    let snapshot = snapshot_processes();
    let entries: Vec<(u32, u32, &str)> = snapshot
        .iter()
        .map(|(pid, ppid, name)| (*pid, *ppid, name.as_str()))
        .collect();
    select_direct_child_pid(&entries, stub_pid, "firefox.exe")
}

/// Resolve the real main Firefox process created by its launcher stub. Bounded poll: returns as
/// soon as the child appears or the stub exits; falls back to the stub PID if the launcher
/// topology is unavailable (for example, if Firefox is configured without the launcher process).
#[cfg(target_os = "windows")]
fn resolve_firefox_main_pid(child: &mut std::process::Child) -> u32 {
    use std::time::{Duration, Instant};

    let stub_pid = child.id();
    let deadline = Instant::now() + Duration::from_secs(3);
    loop {
        if let Some(pid) = current_firefox_child_pid(stub_pid) {
            return pid;
        }
        if matches!(child.try_wait(), Ok(Some(_))) {
            return current_firefox_child_pid(stub_pid).unwrap_or(stub_pid);
        }
        if Instant::now() >= deadline {
            return stub_pid;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
}

#[cfg(not(target_os = "windows"))]
fn resolve_firefox_main_pid(child: &mut std::process::Child) -> u32 {
    child.id()
}

impl BrowserLauncher for SystemBrowserLauncher {
    fn detect(&self) -> BrowserInfo {
        match detect_browser() {
            Some(browser) => BrowserInfo {
                available: true,
                name: Some(browser.name),
                path: Some(browser.path.to_string_lossy().to_string()),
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
        let browser = detect_browser().ok_or_else(|| {
            "No dedicated browser was found. Set up Firefox Portable next to usb-key.exe, install Edge/Chrome/Brave/Chromium, or set USBKEY_BROWSER_PATH.".to_string()
        })?;
        std::fs::create_dir_all(user_data_dir)
            .map_err(|_| "The dedicated browser workspace could not be created.".to_string())?;
        let args = match browser.kind {
            BrowserKind::Firefox => {
                prepare_firefox_profile(user_data_dir)?;
                firefox_launch_args(url, user_data_dir)
            }
            BrowserKind::Chromium => launch_args(url, user_data_dir),
        };
        let mut cmd = Command::new(&browser.path);
        cmd.args(args)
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
        let mut child = cmd
            .spawn()
            .map_err(|_| format!("{} could not be started.", browser.name))?;
        let pid = match browser.kind {
            BrowserKind::Firefox => resolve_firefox_main_pid(&mut child),
            BrowserKind::Chromium => child.id(),
        };
        Ok(pid)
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
    fn direct_firefox_child_pid_is_selected_for_stub() {
        let entries = [
            (100u32, 50u32, "firefox.exe"),
            (150, 100, "crashreporter.exe"),
            (300, 200, "firefox.exe"),
            (200, 100, "FIREFOX.EXE"),
        ];
        assert_eq!(
            select_direct_child_pid(&entries, 100, "firefox.exe"),
            Some(200)
        );
        assert_eq!(select_direct_child_pid(&entries, 999, "firefox.exe"), None);
        let unrelated = [(10, 5, "firefox.exe"), (200, 100, "msedge.exe")];
        assert_eq!(
            select_direct_child_pid(&unrelated, 100, "firefox.exe"),
            None
        );
    }

    #[test]
    fn firefox_launch_args_use_explicit_profile_and_no_remote() {
        let dir = Path::new(r"C:\Temp\usbkey-workspaces\acct-1");
        let args = firefox_launch_args("https://chatgpt.com/", dir);
        assert_eq!(
            args,
            vec![
                "-profile".to_string(),
                r"C:\Temp\usbkey-workspaces\acct-1".to_string(),
                "-no-remote".to_string(),
                "https://chatgpt.com/".to_string(),
            ]
        );
        let joined = args.join(" ").to_ascii_lowercase();
        for forbidden in [
            "--user-data-dir",
            "--app",
            "--private-window",
            "remote-debugging",
            "password",
        ] {
            assert!(!joined.contains(forbidden), "forbidden arg {forbidden}");
        }
    }

    #[test]
    fn browser_kind_detection_classifies_firefox_and_chromium() {
        let info = |name: &str, path: &str| BrowserInfo {
            available: true,
            name: Some(name.to_string()),
            path: Some(path.to_string()),
        };
        assert_eq!(
            browser_kind_for(&info("Firefox Portable", r"C:\x\firefox.exe")),
            BrowserKind::Firefox
        );
        assert_eq!(
            browser_kind_for(&info("Fake Firefox", "fake-browser")),
            BrowserKind::Firefox
        );
        assert_eq!(
            browser_kind_for(&info("Fake Edge", "fake-browser")),
            BrowserKind::Chromium
        );
        assert_eq!(
            browser_kind_for(&info("Google Chrome", r"C:\x\chrome.exe")),
            BrowserKind::Chromium
        );
        // Parent directory names must not affect browser-family detection: a Chromium
        // executable stored under a folder containing "firefox" is still Chromium.
        assert_eq!(
            browser_kind_for(&info(
                "Google Chrome",
                r"C:\Users\firefox\AppData\Local\Google\Chrome\Application\chrome.exe"
            )),
            BrowserKind::Chromium
        );
        assert_eq!(
            browser_kind_for(&info(
                "Dedicated browser",
                r"C:\Users\firefox\portable\chrome.exe"
            )),
            BrowserKind::Chromium
        );
        assert_eq!(
            browser_kind_for(&BrowserInfo {
                available: false,
                name: None,
                path: None,
            }),
            BrowserKind::Chromium
        );
    }

    #[test]
    fn browser_selection_prefers_override_then_bundled_then_system() {
        let dir = tempfile::tempdir().unwrap();
        let edge = dir.path().join("msedge.exe");
        let firefox = dir.path().join("firefox.exe");
        let chromium = dir.path().join("chromium.exe");
        std::fs::write(&edge, b"").unwrap();
        std::fs::write(&firefox, b"").unwrap();
        std::fs::write(&chromium, b"").unwrap();

        let chosen =
            select_browser(Some(&chromium), Some(&firefox), std::slice::from_ref(&edge)).unwrap();
        assert_eq!(chosen.path, chromium);
        assert_eq!(chosen.kind, BrowserKind::Chromium);

        let missing = dir.path().join("missing-override.exe");
        assert!(
            select_browser(Some(&missing), Some(&firefox), std::slice::from_ref(&edge)).is_none()
        );

        let chosen = select_browser(None, Some(&firefox), std::slice::from_ref(&edge)).unwrap();
        assert_eq!(chosen.kind, BrowserKind::Firefox);
        assert_eq!(chosen.name, "Firefox Portable");

        let chosen = select_browser(None, None, std::slice::from_ref(&edge)).unwrap();
        assert_eq!(chosen.kind, BrowserKind::Chromium);
        assert_eq!(chosen.name, "Microsoft Edge");

        let missing_firefox = dir.path().join("missing-firefox.exe");
        let chosen =
            select_browser(None, Some(&missing_firefox), std::slice::from_ref(&edge)).unwrap();
        assert_eq!(chosen.kind, BrowserKind::Chromium);
        assert!(select_browser(None, Some(&missing_firefox), &[]).is_none());
    }

    #[test]
    fn prepare_firefox_profile_writes_user_js_idempotently() {
        let dir = tempfile::tempdir().unwrap();
        prepare_firefox_profile(dir.path()).unwrap();
        prepare_firefox_profile(dir.path()).unwrap();
        let text = std::fs::read_to_string(dir.path().join("user.js")).unwrap();
        assert_eq!(text, FIREFOX_USER_JS);
        for pref in [
            r#"user_pref("browser.startup.page", 3);"#,
            r#"user_pref("browser.sessionstore.privacy_level", 0);"#,
            r#"user_pref("browser.sessionstore.privacy_level_deferred", 0);"#,
            r#"user_pref("signon.rememberSignons", false);"#,
            r#"user_pref("browser.shell.checkDefaultBrowser", false);"#,
            r#"user_pref("app.update.auto", false);"#,
            r#"user_pref("toolkit.telemetry.enabled", false);"#,
        ] {
            assert!(text.contains(pref), "missing {pref}");
        }
    }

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

    #[cfg(target_os = "windows")]
    fn pid_is_running(pid: u32) -> bool {
        let filter = format!("PID eq {pid}");
        let output = Command::new("tasklist")
            .args(["/FI", &filter, "/NH", "/FO", "CSV"])
            .output();
        match output {
            Ok(out) => String::from_utf8_lossy(&out.stdout).lines().any(|line| {
                line.starts_with("\"firefox.exe\",") && line.contains(&format!(",\"{pid}\","))
            }),
            Err(_) => false,
        }
    }

    #[test]
    #[ignore = "manual Windows smoke test: requires USBKEY_BROWSER_PATH pointing to a real Firefox executable"]
    fn real_firefox_launch_tracks_live_browser_pid_and_terminates_tree() {
        #[cfg(target_os = "windows")]
        {
            let firefox = std::env::var_os("USBKEY_BROWSER_PATH")
                .expect("set USBKEY_BROWSER_PATH to the real firefox.exe");
            assert!(
                Path::new(&firefox).is_file(),
                "USBKEY_BROWSER_PATH is not a file"
            );
            let dir = tempfile::tempdir().unwrap();
            let launcher = SystemBrowserLauncher;
            let pid = launcher
                .launch("http://127.0.0.1:9/", dir.path())
                .expect("real Firefox launch");
            // Firefox's launcher stub exits after roughly 2.5 s; the tracked PID must still be
            // the live browser process after that.
            std::thread::sleep(std::time::Duration::from_secs(4));
            assert!(
                pid_is_running(pid),
                "returned PID {pid} is not the live Firefox browser process"
            );
            launcher.terminate(pid);
            let deadline = std::time::Instant::now() + std::time::Duration::from_secs(8);
            while pid_is_running(pid) && std::time::Instant::now() < deadline {
                std::thread::sleep(std::time::Duration::from_millis(200));
            }
            assert!(
                !pid_is_running(pid),
                "terminate did not stop Firefox PID {pid}"
            );
        }
    }
}
