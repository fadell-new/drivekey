# Build & Run Instructions — USB KEY

Targets: Windows 10/11 (primary, verified here), macOS 12+, Linux desktop distros with WebKitGTK.

## 1. Prerequisites

| Tool | Version used here | Notes |
|---|---|---|
| Node.js + npm | Node 24.20, npm 11.19 | Any Node ≥ 20 with npm works |
| Rust toolchain | rustc / cargo 1.99 (`stable-x86_64-pc-windows-msvc`) | Install via rustup; `cargo fmt` + `cargo clippy` components |
| Tauri CLI v2 | `@tauri-apps/cli` devDependency (npm) | Invoked with `npm run tauri …` |
| Platform build tools | Windows: MSVC Build Tools + Windows SDK; macOS: Xcode CLT; Linux: `libwebkit2gtk-4.1-dev`, `libgtk-3-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `patchelf`, `build-essential` | Tauri 2 requirements |
| WebView2 Runtime | Windows 10/11 | Preinstalled on Windows 11 |
| Chromium-based browser (fallback) | Microsoft Edge / Google Chrome / Brave / Chromium | Required only when bundled Firefox Portable is absent |
| 7-Zip (setup only) | 26.02 here; `7z.exe` on PATH or standard install | Needed by `scripts/portable-firefox/setup.ps1` to extract the hash-verified Firefox MSI without admin rights; pass `-SevenZipPath` if non-standard |
| Firefox Portable runtime | Official Firefox 162.0.2 extracted at `<exe dir>\browsers\firefox` | Preferred dedicated browser; set up with the script below (not committed to git) |
| SQLite | Bundled through `sqlx` (`libsqlite3-sys`) | No system SQLite needed |

## 2. Install dependencies

```powershell
cd E:\DATA        # or wherever the project lives
npm install
```

## 3. Development

```powershell
npm run tauri dev        # full desktop app (Vite + Rust backend, hot reload)
# or
npm run dev              # browser-only UI harness, see "Dev preview harness" below
```

Environment overrides:

| Variable | Purpose |
|---|---|
| `USBKEY_DATA_DIR` | Absolute path for the portable data folder (default: `<exe dir>\usbkey-data`, fallback OS app-data dir) |
| `USBKEY_BROWSER_PATH` | Explicit browser executable (Firefox or Chromium-based); authoritative — missing path reports unavailable instead of falling back |
| `USBKEY_USB_ROOT` | Volume root / mount point monitored for USB removal (e.g. `E:\`, `/media/user/USBKEY`) |

## 4. Verification commands (run all before shipping)

```powershell
# Backend
cd src-tauri
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test

# Frontend
cd ..
npm run typecheck        # tsc --noEmit
npm run lint             # eslint .
npm test                 # vitest run
npm run build            # tsc --noEmit && vite build

# Desktop binary (NSIS/MSI installers are optional; --no-bundle produces the executable only)
npm run tauri build -- --no-bundle
# Faster verification build (dev profile, no installers):
npx tauri build --debug --no-bundle
```

> Tip: the Rust `target/` directory is large (~1.5 GB+ on first build). If the project lives on a
> slow USB drive, set `CARGO_TARGET_DIR` to a fast local SSD path for development builds.

## 5. Production build notes

- `beforeBuildCommand` runs `npm run build`; `frontendDist` is `../dist`.
- `--no-bundle` builds `src-tauri/target/release/usb-key.exe` (Windows).
- Full installers (`npm run tauri build` without `--no-bundle`) additionally require the Tauri
  bundler tooling (WiX/NSIS on Windows, `cargo-bundle`/`dmg` on macOS, `appimage`/`deb` on Linux)
  and may download packaging tools on first use.
- The Rust library is built as `rlib` only (desktop). Add `cdylib`/`staticlib` crate types back in
  `src-tauri/Cargo.toml` if you later target mobile via `tauri android/ios`.

## 6. Dev preview harness (not production)

`src/main.tsx` loads `src/dev/previewBridge.ts` **only when `import.meta.env.DEV` is true and no
Tauri runtime exists**. It simulates Tauri IPC in a plain browser so the UI can be visually
reviewed at `http://127.0.0.1:1420/` (e.g. `?vault=locked`, `?vault=setup`, `?vault=emergency`,
`?vault=empty`). It is excluded from `npm run build` output and must never be treated as evidence
that the Rust backend works. A `Development preview data` banner is always shown while active.

## 7. Data directory layout (production)

```
<data dir>/
  vault.db            SQLite (WAL) — metadata + ciphertext blobs only
  vault.db-wal / -shm
```

Decrypted browser workspaces live only in the OS temp directory
(`%TEMP%\usbkey-workspaces\<account-id>` on Windows) and are swept at startup, lock, emergency
lock, USB disconnect and (by default) exit. `PRAGMA wal_checkpoint(TRUNCATE)` runs on clean exit.

`<data dir>` defaults to `usbkey-data` next to the executable (portable USB layout), falling back
to the OS app-data directory if that location is not writable.

