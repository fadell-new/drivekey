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
| Chromium-based browser | Microsoft Edge / Google Chrome / Brave / Chromium | Required at runtime for dedicated browser sessions |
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
| `USBKEY_BROWSER_PATH` | Explicit Chromium-based browser executable |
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

## 8. Runtime requirements & known build issues

- A Chromium-based browser is required for browser sessions/passkey/manual launch; if none is
  found the backend returns `browser_unavailable` and the UI explains what to install.
- The dedicated browser uses `--user-data-dir=<workspace>` and `--app=<url>`; it is a normal
  browser window with a separate profile, not an embedded engine.
- On Windows, closing the dedicated browser window before pressing **Save profile** avoids
  `profile_in_use` errors from locked profile files.
