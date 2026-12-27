# USB KEY — Identity Vault (PROJECT USB KEY)

A cross-platform, portable **secure website identity vault** built with **Rust + Tauri 2** and
**React + TypeScript + Tailwind CSS**. This repository contains the complete **Add Website**
feature plus the Vault, credential, browser-profile, session and registry systems it integrates
with.

> **Project provenance (important):** `E:\DATA` was empty and no pre-existing USB KEY codebase
> existed anywhere on the machine when this work started. The project was therefore created from
> scratch on a fresh Tauri 2 + React foundation that implements the brief's architecture,
> conventions and security requirements. Nothing from a prior codebase was available to preserve
> or rewrite. See `docs/superpowers/specs/2026-12-26-add-website-design.md`.

![Add Website preview](docs/screenshots/04-add-filled-account-auth-dark.png)

## What is implemented

### Add Website page (EN/TH, dark/light, edit mode)
- **Website information** — URL inspection (auto-suggested name, category, favicon based on a
  built-in directory; explicitly labelled as suggestions, not identity proof), canonical origin
  display, editable domain that rewrites the URL, manual editing, icon URL (HTTPS only), optional
  description with counter, duplicate detection, per-field errors shown on blur and submit.
- **Account configuration** — display name, username/email label, optional description, account
  colour + icon pickers, four authentication methods with dedicated panels:
  - *Browser session* — dedicated browser profile (bundled Firefox Portable preferred, Chromium fallback), encrypted archive in the Vault;
  - *Credential manager* — write-only password field with strength meter; encryption only while
    unlocked; Vault unlock CTA when locked;
  - *Passkey / WebAuthn* — honest compatibility explanation; no key material touched;
  - *Manual* — no secret stored.
- **Session settings** — auto-open, save profile in Vault, re-auth reminder, live read-only
  session availability, last authentication, profile association, and a clear disclaimer that
  local profile persistence ≠ remote provider session validity.
- **Security settings** — require Vault unlock, require auth before autofill, HTTPS enforcement
  (on by default), disable credential autofill, clear temporary workspace on exit, domain
  allowlist chip editor with entry validation and limits.
- **Live preview rail** — icon/name (or placeholder), normalized URL, domain, category, selected
  account, authentication method, security badges, security posture checklist, Vault status card;
  always derived from actual form state.
- **States** — initial empty, inspecting, recognized, not recognized, invalid URL/scheme,
  HTTPS-required, duplicate, credential required, Vault locked/uninitialized, USB disconnected,
  saving, success card (View in Registry / Launch now / Add another), failure callout with retry,
  recovery guidance, edit mode with locked URL/domain/auth-type and optional password replace.
- Full **Thai / English** localization, **dark-first** graphite/blue UI with a complete **light**
  theme, keyboard-friendly controls, ARIA wiring, focus rings and reduced-motion support.

### Integrated pages (all backed by real commands, no mock data)
- **Overview** — status strip, quick launch (auto-open sites), attention items (locked/not-set-up
  Vault, disconnected USB, unavailable browser, unavailable profiles), recent websites.
- **Website Registry** — search, category filter, status/auth/category badges, Launch,
  Sign in / re-auth, Save profile while pending, Edit, Delete with confirmation dialog.
- **Sessions** — per-account availability, last authenticated, last checked, profile id,
  provider-expiry-unknown disclosure, launch, re-authenticate, save profile, mark unavailable,
  and **Copy password** for Credential Manager accounts (re-authentication dialog showing the
  exact target origin; clipboard-only hand-off, never auto-fill or auto-submit).
- **Vault** — create master password, unlock, lock, emergency lock, clear temporary workspaces,
  crypto parameters, explicit protected/not-protected notes.
- **Security** — aggregate security posture per website, browser availability, threat-model and
  limitations list.

### Backend (Rust / Tauri 2)
- **Commands** (25): `inspect_website_url`, `validate_website`, `create_website`, `update_website`,
  `delete_website`, `get_website`, `list_websites`, `create_account`, `update_account`,
  `remove_account`, `get_session_status`, `mark_session_unavailable`, `launch_website`,
  `begin_website_authentication`, `save_authenticated_profile`, `vault_status`,
  `vault_initialize`, `vault_unlock`, `vault_lock`, `emergency_lock`, `usb_status`, `browser_info`,
  `app_status`, `copy_credential_to_clipboard`, `clear_temporary_workspaces`.
