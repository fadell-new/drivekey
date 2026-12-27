# Portable Firefox runtime setup

USB KEY prefers a **bundled Firefox Portable** runtime next to `usb-key.exe`:

```
E:\USBKEY\
├─ usb-key.exe
├─ usbkey-data\vault.db
└─ browsers\firefox\firefox.exe
```

Firefox keeps cookies (`cookies.sqlite`), NSS key material (`key4.db`), and other session state
inside its profile directory. Unlike Chrome/Edge cookies on Windows (which are encrypted with
machine-bound DPAPI/App-Bound Encryption keys), a Firefox profile can therefore be restored on
another computer and may keep the user signed in where the provider accepts the session. This is
still not an MFA/device-trust bypass: providers may ask to verify on a new computer or network.

## Pinned runtime

| Field | Value |
|---|---|
| Version | Firefox **162.0.2** (Windows 64-bit, en-US) |
| Source | `https://ftp.mozilla.org/pub/firefox/releases/162.0.2/win64/en-US/Firefox%20Setup%20162.0.2.msi` |
| Checksums | `https://ftp.mozilla.org/pub/firefox/releases/162.0.2/SHA256SUMS` |
| MSI SHA-256 | `0f25fa442dfa9a254377391caee30987296dd4c7d5cbd1c84b6df8f5b63b2489` |
| License | Mozilla Public License 2.0 (license/notices are available inside Firefox via `about:license`; the extracted `core` runtime has no standalone `license.txt`) |

The runtime is not committed to this repository. The setup script downloads the official MSI,
verifies SHA-256 against the pinned value (and Mozilla's `SHA256SUMS` when downloading), uses
7-Zip to extract Mozilla's embedded extractor (`Binary.WrappedExe`) from the verified MSI, runs
that extractor in its `/ExtractDir` extraction-only mode into a temp folder, copies the `core`
runtime files to the target, adds `distribution\policies.json`, and removes its temp artifacts.
It does not install Firefox system-wide, create shortcuts, or touch the Windows registry.

**Prerequisite:** [7-Zip](https://www.7-zip.org/) (`7z.exe`) installed in the standard location or
on `PATH`, or pass `-SevenZipPath "C:\path\to\7z.exe"`. Administrator rights are not required.

Why this route: the official MSI is a thin wrapper. `msiexec /a` copies only the MSI itself, and
`msiexec /i ... EXTRACT_DIR=...` needs elevation (the deferred extractor custom action is marked
`Impersonate="no"`), so the script instead extracts and runs the same embedded extractor component
from the hash-verified MSI in extraction-only mode.

## Setup

Run from PowerShell (normal user is enough):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "E:\DATA\scripts\portable-firefox\setup.ps1" -TargetDir "E:\USBKEY\browsers\firefox"
```

To reuse an MSI that was already downloaded:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "E:\DATA\scripts\portable-firefox\setup.ps1" -TargetDir "E:\USBKEY\browsers\firefox" -MsiPath "C:\path\to\firefox.msi"
```

The script requires the target folder to be named `firefox`. A non-empty existing target is
refused unless `-Force` is passed; `-Force` replaces only the resolved target after the MSI hash
and extraction have been verified.

## Updating Firefox

Firefox auto-update is disabled by policy so the pinned runtime stays deterministic on the USB
key. To update, change `$Version`, `$ExpectedSha256`, and the URLs in `setup.ps1` (plus this
README), then rerun the script with `-Force` against the same target. Existing saved profiles are
not modified by the runtime update.

## Policies applied

`policies.json` is copied to `<target>\distribution\policies.json`. It disables Firefox updates,
telemetry, studies, onboarding/first-run pages, default-browser prompts, and password-saving
prompts; the app also writes profile `user.js` preferences on every launch (session restore,
per-account profile isolation, close-prompt suppression).

## Smoke checks

```powershell
Test-Path "E:\USBKEY\browsers\firefox\firefox.exe"
Get-Content "E:\USBKEY\browsers\firefox\application.ini"
Get-Content "E:\USBKEY\browsers\firefox\distribution\policies.json" -Raw | ConvertFrom-Json
```

`application.ini` must contain `Version=162.0.2`; the script prints
`OK Firefox 162.0.2 -> <target>` and exits 0 only after these checks pass.
