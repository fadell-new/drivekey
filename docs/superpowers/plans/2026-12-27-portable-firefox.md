# Portable Firefox Dedicated Browser Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let USB KEY launch a bundled portable Firefox with a per-account profile so saved AI-site sessions can be reused on other Windows computers, without changing the Vault, save, or wipe flows.

**Architecture:** Extend the single `BrowserLauncher` implementation in `browser.rs` with a `BrowserKind` (`Firefox` / `Chromium`). Detection prefers `USBKEY_BROWSER_PATH`, then bundled `<exe dir>\browsers\firefox\firefox.exe`, then system Chromium. Firefox is spawned with `-profile <workspace> -no-remote <url>` and a generated `user.js`; profile archives gain Firefox lock/cache rules and reject cross-browser profile restores. A PowerShell setup script extracts official Firefox 162.0.2 onto the USB key, outside git.

**Tech Stack:** Rust (Tauri 2, std::process::Command, sqlx, tempfile tests), React/TypeScript i18n strings, Vitest, PowerShell 5.1+, MSI administrative install (`msiexec /a`), Node for manual cookie smoke test.

**Spec:** `docs/superpowers/specs/2026-12-27-portable-firefox-design.md`

## Global Constraints

- Windows 10/11 is the primary target; macOS/Linux behavior stays the existing Chromium fallback.
- Firefox runtime version is pinned to **162.0.2**, MSI SHA-256 `0f25fa442dfa9a254377391caee30987296dd4c7d5cbd1c84b6df8f5b63b2489`.
- Never commit Firefox binaries or MSI files to git. Runtime path on USB: `E:\USBKEY\browsers\firefox\firefox.exe`.
- Display name for the bundled/env Firefox browser: **`Firefox Portable`**.
- Master password, Vault AES-256-GCM/AAD archive format, 512 MB / 20,000-file limits, workspace temp location, and wipe/lock lifecycle stay unchanged.
- No MFA bypass, no cookie extraction from everyday browsers, no auto-unlock, no remote session-validity claims.
- Keep the user's live `E:\USBKEY\usbkey-data\vault.db` untouched; only replace `usb-key.exe` after backing up the old exe outside the USB key.
- Do not claim a check passed without recording its actual command/result.

## Review Focus

1. **Existing saved Chromium profile after switching to Firefox:** `launch_website` must return `recovery_required`, leave no partial workspace, and Re-authenticate must discard the old profile and open a fresh Firefox workspace (Task 2 test).
2. **Symmetric browser mismatch (Firefox profile restored under Chromium fallback):** must also return `recovery_required` and recover on re-auth, not silently launch a logged-out profile (Task 2 test).
3. **Explicit browser override pointing to a missing exe while bundled Firefox exists:** must report browser unavailable rather than silently launching Edge (Task 1 test).
4. **Stale Firefox lock files after a crash (`parent.lock`, `lock`, `.parentlock`):** saving must fail with `profile_in_use`, write no `vault_blobs` row, and leave pending auth intact (Task 2 test).
5. **Provider MFA/device challenge after moving computers:** app must not claim the remote session is valid or block the challenge; UI/docs must state the provider may still ask to verify, and re-auth remains available (Task 4 i18n copy test + docs; real provider behavior remains unverified).

---

### Task 1: Firefox-aware dedicated browser launcher

**Files:**
- Modify: `E:\DATA\src-tauri\src\browser.rs`
- Test: `#[cfg(test)] mod tests` in the same file

**Interfaces:**
- Produces:
  - `pub enum BrowserKind { Chromium, Firefox }` (derives `Debug, Clone, Copy, PartialEq, Eq`)
  - `pub fn browser_kind_for(info: &BrowserInfo) -> BrowserKind`
  - `pub fn firefox_launch_args(url: &str, user_data_dir: &Path) -> Vec<String>`
  - `pub fn prepare_firefox_profile(user_data_dir: &Path) -> Result<(), String>`
  - `pub const FIREFOX_USER_JS: &str`
  - `struct DetectedBrowser { kind: BrowserKind, name: String, path: PathBuf }`
  - `fn select_browser(override_path: Option<&Path>, bundled_firefox: Option<&Path>, system_candidates: &[PathBuf]) -> Option<DetectedBrowser>`
- Consumes: existing `BrowserLauncher` trait, `BrowserInfo`, `find_browser` call sites only inside `browser.rs`.

- [ ] **Step 1: Write failing tests in `browser.rs`**

Add tests that call the new functions (they will not compile yet):

