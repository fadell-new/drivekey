# USB KEY — Threat Model & Security Notes

Scope: the **Add Website** feature and the Vault, credential, browser-profile and session services
it relies on. This is a defensive design document, not a penetration-test report.

## 1. Assets

| Asset | Where it lives | Protection |
|---|---|---|
| Vault master password | Never stored | User memory only |
| Derived Vault key (32 bytes) | RAM only while unlocked | `Zeroizing` buffer, dropped on lock / emergency lock / USB removal / exit |
| Stored credentials (passwords) | `vault_secrets` rows | AES-256-GCM with per-record nonce + AAD |
| Saved browser profiles | `vault_blobs` rows | AES-256-GCM over a custom archive, per-record nonce + AAD |
| Website/account metadata | `websites`, `website_settings`, `accounts`, `session_metadata` | Plaintext SQLite (documented limitation) |
| Decrypted browser workspace | OS temp dir: `<temp>/usbkey-workspaces/<account-id>/` (never on the USB volume) | Plaintext only while the dedicated browser is open; startup sweep, lock, emergency lock, USB disconnect, `clear_temporary_workspaces` and (by default) exit terminate the dedicated browsers and remove workspaces |
| Per-website guardrails | `website_settings` | Plaintext SQLite; enforced by backend commands and UI |

## 2. Trust boundaries

```
[React UI] --invoke (typed commands, camelCase DTOs)--> [Rust command layer]
                                                            |
                                +---------------------------+---------------------------+
                                |                                                       |
                     [Validation & policy]                                     [Vault crypto]
                     domain/website/account validators                         Argon2id + AES-256-GCM
                                |                                                       |
                                +------------------> [SQLite: metadata + ciphertext only]
                                                            |
                                          [Dedicated browser: Firefox Portable or Chromium fallback]
                                          (separate --user-data-dir per account)
```

- The frontend is treated as untrusted for validation/authorization: every command re-validates.
- No command returns plaintext passwords, raw cookies, session tokens or encryption keys.
- The only path for a secret to leave Rust is the OS clipboard on explicit, authorized user action.

## 3. Cryptography

- **KDF:** Argon2id (`Algorithm::Argon2id`, `Version::V0x13`), 16-byte random salt (`OsRng`),
  production parameters **19,456 KiB memory, 2 iterations, 1 lane, 32-byte output** (OWASP-aligned
  interactive baseline). Parameters and salt are stored in `vault_meta`; the key is never stored.
- **Verifier:** the derived 32-byte key encrypts a fixed verifier string with AES-256-GCM under
  AAD `usbkey:v1:vault_verifier`; unlock decrypts and compares in full. Wrong password → generic
  `invalid_master_password`. KDF costs loaded from `vault_meta` are clamped
  (memory 1–262,144 KiB, time 1–16, parallelism 1–16) so a tampered database cannot force a huge
  Argon2 allocation.
- **Encryption:** AES-256-GCM (`aes-gcm` crate), fresh 96-bit nonce per seal from `OsRng`.
- **AAD binding:**
  - credentials: `usbkey:v1:credential:{website_id}:{account_id}:{domain}`
  - browser profiles: `usbkey:v1:profile:{website_id}:{account_id}:{domain}`
  Moving a ciphertext row to another account/domain (or changing the domain while encrypted data
  exists — blocked with `domain_locked`) fails decryption with `recovery_required`.
- **Key lifecycle:** `VaultService` holds `Arc<Mutex<Option<Zeroizing<[u8; 32]>>>>`. `lock()`
  sets it to `None` (zeroized). Locking, emergency lock, USB disconnect and application exit wipe
  pending-auth state and terminate dedicated browser processes before retrying workspace removal.
  The key is never persisted or sent over IPC.
- **USB lifecycle guards:** every mutating command rejects `usb_disconnected` while the volume is
  absent; `vault_unlock`/`vault_initialize` zeroize the key if the USB key disappears while
  Argon2 is running. Unlock, normal lock and emergency lock await the reset of pending session
  metadata so stale "pending" rows cannot survive a lock or clobber a newer session.
