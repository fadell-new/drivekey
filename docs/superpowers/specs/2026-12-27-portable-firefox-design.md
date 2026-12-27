# Portable Firefox for Cross-Computer Browser Sessions — Design

Date: 2026-12-27
Status: Approved 2026-12-27; implemented (see Implementation notes at the end)
Scope: Windows 10/11 primary; existing macOS/Linux fallbacks remain unchanged.

## Intent

The user carries the USB key to classroom computers to use AI websites (ChatGPT, Claude,
Gemini, etc.) without signing in again, without typing site passwords on shared computers, and
without bringing a phone for MFA. The current dedicated-browser flow saves the whole browser
profile in the encrypted Vault, but it uses installed Chrome/Edge. Those cookies are encrypted
with Windows-machine-bound keys (DPAPI / App-Bound Encryption), so restoring a profile on another
computer usually loses the login.

Goal: make the saved browser profile portable across computers by using a browser whose session
state lives entirely in its profile, while keeping the Vault encryption, workspace wipe, and
explicit save flow unchanged.

## Success criteria

1. On the first computer, the user opens a website in USB KEY's dedicated browser (Firefox),
   signs in normally, closes the Firefox window, and saves the profile from Sessions.
2. On a different Windows computer, with the same USB key, the user unlocks the Vault, launches
   the same account, and the site receives the existing cookies/session state without the user
   typing the site password.
3. Login persistence is never promised: if a provider requires MFA/re-verification or rejects
   the session, the app reports local profile status only (`available` = saved locally) and lets
   the user sign in again.
4. Existing Vault data, account records, Chromium fallback, lock/emergency-lock/USB-removal
   cleanup, archive encryption, and 512 MB / 20,000-file limits keep working.
5. No MFA/device-trust bypass, no cookie extraction from everyday browsers, no plaintext profile
   stored on the USB key, and no Firefox binary committed to the GitHub repository.

## Non-goals

- Bypassing provider MFA, passkeys, device binding, IP checks, or bot/risk challenges.
- Auto-unlocking the Vault: the user still types the USB KEY master password on each unlock.
- Installing Firefox or anything else system-wide on school computers.
- Cloud sync or backups.
- Guaranteeing a specific provider (ChatGPT/Google/etc.) accepts a moved session.
- Supporting Chrome/Edge profiles saved before this change inside Firefox; those must be
  re-authenticated once in Firefox.

## Findings and constraints

- Chrome/Edge cookie stores are machine-bound on Windows; Firefox keeps cookies (`cookies.sqlite`)
  and its NSS key material (`key4.db`) inside the profile, making profile relocation viable.
  Mozilla documents backing up/restoring a Firefox profile folder.
- The official Firefox 162.0.2 Windows installer (MSI) is already downloaded in the session temp
  folder. Local SHA-256 `0f25fa442dfa9a254377391caee30987296dd4c7d5cbd1c84b6df8f5b63b2489`
  matches Mozilla's published `SHA256SUMS` for `win64/en-US/Firefox Setup 162.0.2.msi`.
- Firefox is MPL-2.0; the runtime stays outside the repo on the USB key, with its license file.
- The current app launches a browser from `src-tauri/src/browser.rs` and handles profile
  archive/restore in `src-tauri/src/authentication_manager.rs`.
- Workspaces are decrypted into the OS temp directory (`%TEMP%\usbkey-workspaces\<account-id>`)
  and are never written to the USB key while in use.
- `E:\USBKEY` contains `usb-key.exe` and `usbkey-data\vault.db`; 47+ GB free on the volume.

## Approaches considered

1. **Bundled portable Firefox next to the app on the USB key (chosen).** Use official Firefox
   binaries extracted into `E:\USBKEY\browsers\firefox`, launched with a per-account `-profile`
   workspace. Keeps profiles self-contained and executable without installation. Trade-off:
   ~200-300 MB on the USB key, manual pinned updates, and provider re-verification may still
   occur.
2. **Remote into a home PC.** Session stays on the home computer. Rejected: home PC must remain
   on and reachable, classroom networks often block remote-desktop traffic, and remote access
   itself needs authentication.
3. **Keep Chrome/Edge + copy passwords/passkeys.** Does not meet the goal of opening sites
   already signed in without typing passwords; Chromium cookie state still breaks across PCs and
   passkeys cannot be exported.

## Chosen design

### 1. Bundled runtime and reproducible setup