```rust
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
    for forbidden in ["--user-data-dir", "--app", "--private-window", "remote-debugging", "password"] {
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
    assert_eq!(browser_kind_for(&info("Firefox Portable", r"C:\x\firefox.exe")), BrowserKind::Firefox);
    assert_eq!(browser_kind_for(&info("Fake Firefox", "fake-browser")), BrowserKind::Firefox);
    assert_eq!(browser_kind_for(&info("Fake Edge", "fake-browser")), BrowserKind::Chromium);
    assert_eq!(browser_kind_for(&info("Google Chrome", r"C:\x\chrome.exe")), BrowserKind::Chromium);
    assert_eq!(browser_kind_for(&BrowserInfo { available: false, name: None, path: None }), BrowserKind::Chromium);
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

    let chosen = select_browser(Some(&chromium), Some(&firefox), std::slice::from_ref(&edge)).unwrap();
    assert_eq!(chosen.path, chromium);
    assert_eq!(chosen.kind, BrowserKind::Chromium);

    let missing = dir.path().join("missing-override.exe");
    assert!(select_browser(Some(&missing), Some(&firefox), std::slice::from_ref(&edge)).is_none());

    let chosen = select_browser(None, Some(&firefox), std::slice::from_ref(&edge)).unwrap();
    assert_eq!(chosen.kind, BrowserKind::Firefox);
    assert_eq!(chosen.name, "Firefox Portable");

    let chosen = select_browser(None, None, std::slice::from_ref(&edge)).unwrap();
    assert_eq!(chosen.kind, BrowserKind::Chromium);
    assert_eq!(chosen.name, "Microsoft Edge");

    let missing_firefox = dir.path().join("missing-firefox.exe");
    let chosen = select_browser(None, Some(&missing_firefox), std::slice::from_ref(&edge)).unwrap();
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
        r#"user_pref("browser.sessionstore.privacy_level", 1);"#,
        r#"user_pref("browser.sessionstore.privacy_level_deferred", 1);"#,
        r#"user_pref("signon.rememberSignons", false);"#,
        r#"user_pref("browser.shell.checkDefaultBrowser", false);"#,
        r#"user_pref("app.update.auto", false);"#,
        r#"user_pref("toolkit.telemetry.enabled", false);"#,
    ] {
        assert!(text.contains(pref), "missing {pref}");
    }
}
```

- [ ] **Step 2: Run the tests to verify they fail**

Run in `E:\DATA\src-tauri`: `cargo test browser::tests`
Expected: compile failure naming missing `firefox_launch_args`, `BrowserKind`, `browser_kind_for`, `select_browser`, `prepare_firefox_profile`.

- [ ] **Step 3: Implement the launcher changes in `browser.rs`**

- `browser_kind_for(info)`: combine `info.name` and `info.path` lowercased; return `Firefox` iff the combined string contains `"firefox"`, otherwise `Chromium`.
- `classify_browser(path) -> (String, BrowserKind)`:
  - filename contains `firefox` → `("Firefox Portable", Firefox)`;
  - `msedge`/`microsoft-edge` → `"Microsoft Edge"`, Chromium; `brave` → `"Brave"`; `chromium` → `"Chromium"`; `chrome` → `"Google Chrome"`; otherwise `"Dedicated browser"`, Chromium.
- `select_browser(override_path, bundled_firefox, system_candidates)`:
  - if `override_path` is `Some(p)`: return `Some(detected)` only if `p.is_file()`, else `None` (authoritative override, no fallback);
  - else if `bundled_firefox` is a file: return `DetectedBrowser { kind: Firefox, name: "Firefox Portable", path }`;
  - else first existing file in `system_candidates` via `classify_browser`.
- Replace `candidate_paths()` with `system_browser_candidates()` containing only the existing Windows/macOS/Unix candidate paths (no env override). Add `bundled_firefox_near_current_exe()` using `std::env::current_exe().ok()?.parent()?.join("browsers/firefox/firefox.exe")`, and `detect_browser()` that reads `USBKEY_BROWSER_PATH`, computes bundled path, and calls `select_browser`. Remove the old `find_browser`/`friendly_name` helpers.
- `BrowserLauncher::detect` maps `detect_browser()` to `BrowserInfo { available, name, path }`.
- `BrowserLauncher::launch`: keep URL check first; use `detect_browser()` (error text: `"No dedicated browser was found. Set up Firefox Portable next to usb-key.exe, install Edge/Chrome/Brave/Chromium, or set USBKEY_BROWSER_PATH."`); create workspace dir; for Firefox call `prepare_firefox_profile` then use `firefox_launch_args`, otherwise existing `launch_args`. Spawn with the existing detached flags and return PID.
- `firefox_launch_args` returns exactly `["-profile", user_data_dir, "-no-remote", url]`.
- `prepare_firefox_profile` creates the dir if needed and overwrites `user.js` with `FIREFOX_USER_JS`. `FIREFOX_USER_JS` contains, in order, `user_pref` lines for: `app.update.auto=false`, `app.update.enabled=false`, `app.shield.optoutstudies.enabled=false`, `browser.aboutwelcome.enabled=false`, `browser.shell.checkDefaultBrowser=false`, `browser.startup.homepage_override.mstone="ignore"`, `browser.startup.page=3`, `browser.sessionstore.privacy_level=1`, `browser.sessionstore.privacy_level_deferred=1`, `browser.sessionstore.resume_from_crash=true`, `browser.tabs.warnOnClose=false`, `browser.warnOnQuit=false`, `datareporting.healthreport.uploadEnabled=false`, `datareporting.policy.dataSubmissionEnabled=false`, `signon.rememberSignons=false`, `toolkit.telemetry.enabled=false`, plus a leading comment `// Managed by USB KEY. Overwritten on every launch.`.
- Update module docs to describe Firefox and Chromium.

