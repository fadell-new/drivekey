# Installs the personal USB KEY auto-launch watcher for the current Windows user.
# No administrator rights are required: it copies the watcher script to %LOCALAPPDATA%\USBKEY
# and adds a shortcut to the user's Startup folder.

$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot 'usbkey-watcher.ps1'
if (-not (Test-Path -LiteralPath $source)) { throw "Watcher script not found: $source" }

$installDir = Join-Path $env:LOCALAPPDATA 'USBKEY'
New-Item -ItemType Directory -Force -Path $installDir | Out-Null
$target = Join-Path $installDir 'usbkey-watcher.ps1'
Copy-Item -LiteralPath $source -Destination $target -Force

$startup = [Environment]::GetFolderPath('Startup')
$shortcutPath = Join-Path $startup 'USBKEY Watcher.lnk'
$arguments = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$target`""

$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = 'powershell.exe'
$shortcut.Arguments = $arguments
$shortcut.WorkingDirectory = $installDir
$shortcut.WindowStyle = 7
$shortcut.Description = 'Launch USB KEY automatically when the USB key is inserted'
$shortcut.Save()

# Start it immediately so the user does not have to sign out.
$already = @(Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like '*usbkey-watcher.ps1*' }).Count -gt 0
if (-not $already) {
    Start-Process -FilePath 'powershell.exe' -ArgumentList $arguments -WindowStyle Hidden
}

Write-Host "Installed: $shortcutPath"
Write-Host "Watcher script: $target"
Write-Host "Log: $(Join-Path $installDir 'watcher.log')"
Write-Host "To remove it later, run uninstall-autostart.ps1 (or delete the Startup shortcut and stop the watcher)."
