[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) {
    throw 'The portable Node setup requires Windows.'
}

# The version and SHA-256 come from the versioned Node.js release directory.
$version = 'v22.24.0'
$archiveName = "node-${version}-win-x64.zip"
$archiveSha256 = '4263b6f719b291ceec663d4416100e745429f3981e76eb97d362409e635e3366'
$binRoot = Join-Path (Split-Path -Parent $PSScriptRoot) 'bin'
[IO.Directory]::CreateDirectory($binRoot) | Out-Null
$binRoot = (Resolve-Path -LiteralPath $binRoot).Path
$nodeRoot = Join-Path $binRoot 'portable-node'

function Test-PortableNode([string] $Folder) {
    $exe = Join-Path $Folder 'node.exe'
    foreach ($required in @($exe, (Join-Path $Folder 'npm.cmd'), (Join-Path $Folder 'node_modules/npm/bin/npm-cli.js'))) {
        if (-not (Test-Path -LiteralPath $required -PathType Leaf)) { return $false }
    }
    try {
        $installedVersion = & $exe --version
        return $LASTEXITCODE -eq 0 -and $installedVersion -eq $version
    } catch {
        return $false
    }
}

$lock = [IO.File]::Open((Join-Path $binRoot '.portable-node.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
try {
    if (Test-PortableNode $nodeRoot) {
        Write-Host "Node.js $version is available in $nodeRoot"
        return
    }

    $staging = Join-Path $binRoot ('.portable-node-' + [Guid]::NewGuid().ToString('N'))
    [IO.Directory]::CreateDirectory($staging) | Out-Null
    $backup = Join-Path $staging 'previous'
    try {
        Write-Host "Installing Node.js $version in $nodeRoot"
        $archive = Join-Path $staging $archiveName
        $ProgressPreference = 'SilentlyContinue'
        Invoke-WebRequest -UseBasicParsing -Uri "https://nodejs.org/dist/$version/$archiveName" -OutFile $archive
        if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $archiveSha256) {
            throw "The downloaded Node.js archive failed SHA-256 verification."
        }

        Add-Type -AssemblyName System.IO.Compression.FileSystem
        [IO.Compression.ZipFile]::ExtractToDirectory($archive, $staging)
        $extracted = Join-Path $staging "node-${version}-win-x64"
        if (-not (Test-PortableNode $extracted)) {
            throw "The Node.js archive did not contain a working $version installation."
        }

        if ([IO.Directory]::Exists($nodeRoot)) {
            [IO.Directory]::Move($nodeRoot, $backup)
        }
        try {
            [IO.Directory]::Move($extracted, $nodeRoot)
        } catch {
            if ([IO.Directory]::Exists($backup)) { [IO.Directory]::Move($backup, $nodeRoot) }
            throw
        }
    } finally {
        # If a replacement cannot be restored, leave the original installation in staging.
        if ((Test-Path -LiteralPath $nodeRoot -PathType Container) -or -not [IO.Directory]::Exists($backup)) {
            $resolved = (Resolve-Path -LiteralPath $staging).Path
            if ((Split-Path -Parent $resolved) -eq $binRoot -and (Split-Path -Leaf $resolved) -match '^\.portable-node-[0-9a-f]{32}$') {
                Remove-Item -LiteralPath $resolved -Recurse -Force -ErrorAction Continue
            }
        }
    }
} finally {
    $lock.Dispose()
}
