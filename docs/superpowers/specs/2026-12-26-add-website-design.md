# USB KEY — Add Website Feature Design

Date: 2026-12-26
Status: Implemented in the same session (no pre-existing repository was present in `E:\DATA`)

## Context

`E:\DATA` was empty. There was no existing PROJECT USB KEY codebase anywhere on the machine
(searched user profile, Desktop, Documents, Downloads, and D:\). The feature is therefore
implemented on a fresh Tauri 2 + React + TypeScript + Tailwind foundation that establishes the
USB KEY architecture described in the brief. All modules are split so an existing USB KEY codebase
could adopt them with minimal adaptation.

## Intent

Let a user register a website on their trusted computer, authenticate through USB KEY's dedicated
browser, and store an encrypted browser profile in the Vault for reuse on other compatible
computers. Never promise remote session validity, never export non-exportable passkeys, never
extract cookies from unrelated browsers, never bypass MFA.

## Architecture

- **Backend (Rust / Tauri 2 / Tokio / SQLx SQLite)**
  - `domain_validator` — WHATWG URL parsing, HTTPS default, IDNA/punycode, IP/local rejection,
    homograph (mixed-script) rejection, exact-origin and hostname-boundary allowlist matching,
    safe redirect validation.
  - `website_validator` — pure draft validation + built-in brand directory for suggestions.
  - `website_registry` — website/settings CRUD with duplicate detection, transactions, cascades.
  - `account_manager` — accounts per website, duplicate identity prevention, credential linkage.
  - `vault_integration` — Argon2id key derivation, AES-256-GCM seal/open with AAD, lock/unlock.
  - `credential_manager` — encrypted password storage (AAD bound to website+account+domain) and
    user-authorized, re-authenticated clipboard handoff (never auto-submits).
  - `session_store` — local session metadata (availability, last authenticated/checked).
  - `authentication_manager` / `browser` — dedicated Chromium-based browser profile launcher,
    workspaces, profile archive sealing/restoring, explicit errors when no browser is available.
  - `usb` — volume-root availability monitor; disconnect locks the vault and clears workspaces.
  - `state` / `commands` — shared AppState, emergency lock, typed Tauri commands.

- **Frontend (React / TypeScript / Tailwind)**
  - App shell with Dashboard, Add Website, Website Registry, Sessions, Vault, Security, global
    vault unlock dialog, USB/vault status pills, Emergency Lock, Thai/English i18n, dark/light theme.
  - Add Website: 4 sections, live preview, inline inspection, validation on blur/submit, complete
    loading/empty/success/warning/error states, edit mode reuse.
  - Other pages are functional against the backend (no mock data).

## Data model (SQLite)

`websites` (unique domain + origin), `website_settings`, `accounts`, `session_metadata`,
`vault_meta`, `vault_secrets`, `vault_blobs`. Secrets and browser profile blobs live only as
AES-256-GCM ciphertext in `vault_secrets` / `vault_blobs`; the database is never logged.

## Security decisions

- HTTPS enforced by default; HTTP only when the user explicitly disables HTTPS enforcement.
- URL credentials, IP literals, single-label hosts, `.local`/`.internal` rejected.
- Mixed Latin+Cyrillic/Greek domains rejected as homograph suspected.
- Allowlist entries are exact hostnames or strict `*.suffix` wildcards (label boundary).
- Vault: Argon2id (19 MiB, t=2, p=1 in production), 16-byte random salt, 12-byte AES-GCM nonces,
  unique AAD per secret/profile binding website, account, and domain.
- Secrets never returned by any IPC command; only metadata leaves Rust. Credential handoff copies
  to the OS clipboard only after master-password re-authentication + exact-origin check.
- Browser profiles are stored as encrypted archives in the Vault. Decrypted workspace exists only
  while in use and is cleared on lock, emergency lock, USB disconnect, and (by default) exit.

## Limitations (documented in-app and in README)

- Remote provider session validity cannot be checked; "available" means a local profile was saved.
- Passkeys stay in the OS/browser/hardware authenticator; USB KEY never exports them.
- Dedicated browser is a separate Chromium-based profile (`--user-data-dir`), not a custom engine.
- Credential autofill is a user-triggered clipboard copy; automatic form filling/submission is not
  performed.
- Workspace files are plaintext on disk while the browser is open; DACL/OS protections apply.
- Database metadata (site names, account labels) is not encrypted; secrets/blobs are.

## Approaches considered

1. Tauri WebviewWindow for the site session — rejected: no per-site profile isolation/persistence
   control, cookie partition not exportable as a portable profile.
2. External Chromium browser with dedicated `--user-data-dir` and encrypted vault archive — chosen:
   portable, real profile persistence, no cookie extraction from user's browsers.
3. Embedded Chromium (CEF) — rejected: massive dependency, not feasible for this project size.
