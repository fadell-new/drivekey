# Removes the personal USB KEY auto-launch watcher for the current Windows user.
$ErrorActionPreference = 'SilentlyContinue'
$startup = [Environment]::GetFolderPath('Startup')
$shortcutPath = Join-Path $startup 'USBKEY Watcher.lnk'
if (Test-Path -LiteralPath $shortcutPath) {
    Remove-Item -LiteralPath $shortcutPath -Force
    Write-Host "Removed shortcut: $shortcutPath"
}
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
    Where-Object { $_.CommandLine -like '*usbkey-watcher.ps1*' -or $_.CommandLine -like '*USBKEY\usbkey-watcher.ps1*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; Write-Host "Stopped watcher process $($_.ProcessId)" }
$installDir = Join-Path $env:LOCALAPPDATA 'USBKEY'
if (Test-Path -LiteralPath (Join-Path $installDir 'usbkey-watcher.ps1')) {
    Remove-Item -LiteralPath (Join-Path $installDir 'usbkey-watcher.ps1') -Force
    Write-Host "Removed watcher script from $installDir"
}
Write-Host 'Auto-launch watcher uninstalled.'