- Runtime path: `<directory of usb-key.exe>\browsers\firefox\firefox.exe`.
- New PowerShell script `scripts/portable-firefox/setup.ps1`:
  - pins Firefox 162.0.2 and the expected SHA-256 above;
  - downloads the MSI from Mozilla's release directory (or accepts `-MsiPath` for an existing
    verified MSI), verifies SHA-256, and aborts on mismatch;
  - verifies the official MSI is the thin-wrapper format, uses 7-Zip (`7z.exe` or
    `-SevenZipPath`) to extract its embedded `Binary.WrappedExe`, and runs that component in
    Mozilla's `/ExtractDir` extraction-only mode into a temp folder; never runs a normal system
    install (implementation note: `msiexec /a` copies only the wrapper MSI and `msiexec /i
    EXTRACT_DIR=...` needs admin elevation, so both were rejected for the non-admin setup script);
  - copies the extracted Firefox `core` runtime files to `-TargetDir` (must end in a folder named
    `firefox`), writes `distribution/policies.json`
    (disable app update, telemetry, studies, password saving prompts, default-browser prompt,
    onboarding/first-run pages), verifies `firefox.exe` exists, and reports version/size;
  - refuses a non-empty existing target unless `-Force`, and contains no secrets.
- `.gitignore`/repo never contain the Firefox runtime; docs contain the exact setup command.
- Manual updates: rerun the script with a newer pinned version/hash. Auto-update stays disabled
  so school-PC writes outside the profile are avoided.

### 2. Browser detection and launch (`browser.rs`)

- Internal browser kind: `Firefox` vs `Chromium`. `BrowserInfo` DTO stays
  `{ available, name, path }`.
- Detection order:
  1. `USBKEY_BROWSER_PATH` when set (classify by executable name, e.g. `firefox.exe`);
  2. bundled Firefox at `<exe dir>\browsers\firefox\firefox.exe`;
  3. existing system Chromium candidates (Edge, Chrome, Brave, Chromium).
- Bundled name shown to the UI: `Firefox Portable`.
- Firefox launch: `-profile <workspace> -no-remote <url>` (exact flags verified against the
  real extracted Firefox 162 during implementation; no private mode, no remote-debugging flags,
  no password arguments). Chromium launch args remain unchanged (`--user-data-dir`, `--app`,
  `--no-first-run`, `--no-default-browser-check`, `--disable-sync`).
- URL allow-check (`https://` / `http://` only) stays before spawning.
- Before every Firefox launch, write a `user.js` into the workspace with deterministic prefs:
  skip default-browser/onboarding prompts, disable password saving, disable telemetry/studies,
  disable update checks, avoid close prompts, and enable session restore with
  `browser.sessionstore.privacy_level[_deferred]=0` so session-only auth cookies for all sites
  (including `Secure` HTTPS cookies; `1` means unencrypted-only) are preserved by sessionstore.
  Re-applied on every launch so restored profiles pick up app-controlled prefs.
- Process lifecycle: register the spawned PID as today. No new cleanup path unless real testing
  shows Firefox's spawned PID is not the live browser process; then track the instance by its
  unique profile command line without killing unrelated Firefox windows.

### 3. Profile archive and restore (`authentication_manager.rs`)

- Add Firefox root lock markers (`parent.lock`, `lock`, `.parentlock`) alongside Chromium
  markers; any present means `profile_in_use`.
- Extend nested skip artifacts with Firefox cache/telemetry/crash/lock locations observed in a
  real profile (e.g. `cache2`, `startupCache`, `crashreports`, `minidumps`,
  `saved-telemetry-pings`, browser lock files); never skip `cookies.sqlite`, `prefs.js`,
  `sessionstore.jsonlz4`, `storage/`, `key4.db`, or `logins.json`.
- Keep archive magic/format, AAD, AES-256-GCM sealing, and limits unchanged. Existing saved
  profiles remain readable.
- Browser compatibility guard: when restoring a saved profile under Firefox, verify Firefox
  profile markers are present (e.g. `cookies.sqlite`/`prefs.js`). If the saved archive is a
  Chromium profile, do not launch a misleading blank Firefox session: return the existing
  `recovery_required` path so **Re-authenticate** discards the incompatible profile and creates
  a fresh Firefox profile. Fresh (unsaved) sessions are unaffected.

### 4. UI copy and docs

- No new screens or flows. Sessions behavior stays: Launch → sign in (first time) → close window
  → Save profile. Re-authenticate creates a fresh Firefox profile if needed.
- Update EN/TH strings that currently claim the dedicated browser is Chromium-only (Add Website
  browser-session panel, Security page, launch/error messages, `browser_unavailable` text) to
  describe the dedicated browser (bundled Firefox preferred; Chromium fallback).
- Document in README: one-time setup, first sign-in, save, school-PC usage, what is guaranteed
  vs not (session cookies may be portable; providers can still demand verification; master
  password is still required; profiles are plaintext in host temp while open).
- Update `docs/SECURITY.md` and `docs/BUILD_INSTRUCTIONS.md` for Firefox launch/profile rules,
  machine-bound Chromium vs profile-local Firefox storage, setup script, and limitations.

### 5. Delivery and rollout

- Implement, run backend/frontend test and lint suites, then build release exe
  (`npm run tauri build -- --no-bundle`).
- Back up the current `E:\USBKEY\usb-key.exe` outside the USB key, install the new exe at
  `E:\USBKEY\usb-key.exe`, and place Firefox at `E:\USBKEY\browsers\firefox` via the setup
  script. Leave `E:\USBKEY\usbkey-data` untouched.
