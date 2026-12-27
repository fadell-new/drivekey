# USB KEY — Product Context

> Derived solely from the explicit 2026-12-26 feature brief; no pre-existing repository or
> product documentation was present in `E:\DATA` (assumption labelled per Impeccable `init`).

## Product

**USB KEY Identity Vault** — a cross-platform portable secure browser companion. People register
websites on their trusted computer, sign in through USB KEY's dedicated browser, and keep
supported browser profiles and (optionally) credentials encrypted in a Vault on their USB key.
The dedicated browser prefers a bundled Firefox Portable runtime (Chromium fallback), so a saved
Firefox profile can be carried to another computer where the provider accepts the session.

## Users & scene

Privacy-conscious desktop users managing multiple accounts (work, finance, social) across
computers. Primary scene: a calm, focused desktop session at a trusted computer, dark-first
interface, mouse + keyboard, Thai or English.

## Core jobs

1. Add a website with accurate, validated metadata and one account.
2. Choose how authentication works: dedicated browser session, encrypted credential, passkey
   (handled by OS/hardware authenticator) or manual sign-in.
3. Configure session + security behaviour per website.
4. See an honest live preview of what is being saved.
5. Later: launch saved profiles, re-authenticate, save updated profiles, manage sessions.

## Truthfulness constraints (non-negotiable)

- Never claim provider sessions are guaranteed across devices. "Available" means a local
  encrypted profile was saved — remote session validity is `unknown`. A saved Firefox profile may
  keep a session on another computer, but the provider may still require MFA or other verification.
- Passkeys are never exported; USB KEY only opens the dedicated browser.
- No cookie extraction from unrelated browsers, no MFA bypass, no silent autofill/submission.
- Secrets never travel back to the frontend; credential hand-off is an explicit, re-authenticated
  clipboard copy on the exact registered origin.

## Scope of this delivery

Add Website (EN/TH, edit mode) + working Dashboard, Website Registry, Sessions, Vault and
Security pages on a fresh Tauri 2 + React/TS/Tailwind + SQLx/SQLite foundation.