## 7b. Windows USB monitoring

On Windows, `monitor_root` watches the drive root of `<data dir>` only when it is **not** the
system drive (`%SystemDrive%`, usually `C:`). Override with `USBKEY_USB_ROOT=E:\` (or a mount
point on Linux/macOS). Installed builds on the fixed system drive are not USB-monitored and the
app reports `usb.monitored = false`.

## 7c. Portable Firefox runtime (Windows)

- Runtime path: `<exe dir>\browsers\firefox\firefox.exe` (USB layout:
  `E:\USBKEY\browsers\firefox\firefox.exe`). The runtime is **not** committed to git.
- Setup: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\portable-firefox\setup.ps1 -TargetDir E:\USBKEY\browsers\firefox`
  (add `-MsiPath <file>` to reuse a cached MSI). The script verifies Firefox 162.0.2's pinned
  SHA-256, requires 7-Zip (`7z.exe`, or `-SevenZipPath`), extracts the embedded
  `Binary.WrappedExe` from the verified MSI, runs Mozilla's `/ExtractDir` extraction-only mode,
  copies the `core` runtime, writes `distribution\policies.json`, and verifies `firefox.exe` and
  `application.ini`. It needs no admin rights and does not install Firefox system-wide.
  (`msiexec /a` copies only the wrapper MSI; `msiexec /i EXTRACT_DIR=...` needs elevation.)
- Detection order: `USBKEY_BROWSER_PATH` when set (authoritative) → bundled
  `browsers\firefox\firefox.exe` → system Edge/Chrome/Brave/Chromium. Missing all →
  `browser_unavailable`.
- Launch: Firefox gets `-profile <workspace> -no-remote <url>`; before launch the app rewrites
  `<workspace>\user.js` (resume previous session, store all session cookies including `Secure`
  HTTPS ones via `browser.sessionstore.privacy_level[_deferred]=0`, no close/default-browser/
  update/telemetry/password-prompt prefs). Chromium fallback args are unchanged
  (`--user-data-dir`, `--app`). `distribution\policies.json` disables Firefox updates,
  telemetry, studies, onboarding/first-run pages and password-saving prompts.
- Firefox PID tracking on Windows: the top-level `firefox.exe` launcher stub creates the real
  browser process as a child and exits (~2.5 s). The app resolves the direct `firefox.exe` child
  via a bounded Toolhelp process snapshot (≤3 s, early exit when the stub exits, stub PID
  fallback) and returns that live PID, so lock/wipe termination kills the browser tree.
- Updates: pinned/manual. Change version/hash/URLs in `setup.ps1` and rerun with `-Force`.
  Auto-update stays disabled.
- Profile archives: Firefox caches and lock artifacts (`cache2`, `startupCache`, `crashes`,
  `minidumps`, `saved-telemetry-pings`, `shader-cache`, `thumbnails`; root
  `parent.lock`/`.parentlock`/`lock`) are skipped/refused like Chromium markers. Restoring
  requires the saved profile family to match the active browser (`cookies.sqlite`/`prefs.js`/
  `key4.db` for Firefox; `Local State`/`Default` for Chromium); mismatches return
  `recovery_required` and are discarded by Re-authenticate.

## 8. Runtime requirements & known build issues

- A dedicated browser is required for browser sessions/passkey/manual launch: bundled Firefox
  Portable (preferred) or a Chromium-based fallback; if none is found the backend returns
  `browser_unavailable` and the UI explains what to install/set up.
- The dedicated browser is a normal external browser window with a separate profile, not an
  embedded engine: Firefox uses `-profile <workspace> -no-remote <url>`; Chromium uses
  `--user-data-dir=<workspace> --app=<url>`.
- On Windows, closing the dedicated browser window before pressing **Save profile** avoids
  `profile_in_use` errors from locked profile files (Chromium root markers; Firefox
  `parent.lock`/`.parentlock`/`lock`).
- Profiles saved by one browser family are rejected under another (`recovery_required`); the
  user re-authenticates in the active browser. Providers may still require verification when a
  Firefox profile is restored on another computer.
- Normal app exit (`cleanup_on_exit`, called from `RunEvent::Exit`) zeroizes the Vault key, clears
  pending/clipboard state, calls `state.kill_browsers()` on tracked browser processes, removes
  workspaces for `clear_workspace_on_exit=true` websites and checkpoints the WAL; `false` websites
  keep their workspace until the next startup sweep/lock. Regression test:
  `exit_cleanup_terminates_tracked_browsers_before_clearing_workspaces`.
- Manual real-Firefox launcher/termination check (Windows, opens a Firefox window for ~4 s):

  ```powershell
  $env:USBKEY_BROWSER_PATH = "E:\USBKEY\browsers\firefox\firefox.exe"
  $env:CARGO_TARGET_DIR = "C:\path\to\fast\target"   # optional; avoid exFAT build cache
  cargo test --lib real_firefox_launch_tracks_live_browser_pid_and_terminates_tree -- --ignored --test-threads=1 --nocapture
  ```