- Commit code/docs (not binaries) and push to `https://github.com/fadell-new/drivekey` main.

## Verification plan

- Rust unit tests: Firefox/Chromium classification and detection precedence; Firefox launch
  args; URL rejection; `user.js` contents/idempotence; Firefox lock markers produce
  `profile_in_use`; Firefox cache dirs are skipped while cookies/sessionstore are kept;
  incompatible Chromium archive under Firefox follows the `recovery_required` path.
- Existing checks: `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`,
  `cargo test --lib` (baseline 79 passing), `npm run typecheck`, `npm run lint`, `npm test`
  (baseline 57 passing), `npm run build` if UI strings change.
- Real Firefox smoke test (manual, outside normal test suite): launch extracted Firefox with an
  explicit profile; serve a local test endpoint that sets a cookie; close Firefox; copy the
  profile folder to a different path; relaunch and confirm the server receives the cookie from
  the copied profile. Record exact commands/results.
- Real release-app smoke test with a temporary `USBKEY_DATA_DIR`: app starts, reports
  `Firefox Portable`, launches it with the decrypted workspace, and lock/wipe terminates the
  Firefox process tree and removes the workspace. Confirm the real Vault on
  `E:\USBKEY\usbkey-data` is unchanged.
- Report residual gap: actual second physical computer and provider-side session acceptance
  cannot be verified here; the user must test their real AI sites on the classroom PC.

## Risks and limitations

- Provider-side risk checks, IP/device changes, or MFA challenges can still force a fresh
  login. No software can bypass that.
- School group policy may block executables from removable drives; untestable here.
- Plaintext profile and master-password keystrokes exist on a shared host while in use; a
  compromised school PC can steal sessions regardless of browser choice.
- Firefox composition/updated versions may change profile/cookie formats; runtime is pinned and
  manually updated.
- Cross-version restore of Firefox profiles is not guaranteed for every future Firefox release;
  if a site logs out, re-authenticate and save again.

## Implementation notes (2026-12-27)

- **Runtime extraction:** the official Firefox MSI is a wrapper around `Binary.WrappedExe` +
  `setup.cab`. `msiexec /a` copies only the wrapper MSI, and `msiexec /i ... EXTRACT_DIR=... /qn`
  fails without elevation (exit 1603 / Windows Installer error 1925). The setup script instead
  uses 7-Zip to extract `Binary.WrappedExe` from the SHA-256-verified MSI and runs it in Mozilla's
  `/ExtractDir` mode into a temp folder (no admin, exit 0 verified), then copies the extracted
  `core` runtime to `<target>` and writes `distribution\policies.json`. It refuses targets that
  do not end in `firefox`; spaced temp paths use the 8.3 short path because the extractor rejects
  quoted paths. Extracted runtime size is ~362 MB; no standalone license file exists in `core`
  (license is available via `about:license`; README records MPL-2.0 and the verified MSI hash).
- **Live Firefox PID tracking:** Firefox 162 on Windows launches through a temporary launcher
  stub that spawns the real browser process as a child and exits with code 0 after ~2.5 s. The
  first implementation returned the stub PID, so lock/wipe termination missed the live browser.
  The launcher now polls Windows Toolhelp snapshots (via target-specific `windows-sys 0.61`) for
  the direct `firefox.exe` child of the stub (up to 3 s, early exit when the stub exits, stub PID
  fallback). Verified by an ignored real-Firefox Rust test and real process/termination logs:
  stub PID 31560 exited at 2.49 s; tracked main PID 31052 survived; `taskkill /PID 31052 /T /F`
  left zero matching processes.
- **Real cookie smoke:** headless Firefox 162 set `usbkey_smoke=ok` on
  `http://127.0.0.1:<port>/set` (exit 0, `cookies.sqlite` created), the profile folder was copied
  to a new directory, and a second headless launch on `/check` sent
  `Cookie: usbkey_smoke=ok` (exit 0). This proves Firefox profile-local cookie portability across
  paths; real provider acceptance on a second physical computer remains unverified.
- **Normal exit cleanup verified in a real app:** `RunEvent::Exit` previously zeroized the key and
  removed opted-in workspaces without calling `kill_browsers()`, so closing USB KEY left a tracked
  dedicated browser running and holding its workspace. The real-app exit smoke caught a stray
  Chrome window from the old exe blocking `clear_temporary_workspaces`. Fixed by adding
  `authentication_manager::cleanup_on_exit` (`state.kill_browsers()` → `cleanup_workspaces_on_exit`
  → WAL checkpoint) and calling it from `RunEvent::Exit`; regression test
  `exit_cleanup_terminates_tracked_browsers_before_clearing_workspaces` covers the sequence, and
  the release-app test confirmed `CloseMainWindow()` exited the app in 1035 ms with 0 Firefox
  processes and no workspace left.
- **Cold start:** first launch from the exFAT USB runtime took ~10.4 s before the local page
  request (warm test launches ~5–7 s); tests/smoke should allow >10 s on first run.
