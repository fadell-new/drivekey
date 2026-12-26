# USB KEY — Auto-launch on USB insertion (Windows, personal use)

Windows blocks AutoRun/AutoPlay from executing programs on removable drives (since Windows 7),
so a USB key cannot reliably self-launch an `.exe` the moment it is plugged in. This folder
contains a small **per-PC watcher** that gives the same experience for your own computer:

- Runs hidden at sign-in from your Startup folder (no admin rights).
- Polls non-system drives every 2 seconds for the portable layout:
  `USBKEY\usb-key.exe` (or `usb-key.exe` at a drive root).
- Launches `usb-key.exe` once per insertion (does not relaunch in a loop if you close it while
  the key is still inserted).
- When the key is removed, the app's own USB monitor locks the Vault, closes USB KEY browser
  windows and wipes temporary workspaces.
- Tested in dry-run mode against the release exe at `E:\USBKEY\usb-key.exe` (detected correctly);
  it is **not** installed into Startup automatically — run the install command below once per PC
  if you want it.

## Portable layout on the USB key

```
<USB drive>\
  USBKEY\
    usb-key.exe        <- release build (copy from src-tauri\target\release\usb-key.exe)
    usbkey-data\       <- created automatically next to the exe (vault.db)
```

## Install (per Windows user, once per PC)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "E:\DATA\scripts\usbkey-autostart\install-autostart.ps1"
```

This copies the watcher script to `%LOCALAPPDATA%\USBKEY\usbkey-watcher.ps1`, starts it, and adds
`USBKEY Watcher.lnk` to the current user's Startup folder. Log:
`%LOCALAPPDATA%\USBKEY\watcher.log`.

## Uninstall

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "E:\DATA\scripts\usbkey-autostart\uninstall-autostart.ps1"
```

## Manual test without launching

```powershell
# Dry run: scan for the exe twice, log what would happen, do not start the app.
powershell -NoProfile -ExecutionPolicy Bypass -File "E:\DATA\scripts\usbkey-autostart\usbkey-watcher.ps1" -DryRun -MaxIterations 2 -PollSeconds 1
Get-Content "$env:LOCALAPPDATA\USBKEY\watcher.log" -Tail 10
```

## Notes / limits

- The watcher script is installed on the PC's internal disk (`%LOCALAPPDATA%`), so it can watch
  from sign-in even before the USB key is inserted.
- It skips the Windows system drive (`%SystemDrive%`). Only Removable/Fixed drives are scanned.
- Tested only as a personal convenience; it is not code-signed and not part of the Tauri app.
- If you keep several USB keys with the same `USBKEY\usb-key.exe` layout, the first one found is
  used.