- [ ] **Step 4: Run tests and lint**

Run: `cargo test browser::tests` then `cargo test --lib`
Expected: all tests pass (new Firefox tests + existing 79).
Run: `cargo clippy --all-targets -- -D warnings`
Expected: exit 0.

- [ ] **Step 5: Commit**

```powershell
git -C E:\DATA add src-tauri/src/browser.rs
git -C E:\DATA commit -m "feat: add Firefox launch mode to dedicated browser"
```

---

### Task 2: Firefox profile archive rules and cross-browser restore guard

**Files:**
- Modify: `E:\DATA\src-tauri\src\authentication_manager.rs`
- Modify: `E:\DATA\src-tauri\src\test_support.rs`
- Test: `E:\DATA\src-tauri\src\feature_tests.rs`

**Interfaces:**
- Consumes: `BrowserKind`, `browser_kind_for` from Task 1.
- Produces:
  - `pub fn detect_profile_browser(workspace: &Path) -> Option<BrowserKind>`
  - `FakeBrowserLauncher::firefox() -> Arc<FakeBrowserLauncher>`
  - `open_profile_into_workspace(..., blob: (Vec<u8>, Vec<u8>), browser_kind: BrowserKind) -> AppResult<()>` (private)
- Lock/cache constants become:
  - `SKIP_DIR_NAMES` adds: `cache2`, `startupCache`, `crashes`, `minidumps`, `saved-telemetry-pings`, `shader-cache`, `thumbnails`.
  - `SKIP_FILE_NAMES` adds: `parent.lock`, `.parentlock`, `lock`.
  - `ROOT_LOCK_MARKERS` adds: `parent.lock`, `.parentlock`, `lock`.

- [ ] **Step 1: Write failing tests in `feature_tests.rs`**

Add three tests. Use `harness_with_browser(FakeBrowserLauncher::firefox())` for Firefox cases.

