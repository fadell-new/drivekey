# Visual Review — Add Website & Integrated Pages

Method: the React UI was exercised in Microsoft Edge (Chromium, 1440×960 and 1120×900) via
Playwright against the Vite dev server using the **dev-only preview bridge**
(`src/dev/previewBridge.ts`, clearly banner-labelled, excluded from production builds). This is a
visual/UX review of the real React components; backend behaviour is verified separately by the
79 Rust tests. The **real built desktop executable** was additionally launched (screenshot 17):
it created the SQLite vault, detected Google Chrome as the dedicated browser and rendered the
production bundle with no dev banner and no stderr output. Screenshots are stored in
`docs/screenshots/`.

## Screenshot index

| # | File | What it shows |
|---|---|---|
| 01 | `01-overview-th-dark.png` | Overview in Thai (dark): status strip, quick launch, attention panel, registry list |
| 02 | `02-overview-en-dark.png` | Overview in English (dark) with three seeded sites |
| 03 | `03-add-empty-dark.png` | Add Website initial/empty state, empty live preview, security posture defaults |
| 04 | `04-add-filled-account-auth-dark.png` | Recognized URL (GitHub), auto-filled suggestions, account section, Credential Manager selected, password strength, allowed color swatches, preview reflecting every field |
| 05 | `05-add-session-dark.png` | Session switches + session metadata rows (unknown local state, no fabricated expiry) |
| 06 | `06-add-security-dark.png` | Security switches (HTTPS now blue when enforced), allowlist chips, Add button, Vault strip |
| 07 | `07-add-duplicate-error-dark.png` | Duplicate website state: URL field red/`aria-invalid`, inline message + recognized banner |
| 08 | `08-add-success-dark.png` | Success state card with metadata badges, “View in registry”, “Launch now”, “Add another website” |
| 09 | `09-registry-dark.png` | Website Registry cards, search/category toolbar, per-account actions |
| 10 | `10-sessions-dark.png` | Sessions list with availability badges, provider-unknown copy, disclaimer, metadata |
| 11 | `11-vault-dark.png` | Unlocked Vault: stats, crypto parameters, lock/emergency/clear actions, limits |
| 12 | `12-security-page-dark.png` | Security posture bars, dedicated browser status, threat model & limitations |
| 13 | `13-add-light-en.png` | Add Website in light theme (English) with inspected Figma URL |
| 14 | `14-add-thai-dark.png` | Add Website in Thai (dark) with inspected Figma URL |
| 15 | `15-unlock-dialog-dark.png` | Vault unlock dialog: focus on password, inline validation copy, blurred backdrop |
| 16 | `16-add-narrow-1120.png` | 1120×900 layout: sidebar retained, single-column form, preview stacks below |
| 17 | `17-real-tauri-app-first-run.png` | **Real built Tauri app** (`usb-key.exe`) launched on Windows against a fresh `USBKEY_DATA_DIR`: production-bundled UI (no dev banner), Thai locale, empty registry state, dedicated browser auto-detected (Google Chrome), Vault "not set up", real `vault.db` created. Cropped to the app window; the small floating pill at the top centre belongs to the reviewer's tooling, not the app. |

## Findings from the first visual pass → fixed

1. **“Enforce HTTPS” rendered red while enabled.** The switch had `tone="danger"`, colouring the
   ON state like an error. Removed; it is now the standard blue when on, with a warning callout
   only when switched off (re-captured in `06`).
2. **Account colour swatches wrapped 5 + 1.** The 200 px colour column was narrower than six
   32 px swatches. Widened to 244 px with 8 px gaps → one balanced row (`04`).
3. **Preview omitted category.** Added a category badge beside the name so the preview reflects
   the Category field (`04`).
7. **Sticky preview rail touched the top bar.** Added a 12 px sticky offset.
8. **Language toggle showed a cryptic “A ไทย/EN”.** Replaced with an icon-only Languages button
   with a localized accessible name (`16` after change).
9. **Dev-only console errors**: missing `favicon.ico` 404 and `unregisterListener` undefined in
   the preview bridge. Added `public/favicon.png|ico`, an icon link, and an event-plugin shim;
   reload now reports **0 console errors** (dev banner excluded).
