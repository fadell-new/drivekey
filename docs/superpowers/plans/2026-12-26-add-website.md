# Add Website Implementation Plan

> For agentic workers: execute tasks in order. Steps use checkbox syntax.

**Goal:** Ship the complete Add Website feature for PROJECT USB KEY on a Tauri 2 + React stack, with a real encrypted vault, SQLite persistence, domain validation, browser profile sealing, and tested UI.

**Architecture:** Rust service modules behind thin Tauri commands (`src-tauri/src`), SQLx SQLite migrations, Argon2id + AES-256-GCM vault. React + TypeScript + Tailwind UI with i18n (EN/TH), live preview, and functional Dashboard/Registry/Sessions/Vault/Security pages.

**Tech stack:** Rust 1.99, Tauri 2, Tokio, Serde, SQLx (SQLite), aes-gcm, argon2, url/idna; React 18, Vite, TypeScript, Tailwind 3, Vitest + Testing Library, ESLint 9.

## Global constraints
- No plaintext secrets in DB, logs, IPC responses, or frontend state after submit.
- Never auto-submit credentials; never extract cookies from unrelated browsers; never bypass MFA.
- Backend validation is authoritative; errors are typed `{ code, message, field?, details? }`.
- All UI strings localized EN/TH; dark-first with full light theme.
- No completion claims without fresh commands run.

## Task 1: Scaffold + backend core
- Files: `package.json`, Vite/TS/Tailwind/ESLint/Vitest config, `src-tauri/{Cargo.toml,build.rs,tauri.conf.json,capabilities/default.json,icons/*,migrations/0001_init.sql}`.
- Implement `error`, `models`, `domain_validator`, `website_validator`, `vault_integration`, `db`, `state`.
- Tests: URL normalization, HTTPS, IDN, homograph, allowlist, redirects, vault roundtrip/tamper/lock.

## Task 2: Backend feature modules + commands
- Implement `website_registry`, `account_manager`, `credential_manager`, `session_store`, `browser`, `authentication_manager`, `usb`, `commands`, `lib.rs`, `main.rs`.
- Tests: create/list/update/delete, duplicates, transaction rollback when vault locked, credential isolation (ciphertext differs, cross-account AAD fails), clipboard hand-off re-auth, session metadata, profile seal/restore, workspace traversal rejection, USB disconnect locks vault, fake launcher flows.

## Task 3: Frontend foundation
- i18n EN/TH, types, api wrappers, formatting, validation helpers, theme, AppState context, Tauri events.
- UI primitives: Button, Field, Switch, Badge, Modal, Logo, Spinner.

## Task 4: Add Website page
- Sections A–D, URL inspection states, validation on blur/submit, auth-specific panels, live preview, vault-locked inline unlock, success/failure states, edit mode.

## Task 5: Integrated pages
- Dashboard, Registry (search/filter/launch/edit/delete), Sessions (status, launch, re-auth, save profile, mark unavailable), Vault (init/unlock/lock/emergency/clear workspaces), Security overview.

## Task 6: Tests + docs
- Frontend unit + interaction tests; README, threat model, build instructions, visual review, screenshots.
- Run `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run tauri build -- --no-bundle`.

## Task 7: Sub-agent reviews (A–F) and fixes
- UI/UX, Rust architecture, crypto/security, domain/phishing, DB integrity, integration/testing. Fix critical/high findings, re-run checks.

## Review focus
- `https://example.com.evil.test` must never match `example.com`.
- Ciphertext swapped between accounts/domains must fail decryption (AAD binding).
- Vault-locked create with credential must leave zero DB rows.
- Browser profile archive with `../` entries must never be written.
- USB disconnect / emergency lock must zeroize the key and clear workspaces.