```rust
#[tokio::test]
async fn firefox_profile_archive_roundtrips_and_skips_caches() {
    let (_dir, state, _clipboard) = harness_with_browser(FakeBrowserLauncher::firefox()).await;
    init_vault(&state, MASTER).await.unwrap();
    let detail = create_website(
        &state,
        create_input("ChatGPT", "https://chatgpt.com/", AuthenticationType::BrowserSession, None),
    ).await.unwrap();
    let account_id = detail.accounts[0].id.clone();
    let workspace = state.workspace_path(&account_id).unwrap();
    begin_website_authentication(&state, AccountIdInput { account_id: account_id.clone() }).await.unwrap();

    write_file(&workspace.join("cookies.sqlite"), b"SQLite format 3\0session=SECRETCOOKIE");
    write_file(&workspace.join("prefs.js"), b"// prefs");
    write_file(&workspace.join("sessionstore.jsonlz4"), b"session");
    write_file(&workspace.join("key4.db"), b"keys");
    for cache in ["cache2/entries/x", "startupCache/x", "crashes/x", "minidumps/x",
                  "saved-telemetry-pings/x", "shader-cache/x", "thumbnails/x"] {
        write_file(&workspace.join(cache), b"cache-only");
    }
    for marker in ["parent.lock", "lock", ".parentlock"] {
        write_file(&workspace.join(marker), b"in-use");
        let err = save_authenticated_profile(&state, AccountIdInput { account_id: account_id.clone() })
            .await.unwrap_err();
        assert_eq!(err.code, "profile_in_use");
        assert_eq!(count(&state.pool, "vault_blobs").await, 0);
        std::fs::remove_file(workspace.join(marker)).unwrap();
    }

    let saved = save_authenticated_profile(&state, AccountIdInput { account_id: account_id.clone() })
        .await.unwrap();
    assert_eq!(saved.availability, SessionAvailability::Available);

    let blob = sqlx::query("SELECT nonce, ciphertext FROM vault_blobs WHERE account_id = ?")
        .bind(&account_id).fetch_one(&state.pool).await.unwrap();
    let nonce: Vec<u8> = blob.try_get("nonce").unwrap();
    let ciphertext: Vec<u8> = blob.try_get("ciphertext").unwrap();
    let plain = state.vault.open(&nonce, &ciphertext,
        &profile_aad(&detail.website.id, &account_id, "chatgpt.com")).unwrap();
    let entries = decode_archive(&plain).unwrap();
    let mut names: Vec<&str> = entries.iter().map(|(p, _)| p.as_str()).collect();
    names.sort();
    assert_eq!(names, vec!["cookies.sqlite", "key4.db", "prefs.js", "sessionstore.jsonlz4"]);

    std::fs::remove_dir_all(&workspace).unwrap();
    let launched = launch_website(&state, LaunchWebsiteInput { account_id: account_id.clone() })
        .await.unwrap();
    assert_eq!(launched.mode, "savedProfile");
    assert_eq!(launched.browser_name.as_deref(), Some("Fake Firefox"));
    assert_eq!(std::fs::read(workspace.join("cookies.sqlite")).unwrap(),
        b"SQLite format 3\0session=SECRETCOOKIE");
    assert!(!workspace.join("cache2").exists());
    assert!(state.has_pending_auth(&account_id));
}

#[tokio::test]
async fn chromium_profile_saved_under_firefox_requires_reauth_and_is_discarded() {
    let (_dir, state, _clipboard) = harness_with_browser(FakeBrowserLauncher::firefox()).await;
    init_vault(&state, MASTER).await.unwrap();
    let detail = create_website(
        &state,
        create_input("Legacy", "https://legacy.example.com/", AuthenticationType::BrowserSession, None),
    ).await.unwrap();
    let account_id = detail.accounts[0].id.clone();
    let workspace = state.workspace_path(&account_id).unwrap();
    begin_website_authentication(&state, AccountIdInput { account_id: account_id.clone() }).await.unwrap();
    write_file(&workspace.join("Local State"), b"{}");
    write_file(&workspace.join("Default/Cookies"), b"legacy-cookie");
    save_authenticated_profile(&state, AccountIdInput { account_id: account_id.clone() }).await.unwrap();

    std::fs::remove_dir_all(&workspace).unwrap();
    let err = launch_website(&state, LaunchWebsiteInput { account_id: account_id.clone() })
        .await.unwrap_err();
    assert_eq!(err.code, "recovery_required");
    assert!(!workspace.exists(), "mismatched restore must remove the workspace");

    let recovered = begin_website_authentication(&state, AccountIdInput { account_id: account_id.clone() })
        .await.unwrap();
    assert_eq!(recovered.status, "pending");
    assert!(!workspace.join("Default/Cookies").exists());
    let status = get_session_status(&state.pool, &account_id).await.unwrap();
    assert!(!status.has_saved_profile);
    assert_eq!(count(&state.pool, "vault_blobs").await, 0);
}

#[tokio::test]
async fn firefox_profile_saved_under_chromium_fallback_requires_reauth() {
    let h = harness().await; // Fake Edge => Chromium
    init_unlocked(&h).await;
    let detail = create_website(
        &h.state,
        create_input("Portable", "https://portable.example.com/", AuthenticationType::BrowserSession, None),
    ).await.unwrap();
    let account_id = detail.accounts[0].id.clone();
    let workspace = h.state.workspace_path(&account_id).unwrap();
    begin_website_authentication(&h.state, AccountIdInput { account_id: account_id.clone() }).await.unwrap();
    write_file(&workspace.join("cookies.sqlite"), b"firefox-cookie");
    write_file(&workspace.join("prefs.js"), b"// prefs");
    save_authenticated_profile(&h.state, AccountIdInput { account_id: account_id.clone() }).await.unwrap();
    std::fs::remove_dir_all(&workspace).unwrap();
    let err = launch_website(&h.state, LaunchWebsiteInput { account_id: account_id.clone() })
        .await.unwrap_err();
    assert_eq!(err.code, "recovery_required");
    assert!(!workspace.exists());
    let recovered = begin_website_authentication(&h.state, AccountIdInput { account_id: account_id.clone() })
        .await.unwrap();
    assert_eq!(recovered.status, "pending");
    assert_eq!(count(&h.state.pool, "vault_blobs").await, 0);
}
```

- [ ] **Step 2: Run the tests to verify they fail**

Run in `E:\DATA\src-tauri`: `cargo test firefox_profile_archive_roundtrips_and_skips_caches chromium_profile_saved_under_firefox_requires_reauth_and_is_discarded firefox_profile_saved_under_chromium_fallback_requires_reauth`
Expected: compile failure because `FakeBrowserLauncher::firefox` is missing (then behavior failures for markers/caches/mismatch after adding the fake).

- [ ] **Step 3: Implement test support and backend behavior**