10. **Edit mode allowed editing the URL while the domain was locked.** Found by the edit-mode
    test; URL input and Inspect are now disabled when encrypted material locks the domain, and
    the Domain hint explains why. Edit mode also now shows a visible note that the authentication
    method is fixed after creation.
11. **Destructive actions executed on first click.** Top-bar and Vault-page Emergency lock and
    Clear temporary workspaces now open a confirmation dialog (with busy state inside the modal).
12. **Shell could show a green “Connected” before status loaded and hid status errors.** USB is
    now tri-state (loading / connected / disconnected); a status-fetch error shows an alert with
    Retry; fixed-disk installs report `monitored=false` instead of pretending USB protection.
13. **Accessibility polish from review:** skip link now says “Skip to main content” and targets a
    focusable `<main>`; custom radio groups (colour, icon, auth method) support arrow/Home/End
    navigation with roving tabindex; modal focus effect no longer re-runs when parent state
    changes; row actions have contextual accessible names (“Launch — GitHub”, etc.); Sessions
    gained an explicit error/retry state; VaultForm setup errors are wired to their fields via
    `aria-invalid`/`aria-describedby`; hard-coded English modal labels were localized.
14. **Light-theme status contrast:** badge text pairs measured below 4.5:1 (ok 3.74, warn 4.29)
    were darkened to reach ≥ 5.4:1 (see contrast note below).
15. **No reachable credential hand-off UI.** Added Sessions → *Copy password* with a
    re-authentication dialog that states the exact origin; confirmed visually only through the
    automated interaction tests (not separately screenshotted).

## States verified visually or by interaction tests

- Empty form, URL inspecting (spinner + disabled button), recognized brand, unrecognized valid
  site, invalid scheme (`javascript:`), HTTPS-required error, duplicate website, allowlist
  invalid entry + chip add/remove, HTTPS toggle warning, Vault unlocked/locked/setup/emergency
  notes, save loading/success/failure, backend `vault_locked` error with inline Unlock action and
  re-try state, edit mode with disabled URL/domain/auth tiles and stored-credential note,
  browser-session pending + Save profile, Vault unlock dialog, Registry empty/no-results/edit/
  delete confirmation, Sessions unavailable/available/unknown, 1120 px narrow layout.
- Accessibility foundations: every field has a `<label htmlFor>`; errors/help are wired with
  `aria-describedby`; invalid inputs set `aria-invalid`; errors use `role="alert"`; switches use
  `role="switch"` + `aria-checked` + `aria-labelledby`/`aria-describedby`; auth/colour/icon
  choices are `role="radio"` inside labelled `radiogroup`s; modal traps Tab, closes on Esc,
  restores focus and auto-focuses the password field; skip link to `#main-scroll`; visible
  `:focus-visible` rings; `prefers-reduced-motion` disables animation/transition durations.
- Colour contrast (computed WCAG ratios from the design tokens, audited during review):
  dark — ink on surface 16.0:1, muted on surface 7.3:1, faint on surface 5.25:1, white on
  primary `#2f63e6` 5.19:1, status text on its soft wash: ok 7.2:1 / warn 7.9:1 / danger 5.7:1 /
  accent 5.6:1. Light — ink on white 17.8:1, muted on white 6.6:1, faint on white 5.5:1, white on
  primary `#2563eb` 5.17:1, status text on soft wash: ok 5.76:1 / warn 5.43:1 / danger 5.57:1 /
  accent 5.85:1. The first audit found light-theme ok/warn badge text below 4.5:1 (3.74 / 4.29);
  the light `--c-ok`, `--c-warn`, `--c-danger`, `--c-accent` tokens were darkened to `#0a6b4a`,
  `#8a5600`, `#b42323`, `#1d4ed8`.

## Visual limitations / not covered

- Desktop-first layout (Tauri window minimum 1040×720); below 1024 px the sidebar becomes a
  slide-over drawer, but phone-width layouts were not a target.
- Screenshots 01–16 use the dev preview bridge; screenshot 17 is the real compiled Tauri desktop
  app (`target/debug/usb-key.exe`) launched against a fresh data directory. A full interactive
  visual pass inside the native WebView (native window chrome, installer UI, real browser-window
  appearance) was not performed.