- **No plaintext persistence:** credentials are validated and encrypted before/inside the DB
  transaction; tests scan `vault.db`/`-wal` for plaintext secrets and cookie bytes and assert none.

Non-claims: no secure-element/TPM binding, no memory locking (`mlock`/VirtualLock) of the process
address space, no protection against a compromised host while unlocked.

## 4. Input validation & phishing resistance

- **URL normalization** (`domain_validator.rs`, mirrored in `lib/validation.ts` for UX):
  - Only `http`/`https`; `javascript:`, `data:`, `file:`, `ftp:`, `ws(s):`, `vbscript:`, `blob:`,
    `about:`, `mailto:`, custom schemes are rejected (`unsupported_scheme`).
  - Scheme-less input assumes `https://`. `http://` is rejected unless the website explicitly
    disables **Enforce HTTPS**; defaults are HTTPS-on.
  - Rejects URL credentials (`user:pass@host`, `host@evil`), whitespace/control chars, backslashes,
    protocol-relative `//…`, IP literals (v4/v6), single-label hosts, `localhost`, `.local`,
    `.internal`, `.localdomain`, `.home.arpa`, `.lan`.
  - Labels: 1–63 chars, ASCII alnum/hyphen, no leading/trailing hyphen, total ≤ 253, public TLD
    (alphabetic ≥ 2 or valid `xn--`).
  - IDNs normalized with UTS-46 to lowercase ASCII/punycode; Unicode retained only for display.
  - **Homograph defense:** domains mixing Latin with Cyrillic/Greek (or Cyrillic+Greek) are
    rejected (`homograph_suspected`), including punycode-encoded forms after decoding. This is
    conservative: legitimate Cyrillic/Greek labels under Latin TLDs are also rejected.
- **Origin/allowlist matching:**
  - Exact-origin equality is scheme + host + port (`https://example.com` ≠ `http://…`,
    `:8443`, `sub.example.com`).
  - Allowlist entries: exact hostname or strict `*.suffix` wildcard requiring a label boundary
    (`*.example.com` matches `a.example.com`, not `example.com` and not `badexample.com`).
  - Subdomains of the registered domain are **not** implicitly trusted; they must be allowlisted.
  - `example.com.evil.test` never matches `example.com`.
  - `validate_redirect_target` blocks off-origin/non-HTTPS/unsafe redirect targets
    (`redirect_blocked`) and allowlisted hosts over HTTP when the registered origin is HTTPS —
    covered by unit tests.
  - **Enforcement scope (important):** allowlist/redirect validation is a backend policy API used
    when USB KEY validates a navigation/redirect target. The dedicated browser is an external
    browser process (Firefox Portable or Chromium fallback) that performs its own redirect
    handling, so this policy does **not** block redirects inside that browser at runtime. The UI
    labels the allowlist accordingly and the Security page documents this limitation.
  - Allowlist entries are hostname-based; ports are not part of allowlist entries. Wildcards on
    shared hosting suffixes (e.g. `*.github.io`) would trust every tenant — avoid them or prefer
    exact hostnames.
- **Duplicate detection:** canonical domain (punycode, case-insensitive) across all websites;
  backed by SQLite `UNIQUE(domain)` and `UNIQUE(normalized_origin)` plus a friendly
  `duplicate_website` error. Accounts are unique per `(website_id, lower(username_label), auth_type)`.
- **Favicon/name are not identity:** inspection suggestions come from a small built-in directory
  and are labelled as suggestions; the preview and copy explicitly state a name/favicon/domain is
  not proof of identity. Icon URLs must be HTTPS, credential-free, public-host, and **hosted on
  the registered website's own domain or a subdomain** (`icon_domain_mismatch` otherwise), so
  previews never load third-party tracking pixels. Names, descriptions, usernames and archive
  paths reject control characters and Unicode bidi overrides (`\u202E`, `\u2066`…).
- **Length/character validation:** website name 2–80 chars, description ≤ 280, account display
  name 2–60, username/email ≤ 254, account description ≤ 160, password ≤ 512 (no minimum, so
  legacy provider passwords can be stored), allowlist ≤ 50 hostnames.