- `test_support.rs`: add `name: &'static str` to `FakeBrowserLauncher`; make constructors use a private `with_name(name)`: `available()` → `"Fake Edge"`, `firefox()` → `"Fake Firefox"`, `unavailable()` → `name: ""`; `detect()` returns `Some(self.name.to_string())`; update fake launch error to `"No dedicated browser was found."`.
- `authentication_manager.rs`:
  - Import `crate::browser::{browser_kind_for, BrowserKind}`.
  - Extend skip/lock constants exactly as listed under Interfaces; keep comments browser-neutral and keep `cookies.sqlite`, `prefs.js`, `sessionstore.jsonlz4`, `key4.db`, `logins.json`, `storage/` out of skip lists.
  - `detect_profile_browser(workspace)`: Firefox markers (`cookies.sqlite`, `prefs.js`, or `key4.db` is a file); Chromium markers (`Local State` file OR `Default` directory). Return `Some(Firefox)` only for Firefox-only, `Some(Chromium)` only for Chromium-only, else `None` (including ambiguous both).
  - `open_profile_into_workspace` takes `browser_kind: BrowserKind`; after `materialize_profile`, if `detect_profile_browser(workspace) != Some(browser_kind)`, call `std::fs::remove_dir_all(workspace)` (ignore error) and return `AppError::new("recovery_required", "The saved browser profile was created by a different browser. Re-authenticate to create a fresh profile in the dedicated browser.")`.
  - In `launch_website` and `begin_website_authentication`, compute `let kind = browser_kind_for(&info);` after `detect()` succeeds and pass it to every `open_profile_into_workspace` call. The existing `Err(err) if err.code == "recovery_required"` branch in `begin_website_authentication` already discards the unreadable profile and resets the workspace.
  - Update `browser_unavailable_error` message to: `"No dedicated browser was found. Set up Firefox Portable next to usb-key.exe, install Edge/Chrome/Brave/Chromium, or set USBKEY_BROWSER_PATH."` Update module docs from Chromium-only to Firefox/Chromium.
  - Ensure `save_authenticated_profile` still only collects the workspace and does not validate browser kind (legacy profiles must remain saveable/exportable as-is; recovery happens on launch/re-auth).

- [ ] **Step 4: Run tests and lint**

Run: `cargo test --lib` then `cargo clippy --all-targets -- -D warnings`
Expected: all existing 79 + 3 new feature tests (and Task 1 tests) pass; clippy exit 0. If any existing Chromium-profile test fails because markers are missing, inspect the test's workspace files and fix the detection helper only if a real Chromium profile would also lack those markers (do not weaken assertions).

- [ ] **Step 5: Commit**

```powershell
git -C E:\DATA add src-tauri/src/authentication_manager.rs src-tauri/src/test_support.rs src-tauri/src/feature_tests.rs
git -C E:\DATA commit -m "feat: store portable Firefox profiles safely in the vault"
```

---

### Task 3: Portable Firefox setup script, policies, and USB runtime

**Files:**
- Create: `E:\DATA\scripts\portable-firefox\setup.ps1`
- Create: `E:\DATA\scripts\portable-firefox\policies.json`
- Create: `E:\DATA\scripts\portable-firefox\README.md`
- Modify: `E:\DATA\.gitignore`
- Runtime output (not committed): `E:\USBKEY\browsers\firefox\`

**Interfaces:**
- Produces: `setup.ps1 -TargetDir <path> [-MsiPath <path>] [-Force]`; on success exits 0 only after `firefox.exe`, `application.ini`, and `distribution\policies.json` exist in `-TargetDir`.

- [ ] **Step 1: Create `policies.json`**

```json
{
  "policies": {
    "DisableAppUpdate": true,
    "DisableFirefoxStudies": true,
    "DisableTelemetry": true,
    "DontCheckDefaultBrowser": true,
    "NoDefaultBookmarks": true,
    "OfferToSaveLogins": false,
    "PasswordManagerEnabled": false,
    "OverrideFirstRunPage": "",
    "OverridePostUpdatePage": "",
    "SearchSuggestEnabled": false,
    "NetworkPrediction": false,
    "UserMessaging": {
      "ExtensionRecommendations": false,
      "FeatureRecommendations": false,
      "UrlbarInterventions": false,
      "SkipOnboarding": true,
      "MoreFromMozilla": false,
      "FirefoxLabs": false,
      "Locked": true
    },
    "FirefoxHome": {
      "Search": true,
      "TopSites": false,
      "SponsoredTopSites": false,
      "Highlights": false,
      "Stories": false,
      "SponsoredStories": false,
      "Snippets": false,
      "Locked": true
    }
  }
}
```

- [ ] **Step 2: Create `setup.ps1`**

Requirements:
- `param([Parameter(Mandatory=$true)][string]$TargetDir, [string]$MsiPath, [switch]$Force)`; `$ErrorActionPreference = 'Stop'`.
- Constants: `$Version = '162.0.2'`, `$ExpectedSha256 = '0f25fa442dfa9a254377391caee30987296dd4c7d5cbd1c84b6df8f5b63b2489'`, `$MsiUrl = 'https://ftp.mozilla.org/pub/firefox/releases/162.0.2/win64/en-US/Firefox%20Setup%20162.0.2.msi'`, `$SumsUrl = 'https://ftp.mozilla.org/pub/firefox/releases/162.0.2/SHA256SUMS'`.
- Validate target is not a drive root, is not an existing file; if it exists and is non-empty: without `-Force` throw `"Target directory is not empty; pass -Force to replace it."`; with `-Force` remove it only after extraction/hash validation succeeds.
- MSI source: if `-MsiPath` is provided, require existing file and verify SHA-256 equals `$ExpectedSha256` (throw `"SHA-256 mismatch"` on failure). Otherwise download `$MsiUrl` to a GUID-named temp file, fetch `$SumsUrl`, confirm the expected hash appears on the line containing `win64/en-US/Firefox Setup 162.0.2.msi`, and verify the downloaded file hash equals it.
- Extract with an administrative install only: `Start-Process msiexec.exe -Wait -PassThru -NoNewWindow` with `/a "<msi>" /qn TARGETDIR="<guid temp extract dir>"`; require ExitCode 0. Locate `firefox.exe` recursively in the extract dir and take its parent directory as source root; throw if not found.
- Stage/copy the source root to `$TargetDir` with `robocopy <src> <target> /E /NFL /NDL /NJH /NJS /NP` (exit code < 8 is success; throw otherwise). Copy `$PSScriptRoot\policies.json` to `$TargetDir\distribution\policies.json` (UTF-8, no BOM is fine).
- Verify `firefox.exe` exists, parse `application.ini` and confirm it contains `Version=162.0.2`, and validate policies JSON parses via `ConvertFrom-Json`.
- In `finally`, remove the temp extract dir and temp MSI download; never leave temp artifacts. Print `OK Firefox 162.0.2 -> <resolved target>` and exit 0. On any error, write a clear error and exit non-zero (no partial success message).

- [ ] **Step 3: Create README and update `.gitignore`**

- `scripts/portable-firefox/README.md`: record pinned Firefox version, official URL, SHA-256, license (MPL-2.0, license files kept in runtime), setup command, update procedure (change version/hash in script, rerun with `-Force`), and note that the script uses `msiexec /a` extraction only and never installs Firefox system-wide.
- `.gitignore`: add `/browsers/` and `*.msi` (keep existing entries).

- [ ] **Step 4: Run the setup script and negative checks**

Using the already downloaded verified MSI:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File E:\DATA\scripts\portable-firefox\setup.ps1 -MsiPath "C:\Users\fadel\AppData\Local\Temp\opencode\ffdl\firefox.msi" -TargetDir E:\USBKEY\browsers\firefox
```

