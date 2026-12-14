[CmdletBinding()]
param(
    [switch] $SetupOnly,
    [switch] $Rebuild,
    [switch] $Docker,
    [ValidateSet('electron', 'maui', 'uno', 'uno-wasm', 'python', 'aspnet')]
    [string[]] $DockerProfile = @()
)

$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT' -or [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne 'X64') {
    throw 'This checkout bootstrap requires Windows x64.'
}

$repoRoot = Split-Path -Parent $PSScriptRoot
$node = Join-Path $repoRoot 'bin/portable-node/node.exe'
$packageRoot = Join-Path $repoRoot 'dist/portable/win-x64'
$packages = @(
    @{ Key = 'uno'; Exe = 'DzoneUno.exe' },
    @{ Key = 'maui'; Exe = 'DzoneMauiHost.exe' }
)

Push-Location $repoRoot
try {
    & (Join-Path $PSScriptRoot 'setup-portable-node.ps1')
    & (Join-Path $PSScriptRoot 'setup-portable-dotnet.ps1')
    $env:PATH = (Split-Path -Parent $node) + [IO.Path]::PathSeparator +
        (Split-Path -Parent $env:DZONE_DOTNET_PATH) + [IO.Path]::PathSeparator + $env:PATH
    $env:NPM_CONFIG_CACHE = Join-Path $repoRoot 'bin/npm-cache'
    $env:DZONE_DOCKER_PROJECT = 'paper5-shared-platform-checkout'

    foreach ($package in $packages) {
        $key = $package.Key
        $exe = Join-Path $packageRoot "$key/$($package.Exe)"
        $runtime = Join-Path $packageRoot "$key/coreclr.dll"
        $archive = Join-Path $packageRoot "$key-win-x64.zip"
        if ($Rebuild -or -not ((Test-Path -LiteralPath $exe -PathType Leaf) -and
            (Test-Path -LiteralPath $runtime -PathType Leaf) -and (Test-Path -LiteralPath $archive -PathType Leaf))) {
            & (Join-Path $PSScriptRoot 'publish-portable-windows.ps1') -HostApp $key -DotnetPath $env:DZONE_DOTNET_PATH
        } else {
            Write-Host "Using existing $key package in $packageRoot"
        }
    }

    if ($Docker -or $DockerProfile.Count -gt 0) {
        $dockerCommand = Get-Command docker.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
        if (-not $dockerCommand) { throw 'Docker mode requires Docker Desktop with the Compose CLI.' }
        $engineType = & $dockerCommand.Source info --format '{{.OSType}}'
        if ($LASTEXITCODE -ne 0 -or $engineType -ne 'linux') {
            throw 'Start Docker Desktop with its Linux engine, then rerun the checkout bootstrap.'
        }

        $composeArguments = @('compose', '--project-name', $env:DZONE_DOCKER_PROJECT, '-f', 'deploy/docker/compose.yaml')
        $extended = $DockerProfile -contains 'python' -or $DockerProfile -contains 'aspnet'
        if ($DockerProfile | Where-Object { $_ -in @('electron', 'maui', 'uno', 'uno-wasm') }) {
            $composeArguments += @('-f', 'deploy/docker/desktop.compose.yaml')
        }
        if ($extended) { $composeArguments += @('-f', 'deploy/docker/extended.compose.yaml') }
        $composeArguments += @('-f', 'deploy/docker/checkout.compose.yaml')
        if ($extended) { $composeArguments += @('-f', 'deploy/docker/checkout-extended.compose.yaml') }
        foreach ($profile in $DockerProfile) { $composeArguments += @('--profile', $profile) }
        & $dockerCommand.Source @composeArguments up --build -d
        if ($LASTEXITCODE -ne 0) { throw "Docker Compose setup failed with exit code $LASTEXITCODE." }
    }

    if (-not $SetupOnly) {
        $env:DZONE_PORTABLE_ROOT = $packageRoot
        $adminPort = if ($env:PORT) { $env:PORT } else { '3400' }
        Write-Host "Open Central Admin at http://127.0.0.1:$adminPort/ and select Portable."
        & $node (Join-Path $PSScriptRoot 'start-central-admin.js')
        if ($LASTEXITCODE -ne 0) { throw "Central Admin exited with code $LASTEXITCODE." }
    }
} finally {
    Pop-Location
}