## 5. Authentication methods

| Method | Backend behaviour | Secrets stored? |
|---|---|---|
| Browser session | Launches a dedicated browser profile: bundled Firefox Portable with `-profile <workspace> -no-remote <url>` and rewritten `user.js` (preferred), or Chromium fallback with `--user-data-dir=<workspace> --app=<url>`; profile archive sealed in Vault on explicit Save. | Only the encrypted profile archive |
| Credential manager | Password write-only in form → AES-GCM sealed row. Hand-off = explicit, re-authenticated clipboard copy on exact registered origin; never auto-fills/submits. | Encrypted password |
| Passkey / WebAuthn | No WebAuthn implementation in USB KEY. Opens the dedicated browser; the OS/hardware authenticator performs the ceremony. No key material touched. | None |
| Manual | Opens dedicated browser; no secret handling. | None |

- **No MFA bypass, no device-trust bypass, no cookie extraction from everyday browsers.**
- **Saved profiles ≠ valid remote session.** Availability is local knowledge only
  (`unknown`, `pending`, `available`, `unavailable`, `expired`); `provider_session_validity` is
  always `"unknown"`, and no expiry timestamp is invented.
- **Cross-computer Firefox profile reuse.** Firefox keeps cookies (`cookies.sqlite`), NSS key
  material (`key4.db`) and sessionstore data inside the profile, so a saved Firefox profile can be
  restored on another Windows computer and may remain signed in **where the provider accepts the
  session**. Chromium cookies are bound to the Windows user/machine (DPAPI / App-Bound Encryption)
  and generally do not carry over. USB KEY never bypasses MFA, device binding, IP/risk checks or
  passkey requirements; providers may still demand verification.
- **Browser-family matching.** A saved profile is restored only under the same browser family
  (Firefox markers `cookies.sqlite`/`prefs.js`/`key4.db`; Chromium markers `Local State`/`Default`).
  A mismatch removes the workspace and returns `recovery_required`; Re-authenticate discards the
  old encrypted profile and creates a fresh one in the active browser.
- **Credential hand-off** (`copy_credential_to_clipboard`):
  1. USB connected, Vault unlocked.
  2. Account is Credential Manager, `disable_autofill` is false, and the registered origin is
     HTTPS (plain-HTTP registrations are refused with `insecure_origin`).
  3. `target_origin` normalizes and equals the registered origin AND domain (lookalikes, subdomains,
     ports, scheme downgrades refused with `origin_mismatch`).
  4. If `require_auth_before_autofill` (default) or a master password is supplied, verify it with
     Argon2id against the verifier; missing → `reauth_required`; wrong → `invalid_master_password`.
  5. Decrypt with bound AAD (Vault lock state is re-checked immediately before writing); copy only
     to OS clipboard; response contains `{copied, clearAfterSeconds}` only. The secret is
     remembered in memory only so it can be cleared when the clipboard still holds it: locked,
     emergency lock, USB disconnect, exit, or after 30 s if unchanged.
  - The UI flow lives in **Sessions → Copy password**, which opens a re-authentication dialog
    showing the exact target origin. `target_origin` is asserted by the caller (there is no
    browser extension bridge observing the tab), so the check protects against mix-ups and
    misconfigured callers — it cannot stop a user from pasting into a phishing tab they opened.
  - Clipboard exposure until cleared is a documented limitation (other apps can read it).

## 6. Browser profile archive & workspace safety

- Archive format: magic `USBKPROF1`, count, then length-prefixed `(relative path, bytes)`.
- Collection skips cache dirs (`Cache`, `Code Cache`, `GPUCache`, `ShaderCache`, `GrShaderCache`,
  `GraphiteDawnCache`, `DawnCache`, `DawnGraphiteCache`, `DawnWebGPUCache`, `Crashpad`,
  `BrowserMetrics`, `component_crx_cache`, `extensions_crx_cache`, `Safe Browsing`,
  `Subresource Filter`, plus Firefox `cache2`, `startupCache`, `crashes`, `minidumps`,
  `saved-telemetry-pings`, `shader-cache`, `thumbnails`), transient lock files (Chromium
  `SingletonLock`, `SingletonCookie`, `SingletonSocket`, `lockfile`, `LOCK`, `LOCK.old`; Firefox
  `parent.lock`, `.parentlock`, `lock`), and symlinks. Firefox `cookies.sqlite`, `prefs.js`,
  `sessionstore.jsonlz4`, `key4.db`, `logins.json` and `storage/` are kept.