Expected: exit 0, prints `OK Firefox 162.0.2`; verify `Test-Path E:\USBKEY\browsers\firefox\firefox.exe`, `application.ini` contains `Version=162.0.2`, `distribution\policies.json` exists, `firefox.exe` FileVersion/ProductVersion is 162.0.2 (or equivalent), and `license.txt`/license files from extraction are present.
Negative checks:
- Run with `-MsiPath` pointing to a temp text file and a fresh temp `-TargetDir`: expect non-zero exit and `SHA-256 mismatch`; target must not be created/left with a partial runtime.
- Run again against the populated `E:\USBKEY\browsers\firefox` without `-Force`: expect non-zero exit and the non-empty-target error; files unchanged.
Record actual outputs. Do not re-download if local MSI already matches.

- [ ] **Step 5: Commit**

```powershell
git -C E:\DATA add scripts/portable-firefox .gitignore
git -C E:\DATA commit -m "chore: add portable Firefox setup script and policies"
```

---

### Task 4: Firefox-aware UI copy and documentation

**Files:**
- Modify: `E:\DATA\src\i18n\index.tsx`
- Test: `E:\DATA\src\i18n\i18n.test.ts`
- Modify: `E:\DATA\README.md`
- Modify: `E:\DATA\docs\BUILD_INSTRUCTIONS.md`
- Modify: `E:\DATA\docs\SECURITY.md`
- Modify: `E:\DATA\PRODUCT.md` (only the dedicated-browser description if it claims Chromium-only)

**Interfaces:**
- Consumes: no new runtime interfaces; uses browser name `Firefox Portable` from Task 1.
- Produces: EN/TH catalog entries for keys `add.auth.browser_session.panelBody`, `add.auth.browser_session.point3`, `dashboard.attention.browser`, `security.browser.missing`, `errors.browser_unavailable`, `errors.recovery_required` updated consistently.

- [ ] **Step 1: Write failing i18n test in `src/i18n/i18n.test.ts`**

