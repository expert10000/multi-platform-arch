[CmdletBinding()]
param(
    [ValidateSet('all', 'uno', 'maui')]
    [string] $HostApp = 'all',
    [string] $DotnetPath
)

$ErrorActionPreference = 'Stop'
if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) {
    throw 'Build the portable Windows packages from Windows.'
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
$repoRoot = Split-Path -Parent $PSScriptRoot
$outputRoot = Join-Path $repoRoot 'dist/portable/win-x64'
$packages = @(
    @{ Key = 'uno'; Exe = 'DzoneUno.exe' },
    @{ Key = 'maui'; Exe = 'DzoneMauiHost.exe' }
)

New-Item -ItemType Directory -Path $outputRoot -Force | Out-Null
$outputRoot = (Resolve-Path -LiteralPath $outputRoot).Path
foreach ($package in $packages) {
    $key = $package.Key
    if ($HostApp -ne 'all' -and $HostApp -ne $key) { continue }

    $staging = Join-Path $outputRoot ('.publish-' + [Guid]::NewGuid().ToString('N'))
    $stagedApp = Join-Path $staging $key
    $stagedZip = Join-Path $staging "$key-win-x64.zip"
    $app = Join-Path $outputRoot $key
    $zip = Join-Path $outputRoot "$key-win-x64.zip"
    $backup = Join-Path $staging 'previous'
    $appPromoted = $false
    $backupCreated = $false
    $keepBackup = $false
    New-Item -ItemType Directory -Path $staging | Out-Null

    try {
        $publish = @{ OutputPath = $stagedApp }
        if ($DotnetPath) { $publish.DotnetPath = $DotnetPath }
        & (Join-Path $PSScriptRoot "publish-portable-$key.ps1") @publish
        foreach ($required in @($package.Exe, 'coreclr.dll')) {
            if (-not (Test-Path -LiteralPath (Join-Path $stagedApp $required) -PathType Leaf)) {
                throw "The $key publish is missing $required. The previous package is still in place."
            }
        }

        [IO.Compression.ZipFile]::CreateFromDirectory($stagedApp, $stagedZip, [IO.Compression.CompressionLevel]::Optimal, $true)
        if (Test-Path -LiteralPath $app) {
            Move-Item -LiteralPath $app -Destination $backup
            $backupCreated = $true
        }
        Move-Item -LiteralPath $stagedApp -Destination $app
        $appPromoted = $true
        Move-Item -LiteralPath $stagedZip -Destination $zip -Force
        Write-Host "Package folder: $app"
        Write-Host "Windows x64 ZIP: $zip"
    } catch {
        # A running application can lock its files. Keep the existing package when promotion fails.
        try {
            if ($appPromoted) { Move-Item -LiteralPath $app -Destination $stagedApp }
            if ($backupCreated) { Move-Item -LiteralPath $backup -Destination $app }
        } catch {
            $keepBackup = $backupCreated
            Write-Warning "Could not restore the previous package. Check $staging."
        }
        throw
    } finally {
        if (-not $keepBackup -and (Test-Path -LiteralPath $staging)) {
            $resolved = (Resolve-Path -LiteralPath $staging).Path
            if ((Split-Path -Parent $resolved) -eq $outputRoot -and (Split-Path -Leaf $resolved) -match '^\.publish-[0-9a-f]{32}$') {
                Remove-Item -LiteralPath $resolved -Recurse -Force -ErrorAction Continue
            }
        }
    }
}