- **Modules**: `domain_validator`, `website_validator`, `website_registry`, `account_manager`,
  `credential_manager`, `authentication_manager`, `session_store`, `browser`,
  `vault_integration`, `usb`, `state`, `db`, `commands`, `models`, `error`.
- **Persistence**: SQLx + SQLite (`migrations/0001_init.sql`) with foreign keys, CHECK/UNIQUE
  constraints, indexes and transactional writes; WAL + `synchronous=FULL`.
- **Cryptography**: Argon2id (19 MiB, t=2, p=1 production; per-install random salt) + AES-256-GCM
  with per-record random 96-bit nonces and AAD binding ciphertext to website + account + domain.
- **Vault lifecycle**: in-memory zeroizing key; lock, emergency lock and USB disconnect terminate
  tracked browsers and wipe pending auth + all workspaces; normal exit zeroizes the key, terminates
  tracked browsers, removes workspaces for `clear_workspace_on_exit` websites and checkpoints the
  WAL (startup sweeps any remaining). A 2-second USB volume monitor locks everything when the
  drive disappears.
- **Dedicated browser**: prefers the bundled Firefox Portable at
  `<exe dir>\browsers\firefox\firefox.exe`; `USBKEY_BROWSER_PATH` overrides detection
  (authoritative, no silent fallback if missing); otherwise falls back to Edge/Chrome/Brave/
  Chromium, or returns an explicit `browser_unavailable` error. Firefox launches with
  `-profile <workspace> -no-remote <url>` and a rewritten `user.js` (session restore, no prompts/
  updates/telemetry); Chromium launches with `--user-data-dir=<workspace> --app=<url>`. Workspaces
  live under the OS temp directory (`<temp>/usbkey-workspaces/<account-id>/`), never on the USB
  volume. Each launched browser PID is tracked; on Windows Firefox's launcher stub spawns the live
  browser as a child and exits, so the app resolves that direct `firefox.exe` child PID via a
  bounded Toolhelp snapshot (≤3 s, stub-PID fallback). Lock/emergency lock/USB disconnect/normal
  exit terminate tracked browsers first (`taskkill /T /F` on Windows, `kill -TERM` elsewhere),
  then retry workspace removal and return `wipe_failed` rather than claiming success. Saving
  while a Chromium or Firefox root lock marker (`lockfile`/`Singleton*`,
  `parent.lock`/`.parentlock`/`lock`) is present returns `profile_in_use`. Profiles are archived
  (both browsers' caches/lock artifacts skipped), encrypted into `vault_blobs`, restored on launch
  only when the profile family matches the current browser, and swept at startup/lock/exit
  default. Corrupted, mixed or cross-browser profiles fail closed with `recovery_required` and are
  cleanly discarded during re-authentication.
- **Credential hand-off**: exact-origin check + HTTPS-only + mandatory master-password
  re-authentication by default + explicit clipboard copy; the copied secret is forgotten/cleared
  on lock, emergency lock, USB disconnect and exit, and auto-clears after 30 s if unchanged.
  Never returns plaintext to the frontend, never auto-submits.
- **Lifecycle hardening**: USB-absence guards on mutating commands and Vault unlock/initialize;
  edit mode applies website + settings + account + credential in one transaction; DB triggers
  enforce domain locking and last-account protection; startup reconciles stale pending sessions
  and sweeps temp workspaces.

## Repository layout

Workspace paths: decrypted browser workspaces are created under the OS temp directory
(`%TEMP%\usbkey-workspaces\<account-id>` on Windows), never on the USB volume. The portable
Vault database lives in the data directory (`usbkey-data\vault.db` beside the executable).

```
E:\DATA
├─ src/                              React + TypeScript frontend
│  ├─ App.tsx                        Shell: sidebar, top bar, status, emergency lock, routing
│  ├─ main.tsx                       Entry (loads dev-only preview bridge in DEV without Tauri)
│  ├─ styles.css                     Design tokens (dark/light) + base styles
│  ├─ i18n/                          EN/TH catalogs + provider + tests
│  ├─ lib/                           types, api wrappers, validation, errors, format, routes
│  ├─ state/AppContext.tsx           Status/websites/toast/unlock/launch providers + events
│  ├─ components/ui.tsx              Button, Field, inputs, Switch, Badge, Callout, Modal, Avatar
│  ├─ features/add-website/          Add Website page, sections, live preview, tests
│  ├─ features/dashboard|registry|sessions|vault|security/
│  ├─ dev/previewBridge.ts           DEV-only browser visual harness (excluded from prod build)
│  └─ test/                          Vitest setup, fixtures, provider helper
├─ src-tauri/
│  ├─ Cargo.toml, build.rs, tauri.conf.json, capabilities/default.json, icons/
│  ├─ migrations/0001_init.sql
│  └─ src/                           Rust modules + `feature_tests.rs` + `test_support.rs`
├─ docs/
│  ├─ SECURITY.md                    Threat model, crypto details, limitations
│  ├─ BUILD_INSTRUCTIONS.md          Prerequisites, commands, env vars
│  ├─ VISUAL_REVIEW.md               Screenshot index + findings fixed
│  ├─ screenshots/                   17 captured UI states (incl. real Tauri app launch)
│  └─ superpowers/specs|plans/       Design doc + implementation plan
├─ PRODUCT.md, DESIGN.md             Product context + design direction
├─ scripts/
│  ├─ gen-icons.mjs                 Deterministic brand icon generator
│  ├─ portable-firefox/             Pinned Firefox 162.0.2 runtime setup (USB key, not git)
│  └─ usbkey-autostart/             Optional Windows Startup watcher (auto-launch on USB insert)
└─ package.json, vite.config.ts, tsconfig.json, tailwind.config.js, eslint.config.js
```

## Quick start

```powershell
npm install
npm run tauri dev          # full desktop app
npm test                   # Vitest (frontend)
cd src-tauri; cargo test   # Rust unit + feature tests
```

Full prerequisites, cross-platform notes and build commands: [`docs/BUILD_INSTRUCTIONS.md`](docs/BUILD_INSTRUCTIONS.md).

Environment overrides: `USBKEY_DATA_DIR`, `USBKEY_BROWSER_PATH` (explicit Firefox or
Chromium-based executable; authoritative if set), `USBKEY_USB_ROOT`.
Default data dir: `usbkey-data` next to the executable (portable) or OS app-data dir.

### How sign-in works (important)

- **Browser session** does **not** log you in automatically and the username/email field is only
  a label. Click **Launch** → sign in to the site yourself inside the dedicated browser window
  that opens → **close that browser window** → open **Sessions** → **Save profile**. The encrypted
  profile is then stored in the Vault and restored on later launches. With Firefox Portable, a
  saved profile may also keep you signed in on another computer where the provider accepts the
  session; some providers may still ask for verification. If the browser window is still open,
  Save profile refuses with `profile_in_use` on purpose.
- **Credential manager** never auto-fills or auto-submits. After saving, open **Sessions** →
  **Copy password** → re-enter your master password → paste it into the sign-in page yourself.
- **Passkey** stays in your OS/hardware authenticator; USB KEY only opens the dedicated browser.
- **Manual** stores nothing; you type credentials each time.

### Portable Firefox for school/shared computers

Goal: plug the USB key into a classroom PC, unlock the Vault, and open your AI sites already
signed in — without typing site passwords on the shared computer or bringing a phone for MFA.

1. **One-time setup:** run the setup script from this repo (already applied to this USB key):
   `powershell -NoProfile -ExecutionPolicy Bypass -File "E:\DATA\scripts\portable-firefox\setup.ps1" -TargetDir "E:\USBKEY\browsers\firefox"`.
   It requires 7-Zip installed (or `-SevenZipPath`), verifies the pinned official Firefox 162.0.2
   MSI, extracts the runtime into `E:\USBKEY\browsers\firefox` without installing anything
   system-wide or needing admin rights, and adds `distribution\policies.json`. See
   [`scripts/portable-firefox/README.md`](scripts/portable-firefox/README.md) for update steps.
2. **On your trusted/home PC:** open USB KEY → unlock the Vault → register the site with
   **Browser session** → **Launch** (or **Re-authenticate**) → sign in inside the Firefox
   Portable window → close that window → **Sessions → Save profile**. Save again after any later
   re-login.
3. **On the classroom PC:** run `usb-key.exe` from the USB key → unlock the Vault → **Sessions →
   Launch**. The saved profile is decrypted into that PC's temp workspace for the browser session.
4. **What to expect**
   - Firefox keeps its cookie store inside the profile, unlike Chrome/Edge cookies that are
     machine-bound on Windows. A saved Firefox profile can therefore be restored on another PC
     and may remain logged in **if the provider accepts the session**.
   - **Not guaranteed:** providers may still require MFA, email/phone verification, or reject a
     new device/IP. USB KEY never bypasses MFA or device trust.
   - The USB KEY master password is still required to unlock the Vault before launch.
   - The profile is plaintext in the host's temp folder while the browser is open; lock/exit/USB
     removal wipes it. Shared PCs can be compromised by keyloggers/malware — this is a
     data-at-rest vault, not protection against an infected host.
   - Classroom PCs may block executables from removable drives by policy.
   - Firefox updates are disabled; update by changing the pinned version/hash in `setup.ps1` and
     rerunning with `-Force`.
   - Profiles saved earlier with Chrome/Edge must be re-authenticated once in Firefox
     (`recovery_required`); the reverse applies if the Firefox bundle is missing and Chromium is
     used instead.

### Troubleshooting

- A generic "local vault database could not complete the request" message is written with its
  exact context + SQLite reason to `%LOCALAPPDATA%\USBKEY\usbkey-errors.log` (never secrets or
  bound values). Close and reopen the app once, retry, and inspect that log if it recurs.
- The SQLite pool keeps one persistent connection for the app lifetime so WAL files are not
  closed/recreated while the app idles on removable exFAT drives.

### Auto-launch on USB insertion (optional, Windows personal use)

Windows blocks AutoRun from executing programs on removable drives, so the app does not start
by itself when the key is plugged in. For your own PC, [`scripts/usbkey-autostart/`](scripts/usbkey-autostart/README.md)
contains a small hidden Startup watcher that starts `<drive>\USBKEY\usb-key.exe` when the key
appears (and does nothing while it is already running). Install/uninstall for the current user:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "E:\DATA\scripts\usbkey-autostart\install-autostart.ps1"
powershell -NoProfile -ExecutionPolicy Bypass -File "E:\DATA\scripts\usbkey-autostart\uninstall-autostart.ps1"
```

It lives in `%LOCALAPPDATA%\USBKEY` + the Startup folder, needs no admin rights, and logs to
`%LOCALAPPDATA%\USBKEY\watcher.log`. It is a personal convenience only, not part of the app.
The release build is already copied to `E:\USBKEY\usb-key.exe`; its data lives in
`E:\USBKEY\usbkey-data` (created on first launch). Run the install command above once if you want
plug-in auto-launch on this PC.

## Security summary (details in `docs/SECURITY.md`)

- Argon2id-derived 32-byte key (memory-only, zeroized) → AES-256-GCM per-record encryption with
  nonce + AAD: `usbkey:v1:credential:{website}:{account}:{domain}` and
  `usbkey:v1:profile:{website}:{account}:{domain}`.
- HTTPS enforced by default; `javascript:`, `data:`, `file:`, `ftp:`… rejected; URL credentials,
  IP literals, local hosts, invalid TLDs rejected; IDNs normalized to punycode; mixed
  Latin+Cyrillic/Greek homograph domains rejected; allowlists use exact hosts or strict
  `*.suffix` label-boundary wildcards; `example.com.evil.test` never matches `example.com`.
- Secrets are never returned by any IPC command; write-only inputs have redacted `Debug`;
  credential hand-off only via re-authenticated clipboard copy on the exact registered origin.
- No MFA bypass, no cookie extraction from external browsers, no passkey export, no fabricated
  session expiry timestamps, no fake success responses.
- Database constraints + transactions; rollback verified when the Vault is locked; plaintext
  secret/cookie scans of `vault.db`/`-wal` in tests.

### Known limitations (full list in `docs/SECURITY.md` §9)
1. Metadata (site names, URLs, account labels, settings, timestamps) is plaintext SQLite.
2. Provider session validity is unknown; a saved Firefox profile can be restored on another PC
   but the provider may still require verification or reject the session.
3. Passkeys stay in the OS/hardware authenticator; USB KEY doesn't implement WebAuthn itself.
4. Dedicated browser prefers bundled Firefox Portable 162.0.2 (pinned, manual updates, profile
   format separate from Chromium) and falls back to an external Chromium-based browser with a
   private `--user-data-dir`; switching browser families requires re-authentication.
5. Workspace profile files are plaintext in the OS temp directory while the browser is open;
   startup/lock/emergency/USB-disconnect clean them up (a crash is swept on next launch).
6. Credential hand-off is clipboard-only (no in-browser autofill extension); the clipboard is
   cleared after 30 s if unchanged and on lock/disconnect/exit. The exact-origin check uses a
   caller-supplied origin — it is not observed from an open browser tab.
7. Homograph detection is script-mix based (Latin × Cyrillic/Greek/Cherokee), not the full
   Unicode confusables table; same-script lookalikes are not detected.
8. The domain allowlist/redirect validator is a stored backend policy API; the external
   dedicated browser performs its own redirect handling, so the allowlist is not a runtime
   navigation blocker inside that browser.
9. No TPM/Secure-Enclave binding, memory locking, in-app attempt rate limiting, cloud sync, or
   backup. Account username uniqueness is ASCII case-insensitive only; `list_websites` is N+1
   local queries.
10. Linux/macOS USB monitoring requires `USBKEY_USB_ROOT`; Windows monitors non-system drive
    letters but cannot detect a swapped volume reusing the same letter. Installed builds on the
    fixed system drive are not USB-monitored (`monitored=false`).
11. `src/dev/previewBridge.ts` is a dev-only visual harness, excluded from production builds.

## Tests

- **Rust** (`cargo test --lib`): domain/URL normalization, HTTPS, IDN, homograph (including
  Cherokee mix), allowlist/redirect/open-redirect matrix and HTTPS downgrade refusal;
  draft/account validation incl. unsafe bidi text & third-party icon host rejection; registry
  CRUD, duplicates (IDN case), domain lock, cascade delete, **single-transaction website+account
  edit rollback**, forced mid-transaction trigger failures rolling back every table, last-account
  DB trigger; account lifecycle & credential replacement; Vault KDF/encryption round-trips, AAD
  binding, tamper detection, lock lifecycle, tampered KDF-cost rejection; credential isolation,
  exact-origin/re-auth/autofill/HTTP-origin/disable/clipboard behavior, clipboard clear on lock
  and 1 s auto-clear timer; session metadata; Chromium and Firefox browser profile
  seal/restore/skip-caches/lock-marker refusal/browser-mismatch recovery/tamper; Firefox launch
  args, detection precedence and `user.js`; archive traversal, case-fold & Windows device-name
  rejection; USB disconnect/emergency lock/browser termination/workspace cleanup, startup sweep & pending reset;
  browser unavailable/launch failure paths; multi-instance restart persistence staying locked;
  secret redaction in Debug; DB/WAL plaintext scans.
- **Frontend** (Vitest + Testing Library): validation helpers, i18n catalog parity and
  interpolation, Add Website interaction suite (empty, inspect recognized/unknown/invalid,
  required errors, credential/passkey flows, allowlist, HTTPS toggle, full save payload,
  duplicate mapping, locked-Vault unlock flow, edit mode single-transaction payload, session
  metadata display), VaultForm setup/unlock, Registry launch/delete/search/save-profile/empty
  states/unlock-dialog prompt, Sessions (error+retry, copy-password re-auth dialog success and
  error paths, pending save, mark unavailable), and App shell (no premature "Connected" status,
  navigation, language/theme toggles, emergency-lock confirmation, skip link).

## Visual review

See [`docs/VISUAL_REVIEW.md`](docs/VISUAL_REVIEW.md) and `docs/screenshots/` (17 captures:
dark/light, EN/TH, empty/filled/duplicate/success, overview/registry/sessions/vault/security,
unlock dialog, narrow 1120 px layout, and the real built Tauri app's first-run window).

## Verification results (executed 2026-12-26 on Windows)

| Check | Command | Observed result |
|---|---|---|
| Rust formatting | `cargo fmt --check` (in `src-tauri`) | Passed (exit 0) after `cargo fmt` |
| Rust tests | `cargo test --lib` | **79 passed, 0 failed** |
| Rust lint | `cargo clippy --all-targets -- -D warnings` | Passed (0 warnings/errors) |
| TypeScript | `npm run typecheck` | Passed (no errors) |
| Frontend lint | `npm run lint` | 0 errors, 12 `react-refresh/only-export-components` warnings |
| Frontend tests | `npm test` | **7 files, 57 tests passed** |
| Production frontend build | `npm run build` | Succeeded (`dist/`; dev preview bridge absent from bundle) |
| Tauri debug build | `npx tauri build --debug --no-bundle` | Succeeded in 10m18s: `src-tauri/target/debug/usb-key.exe` (17.7 MB, embedded production frontend + icons) |
| Tauri **release** build | `npm run tauri build -- --no-bundle` | Succeeded in 19m46s: `src-tauri/target/release/usb-key.exe` (13.03 MB, optimized, no console) |
| Real-app smoke launch (debug + release) | started debug exe with temp `USBKEY_DATA_DIR`; launched release exe from `E:\USBKEY\usb-key.exe` with its default portable data dir | Processes stayed alive, window "USB KEY — Identity Vault" rendered the production UI, Google Chrome auto-detected, `vault.db` (+WAL/SHM) created, zero stderr; screenshot 17 |
| Portable layout on USB | copied release exe to `E:\USBKEY\usb-key.exe` | Launch created `E:\USBKEY\usbkey-data\vault.db` beside the exe; test data cleaned afterwards, exe kept |
| Auto-launch watcher (optional helper) | `usbkey-watcher.ps1 -DryRun` against `E:\USBKEY\usb-key.exe` | Detected the USB key exe on drive E: and logged "would launch" (not installed into Startup automatically) |

Not run here: full installer packaging (`npm run tauri build` without `--no-bundle`, i.e. NSIS/MSI),
code signing/notarization, and the GitHub Actions matrix in `.github/workflows/ci.yml` (no remote
runner executed from this machine).

Test totals: **136 automated tests** (79 Rust + 57 frontend). Browser-driven visual passes used
`docs/VISUAL_REVIEW.md`'s Playwright sessions against the dev server; they are UX evidence, not a
substitute for the automated suites above.

## Portable Firefox verification results (executed 2026-12-27)

| Check | Command / method | Observed result |
|---|---|---|
| Rust format, lint, tests | `cargo fmt --check`; `cargo clippy --all-targets -- -D warnings`; `cargo test --lib` (with `CARGO_TARGET_DIR` on local SSD) | fmt and clippy exit 0; **88 passed, 0 failed, 1 ignored** (manual real-Firefox test) |
| Manual real-Firefox launcher test | `USBKEY_BROWSER_PATH=E:\USBKEY\browsers\firefox\firefox.exe cargo test --lib real_firefox_launch_tracks_live_browser_pid_and_terminates_tree -- --ignored --test-threads=1 --nocapture` | Passed (1 test, 5.78 s on re-run after final fixes): launch returned the live main PID after the launcher stub exited; `terminate` stopped it |
| Frontend checks | `npm run typecheck`; `npm test`; `npm run lint`; `npm run build` | typecheck exit 0; **7 files, 58 tests passed**; lint 0 errors, 12 existing `react-refresh` warnings; production build succeeded (`dist/assets/index-6WhwCySA.js` 406.78 kB) |
| Portable Firefox setup | `scripts/portable-firefox/setup.ps1 -MsiPath <verified msi> -TargetDir E:\USBKEY\browsers\firefox` plus two negative runs | exit 0 with `OK Firefox 162.0.2 -> E:\USBKEY\browsers\firefox`; runtime 361.7 MB; bad-hash MSI and non-empty target without `-Force` both exited 1 with expected errors and left the target untouched |
| Real Firefox launch + cookie smoke | `ff-smoke2.cjs` (extracted Firefox 162.0.2, local HTTP server, async spawned processes; temp profiles under `%TEMP%\opencode\usbkey-ff-smoke`) | Launcher stub PID 31560 exited 0 at 2493 ms; live main PID 31052 (parent 31560) was alive and served the request (cold first request at 10.43 s); `taskkill /PID 31052 /T /F` left 0 matching processes. Headless `/set` exited 0 in 6.83 s and created `cookies.sqlite`; profile copied to a new directory; `/check` exited 0 in 5.71 s and sent `Cookie: usbkey_smoke=ok` |
| Final release build | `npm run tauri build -- --no-bundle` (final build after review fixes; `CARGO_TARGET_DIR` on local SSD) | exit 0 in 143.7 s; `usb-key.exe` 13,568,000 bytes; SHA-256 `5E2DA053D464BA59481212024A4214F5827B793E4424D09C0BF51E65BCB4B719`; deployed to `E:\USBKEY\usb-key.exe` (2026-12-27 18:28:50) |
| Release-app launch/wipe smoke | Deployed `E:\USBKEY\usb-key.exe` with temp `USBKEY_DATA_DIR`, WebView2 CDP `invoke`, bundled detection (no `USBKEY_BROWSER_PATH`); Firefox 162.0.2, account `f13c428c-…` | `browser_info = {available:true, name:"Firefox Portable", path:"E:\\USBKEY\\browsers\\firefox\\firefox.exe"}`; UI text contained `Firefox Portable`; temp Vault initialized; Browser-session site/account created; `begin_website_authentication` launched live Firefox main PID 30696 with `user.js` (`browser.startup.page=3`, `browser.sessionstore.privacy_level[_deferred]=0`, no level 1), `prefs.js` and `cookies.sqlite`; `clear_temporary_workspaces` returned `{cleared:1}`; after 3 s 0 matching Firefox processes and workspace gone; `vault_lock` returned `unlocked:false` |
| Release-app normal-exit smoke | Same app: `vault_unlock`, `begin_website_authentication` (live Firefox main PID 29920, cookie DB present), then `CloseMainWindow()` | `CloseMainWindow` returned true; app exited in 776 ms; 0 matching Firefox processes and workspace removed; 0 `usb-key.exe` / `firefox.exe` processes remained |
| User Vault untouched | `E:\USBKEY\usbkey-data\vault.db` before/after all smoke tests (smoke used a temp `USBKEY_DATA_DIR`) | unchanged: 135,168 bytes, last write 2026-12-27 17:48:54, SHA-256 `F919096E108C69D1029CE9302BBD23BF5777E03D8212C39FF4A40C5B6AC0E16E` (hash also verified unchanged immediately around the first deploy) |

**Issues found and fixed during real verification:**
- Firefox on Windows launches through a launcher stub that exits after ~2.5 s. The first implementation returned the stub PID, so tracked termination missed the live browser. Fixed in `browser.rs`: `resolve_firefox_main_pid` polls a Toolhelp snapshot (≤3 s, early exit when the stub exits) for the direct `firefox.exe` child and returns that live PID; target-specific `windows-sys 0.61` added; covered by the pure selection test and the ignored real-Firefox test above.
- The previous exit handler never called `kill_browsers()`. A dedicated Chrome window launched by the old exe (process tree rooted at PID 29880, parent old USB KEY PID 28948) stayed open and locked workspace `ffd8abb2-…`, which made `clear_temporary_workspaces` return `wipe_failed`. That old dedicated-Chrome tree was closed (9 processes; unrelated everyday browsers were left alone) and the stale temp workspace removed. Code fixed by `authentication_manager::cleanup_on_exit` (calls `state.kill_browsers()`, then `cleanup_workspaces_on_exit`, then `PRAGMA wal_checkpoint(TRUNCATE)`), used by `RunEvent::Exit` in `lib.rs`, with regression test `exit_cleanup_terminates_tracked_browsers_before_clearing_workspaces`.
- Setup extraction: official Firefox MSI is a wrapper. `msiexec /a` copied only the MSI and `msiexec /i EXTRACT_DIR=…` required elevation (exit 1603 / error 1925). The setup script uses 7-Zip to extract `Binary.WrappedExe` from the SHA-256-verified MSI and runs Mozilla's `/ExtractDir` extraction-only mode without admin rights.
- Final whole-branch review found two Important defects, fixed before the final build:
  - Firefox `browser.sessionstore.privacy_level[_deferred]` was `1`, which means **unencrypted-only** in Firefox and would drop session-only `Secure` cookies on HTTPS sites. Changed to `0` (store all sites), updated the `user.js` test and docs; the final release-app smoke verified both prefs are `0` and the old level-1 value is absent. Session-cookie restoration over a live HTTPS provider was not run here.
  - `browser_kind_for` scanned the full path for `firefox`, so a Chromium exe under a folder such as `C:\Users\firefox\…\chrome.exe` was treated as Firefox by the profile guard while the launcher ran Chromium. It now inspects only the display name and executable file name; regression tests cover Chromium paths under `firefox` parent directories.

**Not verified here:** an actual second physical computer or Windows user profile, classroom-PC group policy/executable restrictions, and real provider (ChatGPT/Claude/Gemini/etc.) session acceptance or MFA behavior. Cookie persistence was verified by copying a Firefox profile directory to a different path on this machine (persistent cookie smoke); provider-side session validity remains unknown. The old exe backup is at `%TEMP%\opencode\usb-key-backup-20261227-175003.exe`.