```ts
it('describes the Firefox Portable-first dedicated browser honestly', () => {
  for (const catalog of [en, th]) {
    expect(catalog['add.auth.browser_session.panelBody']).toContain('Firefox Portable');
    expect(catalog['add.auth.browser_session.point3']).toMatch(/provider|ผู้ให้บริการ/);
    expect(catalog['errors.browser_unavailable']).toContain('Firefox Portable');
    expect(catalog['errors.recovery_required']).toMatch(/different browser|เบราว์เซอร์อื่น|ต่างเบราว์เซอร์/);
    expect(catalog['dashboard.attention.browser']).toContain('Firefox Portable');
    expect(catalog['security.browser.missing']).toContain('Firefox Portable');
  }
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run in `E:\DATA`: `npx vitest run src/i18n/i18n.test.ts`
Expected: FAIL on the new test because existing copy says Chromium-only and recovery text mentions only decryption.

- [ ] **Step 3: Update EN/TH strings**

Update these keys in both `en` and `th`:
- `add.auth.browser_session.panelBody`: dedicated browser profile, **Firefox Portable** first when bundled, otherwise Chromium-based; keep no-MFA-bypass / no-cookie-extraction statements.
- `add.auth.browser_session.point3`: provider session rules still apply on other computers; a saved Firefox profile may keep the session, but the provider may still ask to verify.
- `dashboard.attention.browser`: `"No Firefox Portable or Chromium-based browser detected — the dedicated browser cannot launch."` (Thai equivalent; include `Firefox Portable`).
- `security.browser.missing`: mention **Firefox Portable** next to `usb-key.exe` (`browsers\firefox`) or installing Edge/Chrome/Brave/Chromium, or setting `USBKEY_BROWSER_PATH`.
- `errors.browser_unavailable`: mention **Firefox Portable** setup, installed Chromium fallback, and `USBKEY_BROWSER_PATH`.
- `errors.recovery_required`: generalize to corrupted/other-account data **or a profile created by a different browser**, and tell the user to re-authenticate to create a fresh encrypted copy.
- Keep Thai strings in Thai script and use `Firefox Portable` verbatim (product name).

- [ ] **Step 4: Update documentation**

- `README.md`:
  - Update Browser session bullet and dedicated-browser backend paragraph for Firefox-first detection, args (`-profile`, `-no-remote`), Chromium fallback, lock markers, and cross-browser `recovery_required`.
  - Add a concise **"Portable Firefox for school/shared computers"** section: setup command (`scripts\portable-firefox\setup.ps1 -TargetDir E:\USBKEY\browsers\firefox`), one-time sign-in/save flow, cross-computer Launch flow, what works (console/profile-local cookies, saved profile travels) and what is not guaranteed (provider MFA/device/IP checks, school PC blocking USB executables, master password still required, plaintext workspace while open).
  - Update Known limitations items 2 and 4; add pinned/no-auto-update/manual-update and existing Chrome-profile re-auth notes.
  - Add a "Verification results (portable Firefox, executed 2026-12-27)" table placeholder to be filled with actual results in Task 5 (do not invent results; Task 5 fills it).
- `docs/BUILD_INSTRUCTIONS.md`: runtime table includes optional bundled Firefox 162.0.2 set up by the script; env var table (`USBKEY_BROWSER_PATH` accepts Firefox or Chromium, authoritative if set); runtime section describes detection order, Firefox args/prefs, Chromium fallback, lock markers, setup script and update process.
- `docs/SECURITY.md`:
  - Replace Chromium-only statements in trust boundary/section 5/6/9 with Firefox-first + Chromium fallback.
  - Add: Firefox stores cookies and NSS keys in the profile, so a saved Firefox profile can be restored on another PC where the provider accepts the session; Chromium cookies are OS-bound and won't carry across PCs; this is not an MFA/device-trust bypass. Existing Chromium-saved profiles are rejected with `recovery_required` under Firefox and must be re-authenticated.
  - Document Firefox prefs (`sessionstore` restores HTTPS session cookies), skip dirs/lock markers, and plaintext workspace/shared-host risk.
- `PRODUCT.md`: only adjust dedicated-browser mentions if they conflict with Firefox-first behavior.

- [ ] **Step 5: Run frontend checks**

Run in `E:\DATA`: `npm run typecheck`, `npx vitest run src/i18n/i18n.test.ts`, `npm test`, `npm run lint`
Expected: no TypeScript errors; i18n test passes; frontend suite passes (57 existing + 1 new); lint has 0 errors (existing warnings allowed).
Check `grep -R "Chromium-based browser" src` shows no stale user-facing claim that excludes Firefox Portable.

- [ ] **Step 6: Commit**

```powershell
git -C E:\DATA add src/i18n/index.tsx src/i18n/i18n.test.ts README.md docs/BUILD_INSTRUCTIONS.md docs/SECURITY.md PRODUCT.md
git -C E:\DATA commit -m "docs: explain Firefox Portable browser sessions and limits"
```

---

### Task 5: Full verification, release build, USB rollout, and push

**Files:**
- Modify: `E:\DATA\README.md` (verification table/results only)
- Modify: `E:\DATA\docs\superpowers\specs\2026-12-27-portable-firefox-design.md` (Status: Approved/Implemented if appropriate)
- Runtime delivery: `E:\USBKEY\usb-key.exe` (replace after backup), `E:\USBKEY\browsers\firefox\` (already from Task 3)

**Interfaces:**
- Consumes: all prior tasks; release exe at `E:\DATA\src-tauri\target\release\usb-key.exe`.
- Produces: verified release exe deployed on USB, updated docs, commits pushed to `origin/main`.

- [ ] **Step 1: Run the complete automated verification set**

In `E:\DATA\src-tauri`:
- `cargo fmt --check` (if it fails, run `cargo fmt` and include formatting changes in the commit)
- `cargo clippy --all-targets -- -D warnings`
- `cargo test --lib`
In `E:\DATA`:
- `npm run typecheck`
- `npm test`
- `npm run lint`
- `npm run build`

Expected: all pass (record exact counts; baseline before this work was 79 Rust tests and 57 frontend tests across 7 files). Fix any failure before building.

- [ ] **Step 2: Build release exe**

In `E:\DATA`: `npm run tauri build -- --no-bundle`
Expected: exit 0 and `src-tauri\target\release\usb-key.exe` updated (record build time/size). Do not skip this even if debug tests pass.

- [ ] **Step 3: Real Firefox launcher PID and cookie portability smoke tests**

Runtime: `E:\USBKEY\browsers\firefox\firefox.exe`; use temp profile dirs under `%TEMP%\opencode\usbkey-ff-smoke\`.

1. **Spawned PID / tree termination check:** run via PowerShell `Start-Process` with `-ArgumentList @('-profile', $profile, '-no-remote', $url)` (use a local `http://127.0.0.1` URL or `about:blank`; if `about:blank` fails URL parsing in app, use local server). After ~8 s check `Get-Process -Id $p.Id` and child processes; confirm the returned PID is alive (or document if Firefox hands off to another PID). Run `taskkill /PID <pid> /T /F`, confirm all related processes for that profile are gone. If the spawned PID is not the live browser process, stop and fix launcher/termination before proceeding; do not claim wipe safety until verified.
2. **Cookie portability check:** start a local Node HTTP server on `127.0.0.1` with `/set` (`Set-Cookie: usbkey_smoke=ok; Max-Age=3600; Path=/`) and `/check` (log `req.headers.cookie`). Launch extracted Firefox with `-profile <profileA> -no-remote --headless --screenshot <shot1.png> http://127.0.0.1:<port>/set`; wait for exit. Copy profileA to profileB (different directory), launch with profileB and `/check` via same headless screenshot command; assert server log for `/check` contains `usbkey_smoke=ok`. Clean up server/profile/temp shots. Record commands and result. (If `--screenshot` fails to flush cookies, retry with headed launch + wait for `/set` request + `taskkill /T /F` after server sees request, then relaunch profileB and inspect `/check` Cookie header.)

