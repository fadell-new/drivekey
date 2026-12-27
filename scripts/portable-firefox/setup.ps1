<#
.SYNOPSIS
Extract the pinned official Firefox Windows runtime onto the USB key (no system install, no admin).

.DESCRIPTION
Downloads (or reuses) the pinned Mozilla MSI, verifies its SHA-256, uses 7-Zip to extract the
embedded Firefox extractor (Binary.WrappedExe) from that verified MSI, runs Mozilla's own
/ExtractDir mode into a temp folder, copies the runtime into -TargetDir, and installs USB KEY's
Firefox policies file. The target must end in a folder named "firefox". Nothing is installed
system-wide and no registry keys are changed by this script.
#>
param(
    [Parameter(Mandatory = $true)]
    [string]$TargetDir,
    [string]$MsiPath,
    [string]$SevenZipPath,
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$Version = '162.0.2'
$ExpectedSha256 = '0f25fa442dfa9a254377391caee30987296dd4c7d5cbd1c84b6df8f5b63b2489'
$MsiFileName = "Firefox Setup $Version.msi"
$MsiUrl = "https://ftp.mozilla.org/pub/firefox/releases/$Version/win64/en-US/Firefox%20Setup%20$Version.msi"
$SumsUrl = "https://ftp.mozilla.org/pub/firefox/releases/$Version/SHA256SUMS"

$msiStage = $null
$extractRoot = $null
$downloadedMsi = $null

function Remove-TempItem {
    param([string]$Path)
    if ($Path -and (Test-Path -LiteralPath $Path)) {
        Remove-Item -LiteralPath $Path -Recurse -Force -ErrorAction SilentlyContinue
    }
}

function Resolve-SevenZip {
    param([string]$Explicit)
    $candidates = @()
    if ($Explicit) { $candidates += $Explicit }
    $command = Get-Command '7z.exe' -ErrorAction SilentlyContinue
    if ($command) { $candidates += $command.Source }
    if ($env:ProgramFiles) { $candidates += (Join-Path $env:ProgramFiles '7-Zip\7z.exe') }
    if (${env:ProgramFiles(x86)}) { $candidates += (Join-Path ${env:ProgramFiles(x86)} '7-Zip\7z.exe') }
    foreach ($candidate in $candidates) {
        if ($candidate -and (Test-Path -LiteralPath $candidate -PathType Leaf)) {
            return [System.IO.Path]::GetFullPath($candidate)
        }
    }
    throw '7-Zip (7z.exe) is required to extract the official Firefox MSI without administrator rights. Install 7-Zip or pass -SevenZipPath.'
}

function Assert-FirefoxVersion {
    param([string]$Directory)
    $iniPath = Join-Path $Directory 'application.ini'
    if (-not (Test-Path -LiteralPath $iniPath -PathType Leaf)) {
        throw "application.ini is missing in $Directory"
    }
    $versionLine = Get-Content -LiteralPath $iniPath |
        Where-Object { $_ -match '^Version=' } |
        Select-Object -First 1
    if ($versionLine -ne "Version=$Version") {
        throw "Extracted Firefox version mismatch: expected Version=$Version, got '$versionLine'."
    }
}

try {
    if (-not $TargetDir -or -not $TargetDir.Trim()) {
        throw 'TargetDir is required, for example E:\USBKEY\browsers\firefox.'
    }

    $target = [System.IO.Path]::GetFullPath($TargetDir).TrimEnd('\', '/')
    $root = [System.IO.Path]::GetPathRoot($target).TrimEnd('\', '/')
    if ($target -eq $root -or -not $root) {
        throw "Refusing to use a drive root as TargetDir: $target"
    }
    if ((Split-Path -Leaf $target) -ne 'firefox') {
        throw "TargetDir must end with a folder named 'firefox' (for example E:\USBKEY\browsers\firefox)."
    }
    if (Test-Path -LiteralPath $target -PathType Leaf) {
        throw "TargetDir exists as a file, not a directory: $target"
    }

    $replaceExisting = $false
    if (Test-Path -LiteralPath $target -PathType Container) {
        $existing = Get-ChildItem -LiteralPath $target -Force | Select-Object -First 1
        if ($null -ne $existing) {
            if (-not $Force) {
                throw "Target directory is not empty; pass -Force to replace it. ($target)"
            }
            $replaceExisting = $true
        }
    }

    $sevenZip = Resolve-SevenZip -Explicit $SevenZipPath

    # 1. Get and verify the MSI before touching the target directory.
    if ($MsiPath) {
        if (-not (Test-Path -LiteralPath $MsiPath -PathType Leaf)) {
            throw "MsiPath does not exist: $MsiPath"
        }
        $msiFile = [System.IO.Path]::GetFullPath($MsiPath)
        $actual = (Get-FileHash -LiteralPath $msiFile -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($actual -ne $ExpectedSha256) {
            throw "SHA-256 mismatch for $msiFile. Expected $ExpectedSha256, got $actual."
        }
    } else {
        $downloadPath = Join-Path $env:TEMP ("usbkey-ff-" + [Guid]::NewGuid().ToString('N') + ".msi")
        $downloadedMsi = $downloadPath
        Write-Host "Downloading $MsiFileName ..."
        Invoke-WebRequest -UseBasicParsing -Uri $MsiUrl -OutFile $downloadPath
        $sums = (Invoke-WebRequest -UseBasicParsing -Uri $SumsUrl).Content
        $sumLine = ($sums -split "`n" | Where-Object {
                $_ -match [regex]::Escape("win64/en-US/$MsiFileName")
            } | Select-Object -First 1)
        if (-not $sumLine -or -not ($sumLine.Trim().ToLowerInvariant().StartsWith($ExpectedSha256 + ' '))) {
            throw "Mozilla SHA256SUMS did not list the expected hash for win64/en-US/$MsiFileName."
        }
        $actual = (Get-FileHash -LiteralPath $downloadPath -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($actual -ne $ExpectedSha256) {
            throw "SHA-256 mismatch for download. Expected $ExpectedSha256, got $actual."
        }
        $msiFile = $downloadPath
    }

    # 2. Extract the embedded signed Firefox extractor from the verified MSI (no admin needed).
    $msiStage = Join-Path $env:TEMP ("usbkey-ff-msi-" + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $msiStage -Force | Out-Null
    & $sevenZip x $msiFile "-o$msiStage" 'Binary.WrappedExe' '-y' | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "7-Zip could not extract Binary.WrappedExe from the verified MSI (exit code $LASTEXITCODE)."
    }
    $wrapped = Join-Path $msiStage 'Binary.WrappedExe'
    if (-not (Test-Path -LiteralPath $wrapped -PathType Leaf)) {
        throw 'Binary.WrappedExe was not found inside the verified MSI.'
    }
    $wrappedExe = Join-Path $msiStage 'wrapped.exe'
    Copy-Item -LiteralPath $wrapped -Destination $wrappedExe -Force

    # 3. Run Mozilla's extractor in its extraction-only mode into a throwaway folder.
    $extractRoot = Join-Path $env:TEMP ("usbkey-ff-extract-" + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $extractRoot -Force | Out-Null
    $extractArgPath = $extractRoot
    if ($extractArgPath -match '\s') {
        try {
            $fso = New-Object -ComObject Scripting.FileSystemObject
            $extractArgPath = $fso.GetFolder($extractRoot).ShortPath
        } catch {
            throw "The temp extraction path contains spaces and a short path could not be resolved: $extractRoot"
        }
        if ($extractArgPath -match '\s') {
            throw "The extractor requires a temp path without spaces: $extractRoot"
        }
    }
    $proc = Start-Process -FilePath $wrappedExe -ArgumentList "/ExtractDir=$extractArgPath" -Wait -PassThru -NoNewWindow
    if ($proc.ExitCode -ne 0) {
        throw "Firefox extractor exited with code $($proc.ExitCode)."
    }

    $firefoxExe = Get-ChildItem -LiteralPath $extractRoot -Filter 'firefox.exe' -File -Recurse |
        Where-Object { Test-Path -LiteralPath (Join-Path $_.Directory.FullName 'application.ini') -PathType Leaf } |
        Sort-Object { $_.FullName.Length } |
        Select-Object -First 1
    if (-not $firefoxExe) {
        throw 'Extracted Firefox runtime was not found (firefox.exe + application.ini missing).'
    }
    $sourceDir = $firefoxExe.Directory.FullName
    Assert-FirefoxVersion -Directory $sourceDir

    $policySource = Join-Path $PSScriptRoot 'policies.json'
    if (-not (Test-Path -LiteralPath $policySource -PathType Leaf)) {
        throw "policies.json is missing next to setup.ps1: $policySource"
    }
    Get-Content -LiteralPath $policySource -Raw | ConvertFrom-Json | Out-Null

    # 4. Only now replace/create the target directory with the runtime files (core folder).
    if ($replaceExisting) {
        Remove-Item -LiteralPath $target -Recurse -Force
    }
    New-Item -ItemType Directory -Path $target -Force | Out-Null

    & robocopy.exe $sourceDir $target /E /NFL /NDL /NJH /NJS /NP | Out-Null
    $roboExit = $LASTEXITCODE
    if ($roboExit -ge 8) {
        throw "Failed to copy Firefox runtime into target (robocopy exit code $roboExit)."
    }

    $distDir = Join-Path $target 'distribution'
    New-Item -ItemType Directory -Path $distDir -Force | Out-Null
    Copy-Item -LiteralPath $policySource -Destination (Join-Path $distDir 'policies.json') -Force

    # 5. Verify the deployed result before reporting success.
    $targetExe = Join-Path $target 'firefox.exe'
    if (-not (Test-Path -LiteralPath $targetExe -PathType Leaf)) {
        throw "firefox.exe is missing after copy: $targetExe"
    }
    Assert-FirefoxVersion -Directory $target
    $deployedPolicy = Join-Path $distDir 'policies.json'
    if (-not (Test-Path -LiteralPath $deployedPolicy -PathType Leaf)) {
        throw "distribution\policies.json is missing after copy: $deployedPolicy"
    }
    Get-Content -LiteralPath $deployedPolicy -Raw | ConvertFrom-Json | Out-Null

    Write-Host "OK Firefox $Version -> $target"
    exit 0
}
catch {
    Write-Error $_.Exception.Message
    exit 1
}
finally {
    Remove-TempItem -Path $msiStage
    Remove-TempItem -Path $extractRoot
    Remove-TempItem -Path $downloadedMsi
}