- Limits: 20,000 files, 512 MB raw archive, 2,048-char paths. Unreadable files return
  `profile_in_use` / `profile_read_failed` rather than silently saving a partial profile.
- **Path traversal defense:** archive paths must be relative, `/`-separated, no `.`/`..`/empty
  segments, no backslash, colon, NUL, control characters, or Windows reserved device names
  (`CON`, `PRN`, `AUX`, `NUL`, `COM1-9`, `LPT1-9`). Duplicate paths are rejected.
  Restore validates every entry before writing; on failure it removes the workspace.
- **In-use lock markers:** a root Chromium lock marker (`lockfile`, `SingletonLock`,
  `SingletonCookie`, `SingletonSocket`) or Firefox lock marker (`parent.lock`, `.parentlock`,
  `lock`) makes `save_authenticated_profile` fail with `profile_in_use`; the user must close the
  dedicated browser window before saving so the archive reflects flushed profile state.
- **Firefox profile preferences (`user.js`):** the app rewrites `<workspace>\user.js` before each
  Firefox launch with `browser.startup.page=3` and
  `browser.sessionstore.privacy_level[_deferred]=0` (restore the previous session and store
  session-only cookies for all sites, including `Secure` cookies on HTTPS sites; Firefox treats
  `1` as unencrypted-sites-only and `2` as never), while disabling close prompts and Firefox
  password saving; bundled `distribution\policies.json` disables app updates, telemetry, studies,
  first-run/onboarding pages and password-saving prompts. `user.js` is app-controlled and
  overwritten on every launch.
- **Browser-family guard:** after `materialize_profile`, the restored workspace must contain
  markers of the active browser family (Firefox: `cookies.sqlite`, `prefs.js` or `key4.db`;
  Chromium: `Local State` or `Default/`). Ambiguous, unmarked or mismatched workspaces are removed
  and fail with `recovery_required`; the explicit Re-authenticate flow discards the saved blob and
  starts fresh.
- **Firefox launcher-stub tracking (Windows):** Firefox's top-level `firefox.exe` launcher stub
  spawns the real browser process as a child and exits after ~2.5 s. The launcher resolves that
  direct child with a bounded Toolhelp process snapshot (≤3 s poll, early exit when the stub
  exits, stub-PID fallback) and records the live browser PID so lock/emergency lock/USB disconnect
  termination kills the browser and its child processes. Residual risk: a future Firefox release
  that changes its launcher topology could make the app fall back to the dead stub PID and fail to
  terminate the browser; rerun the manual real-Firefox test (`#[ignore]` in `browser.rs`) when
  updating the pinned Firefox version.
- Workspace directory names are account UUIDs validated to `[A-Za-z0-9-]{1,64}`.
- **Recovery flow:** tampered/corrupted profile → `launch_website` returns `recovery_required`;
  explicit `begin_website_authentication` discards the unreadable blob, clears the association,
  marks the session unavailable and opens a fresh empty workspace for sign-in/sealing again.
- Wipe triggers: application startup (stale workspace sweep), normal lock, emergency lock, USB
  disconnect, `clear_temporary_workspaces`, and normal application exit. Every lock-style wipe and
  normal exit first terminates tracked dedicated browser processes launched during the session
  (`taskkill /T /F` on Windows, `kill -TERM` elsewhere; on Windows Firefox's launcher stub is
  tracked via its live `firefox.exe` child PID) and then removes workspaces; failure surfaces as
  `wipe_failed` rather than a false success. On exit, `cleanup_on_exit` terminates all tracked
  browsers, removes workspaces for websites with `clear_workspace_on_exit = true`, and checkpoints
  the WAL; `clear_workspace_on_exit = false` sites keep their workspace until the next startup
  sweep/lock. The Vault key is always zeroized and pending auth/clipboard state cleared.