- [ ] **Step 4: Real release-app smoke with temporary data dir**

- Check `Get-Process usb-key -ErrorAction SilentlyContinue` first.
- Create/reset `%TEMP%\opencode\usbkey-smoke-data`; launch `E:\USBKEY\usb-key.exe` (the new exe will be copied there in Step 5; or temporarily launch the built release exe from `src-tauri\target\release`) with `USBKEY_DATA_DIR` pointing to the temp folder.
- Expected: process stays alive, temp `vault.db` created, window title appears. If UI automation/screenshot is available, open Security and confirm it shows `Firefox Portable`; if not, record the limitation and rely on Task 1 detection tests + deployed layout, and manually test Launch after copying. Do not touch `E:\USBKEY\usbkey-data`.
- Stop the smoke process and remove temp smoke data/workspaces afterwards.

- [ ] **Step 5: Back up old exe, deploy new exe, update README results**

- Ensure no running `usb-key.exe` from `E:\USBKEY` before replacing; if the user's app is running, do not kill it silently — report and either wait/ask or deploy after they close. Never touch `E:\USBKEY\usbkey-data`.
- Backup existing `E:\USBKEY\usb-key.exe` to `%TEMP%\opencode\usb-key-backup-<yyyyMMdd-HHmmss>.exe`; record size/hash.
- Copy `E:\DATA\src-tauri\target\release\usb-key.exe` to `E:\USBKEY\usb-key.exe`; record new size/timestamp/hash and confirm adjacent `browsers\firefox\firefox.exe` exists and `usbkey-data\vault.db` hash/size unchanged (or at least not modified by tooling).
- Fill README verification table with actual commands/results from Steps 1–5 (including honest "not verified" items: actual second computer, provider AI session acceptance, school policy allowing USB Firefox). Update spec status. Commit docs; include any formatting changes.

- [ ] **Step 6: Commit and push**

```powershell
git -C E:\DATA status --short
git -C E:\DATA add README.md docs/superpowers/specs/2026-12-27-portable-firefox-design.md
git -C E:\DATA commit -m "docs: record portable Firefox verification results"
git -C E:\DATA push origin main
```

If there are uncommitted code/plan files, add and commit them with clear messages before pushing; verify `git status --short` is clean and `git log --oneline -5` shows the new commits.

---

## Self-review notes (filled during planning)

- Spec coverage: design sections 1–5 map to Tasks 3, 1–2, 2, 4, 5 respectively; verification plan maps to Task 5 Step 3–4 plus automated checks.
- Type consistency: `BrowserKind` is defined in Task 1 and consumed in Task 2; `firefox()` exists in test support before Task 2 tests run; `open_profile_into_workspace` keeps its name with one added parameter; all copy keys already exist in `src/i18n/index.tsx`.
- Open implementation judgement left to builder: exact extraction directory layout from `msiexec /a` (locate `firefox.exe` recursively), exact PowerShell quoting, whether Firefox's spawned PID is the live main process, and whether headless screenshot flushes cookies (fallback documented in Task 5).
