param(
    [string[]]$RelativePaths = @('USBKEY\usb-key.exe', 'usb-key.exe'),
    [int]$PollSeconds = 2,
    [switch]$DryRun,
    [int]$MaxIterations = 0
)

# USB KEY watcher (personal use, Windows).
# Polls non-system drives for the portable USB KEY executable and launches it once per
# insertion. The app itself locks the Vault and wipes temporary workspaces when the USB key is
# removed; this helper only starts the app when the key shows up.

$ErrorActionPreference = 'SilentlyContinue'
$logDir = Join-Path $env:LOCALAPPDATA 'USBKEY'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$logFile = Join-Path $logDir 'watcher.log'

function Write-WatcherLog([string]$Message) {
    $line = '{0:yyyy-MM-dd HH:mm:ss} {1}' -f (Get-Date), $Message
    Add-Content -LiteralPath $logFile -Value $line -Encoding UTF8
    if ((Test-Path -LiteralPath $logFile) -and ((Get-Item -LiteralPath $logFile).Length -gt 262144)) {
        $tail = Get-Content -LiteralPath $logFile -Tail 200
        Set-Content -LiteralPath $logFile -Value $tail -Encoding UTF8
    }
}

function Find-UsbKeyExe {
    $systemRoot = ($env:SystemDrive.TrimEnd('\')) + '\'
    foreach ($drive in [System.IO.DriveInfo]::GetDrives()) {
        if (-not $drive.IsReady) { continue }
        if ($drive.DriveType -ne [System.IO.DriveType]::Removable -and $drive.DriveType -ne [System.IO.DriveType]::Fixed) { continue }
        if ($drive.RootDirectory.FullName -ieq $systemRoot) { continue }
        foreach ($relative in $RelativePaths) {
            $candidate = Join-Path $drive.RootDirectory.FullName $relative
            if (Test-Path -LiteralPath $candidate -PathType Leaf) {
                return $candidate
            }
        }
    }
    return $null
}

Write-WatcherLog ("watcher started (paths={0}; poll={1}s; dryRun={2})" -f ($RelativePaths -join ', '), $PollSeconds, [bool]$DryRun)

$handledExe = $null
$iterations = 0
while ($true) {
    $iterations++
    $exe = Find-UsbKeyExe
    if ($exe) {
        if ($exe -ne $handledExe) {
            Write-WatcherLog "USB KEY detected at $exe"
            $running = @(Get-Process -Name 'usb-key' -ErrorAction SilentlyContinue).Count -gt 0
            if ($running) {
                Write-WatcherLog 'usb-key is already running; not launching again'
            } elseif ($DryRun) {
                Write-WatcherLog "dry-run: would launch $exe"
            } else {
                try {
                    Start-Process -FilePath $exe -WorkingDirectory (Split-Path -Parent $exe)
                    Write-WatcherLog "launched $exe"
                } catch {
                    Write-WatcherLog ("launch failed: " + $_.Exception.Message)
                }
            }
            $handledExe = $exe
        }
    } elseif ($handledExe) {
        Write-WatcherLog 'USB KEY removed'
        $handledExe = $null
    }
    if ($MaxIterations -gt 0 -and $iterations -ge $MaxIterations) { break }
    Start-Sleep -Seconds $PollSeconds
}