- In-use plaintext: workspace files live only in the OS temp directory and are unprotected while
  the dedicated browser runs; OS file permissions apply. A crash leaves files until the next
  startup sweep (or `clear_temporary_workspaces`).

## 7. IPC & data handling

- Commands return metadata DTOs and explicit error codes; write-only inputs
  (`CredentialInput`, `VaultPasswordInput`, `CopyCredentialInput`) have **redacted `Debug`**
  implementations. There is no logging of command inputs, secrets, or decrypted payloads.
- Errors returned to the UI are typed `{ code, message, field?, details? }` and never include
  database internals or secret values.
- SQL uses bound parameters only (no string-interpolated user input). Transactions wrap every
  multi-row write; failures roll back (tested for locked-vault creation and update paths).
- Database: foreign keys ON (composite `(website_id, account_id)` foreign keys bind every secret
  and profile blob to an account that belongs to the same website), WAL, `synchronous=FULL`,
  `busy_timeout=5s`, CHECK constraints (including `size_bytes > 0`, lowercase canonical domains),
  UNIQUE constraints on domain/origin/account identity/secrets/blobs, indexes on FK lookup
  columns, and triggers that refuse domain/origin changes while encrypted material exists
  (`domain_locked`) and refuse deleting the last account of a website (`last_account`).
  `update_website` applies website + settings + account + credential in **one transaction**.
- CSP in `tauri.conf.json` restricts scripts/styles/images/connections; images may load only from
  `self` or HTTPS hosts (icon URLs are additionally restricted to the site's own domain).
- Tauri capability `default.json` grants only `core:default` to the `main` window.

## 8. Threat table

| Threat | Mitigation | Residual risk |
|---|---|---|
| Stolen/lost USB drive | Argon2id + AES-256-GCM for credentials/profiles | Metadata visible; offline password guessing possible if master password is weak (Argon2id slows it) |
| Malware/keylogger on host | None while unlocked | Can capture password, clipboard, decrypted workspace; documented |
| Phishing site / lookalike domain | Exact-origin checks, homograph rejection, allowlist label boundaries, no silent submit | User can still register a malicious site they deliberately type; preview warns identity not proven |
| Session token/cookie theft | No extraction from everyday browser; profile encrypted at rest; workspace wiped on lock/exit | Live browser profile is plaintext while open; host malware/keyloggers on a shared computer can capture the master password, cookies or workspace. Firefox profiles are intentionally portable across PCs where the provider accepts the session; this is not MFA/device-trust protection |
| Tampered DB / swapped blobs | AES-GCM auth tag + AAD binding; `recovery_required`; safe re-auth recovery | Metadata can be altered (e.g. rename site); no metadata MAC |
| Open redirect / subdomain confusion | `validate_redirect_target`, exact-origin, strict wildcard | Policy API not enforced inside the external browser's own navigation; use for USB KEY-validated flows only |
| Duplicate account/site confusion | Unique constraints + service checks + DB triggers | Account identity uniqueness is ASCII case-insensitive (`lower()`); non-ASCII case variants are not folded |
| USB removal mid-use | Poll of volume root (2 s) when the data dir is on a non-system Windows volume or `USBKEY_USB_ROOT` is set; locks Vault, terminates dedicated browsers, wipes temp workspaces, resets pending state | Up to ~2 s window; a swapped volume reusing the same drive letter is not distinguished from the original; installed builds on the fixed system drive are not monitored (UI reports `monitored=false`) |
| Workspace wipe blocked by open browser | Dedicated browser PIDs tracked and terminated before removal; removal retried; failure returns `wipe_failed` | A browser process that detached/re-parented beyond the recorded PID tree may still hold files; user closes it and retries |
| Third-party icon tracking | Icon URLs must be HTTPS and hosted on the registered site's own domain/subdomain (`icon_domain_mismatch`); CSP allows images only from `self`/HTTPS | Loading a same-site favicon contacts that site directly (expected behaviour) |
| MFA / device trust bypass | Not attempted; provider flow untouched | — |
| Passkey export | Not implemented; nothing stored | — |
| Brute-force via unlock/verifier | Argon2id per attempt; generic error | No rate limiting/lockout in-app (host-level throttling only) — future work |
| Profile in use / partial save | Explicit `profile_in_use`/`profile_empty`; restore is all-or-nothing | Closing browser before save is a manual step |
| Clipboard sniffing | Cleared on lock/emergency/USB disconnect/exit and after 30 s if unchanged; user-initiated only | Other apps can read clipboard during the window; clearing fails if clipboard changed; target origin is caller-asserted |

## 9. Explicit limitations

1. **Metadata is not encrypted** at rest (site names, URLs, account labels, settings, timestamps).
2. **Passkeys are not implemented by USB KEY** and are never exported; compatibility depends on
   each computer's OS/browser/hardware authenticator.
3. **Remote session validity is unknown.** “Profile saved locally” ≠ “still signed in at the
   provider”. A restored Firefox profile on another computer may remain signed in if the provider
   accepts the session, but it may also be rejected or trigger MFA/email/phone verification. No
   provider APIs are called and no expiry timestamps are fabricated.
4. **Dedicated browser is an external Firefox Portable or Chromium-based browser process**, not an
   embedded engine. Firefox is preferred from `<exe dir>\browsers\firefox\firefox.exe` (pinned
   official Firefox 162.0.2, MPL-2.0, auto-update disabled; manual updates via the setup script
   needing 7-Zip, with no admin rights and no system install); Chromium fallback requires
   Edge/Chrome/Brave/Chromium installed. `USBKEY_BROWSER_PATH` overrides detection and is
   authoritative. Firefox and Chromium saved profiles are not interchangeable; switching browser
   families returns `recovery_required` and requires re-authentication. Cross-computer session
   acceptance by real providers and classroom-PC policies blocking removable-drive executables
   are not verified by automated tests.
5. **Plaintext workspace while in use** in the OS temp directory; it is swept at startup and on
   lock/emergency/disconnect. Normal exit terminates tracked browsers and removes
   `clear_workspace_on_exit=true` workspaces; the `false` setting leaves its workspace in temp
   after exit only until the next startup sweep or lock.
6. **Clipboard hand-off only** — there is no in-browser autofill extension; the user pastes
   manually (Sessions → Copy password → re-authenticate → paste). Origin checks are
   caller-asserted, not observed from the browser tab.
7. **No cross-device sync, no cloud, no backup**; the data folder is portable and copied with the
   USB key (run `PRAGMA wal_checkpoint(TRUNCATE)` on clean exit; copying only `vault.db` without
   a checkpointed WAL during a crash may lose recent writes).
8. **Homograph filter is conservative/simple** (script-mix based including Latin + Cyrillic /
   Greek / Cherokee, not the full Unicode UTS-39 confusables table); same-script lookalikes
   (e.g. a fully Cyrillic label under a Cyrillic TLD) are not detected, and the frontend mirror
   cannot decode punycode input — the Rust backend still rejects it on inspect/submit.
9. **No hardware-backed key storage** (TPM/Secure Enclave) and no memory locking.
10. **No rate limiting** on master password attempts inside the app.
11. **Linux/macOS USB monitoring** needs `USBKEY_USB_ROOT`; Windows auto-detects non-system drive
    letters but cannot distinguish a swapped volume that reuses the same letter. Installed builds
    on the fixed system drive are not USB-monitored (status reports not monitored).
12. **Preview bridge** (`src/dev/previewBridge.ts`) is a dev-only UI harness, excluded from
    production builds, and provides no security guarantees.
13. **Allowlist / redirect validation is not enforced inside the external dedicated browser**
    (see §4). `reauth_notification` is a stored preference; USB KEY does not poll providers and
    only surfaces reminders from locally reported availability.
14. **Database uniqueness limits:** username uniqueness uses SQLite `lower()` (ASCII only);
    `list_websites` is N+1 queries over local SQLite (fine for small registries, not benchmarked
    at large scale). Workspaces are not restored across app restarts if left by
    `clear_workspace_on_exit=false`; their encrypted archive in the Vault is.
