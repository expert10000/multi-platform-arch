[CmdletBinding()]
param([string] $OutputPath)
$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT' -or [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne 'X64') {
    throw 'Build on x64 Windows, not the clean test VM.'
}
$repo = Split-Path -Parent $PSScriptRoot
Push-Location $repo
try {
    $commit = & git rev-parse HEAD
    if ($LASTEXITCODE -ne 0) { throw 'Cannot identify source commit.' }
    $dirty = @(& git status --porcelain --untracked-files=normal)
    if ($LASTEXITCODE -ne 0 -or $dirty.Count -gt 0) { throw 'A clean committed checkout is required.' }
    if (-not $OutputPath) { $OutputPath = Join-Path $repo ('dist/portable/vm-acceptance-' + [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ')) }
    $out = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputPath)
    if (Test-Path -LiteralPath $out) { throw "Use a new output directory: $out" }
    # Rebuild using the existing production publisher, never relabel old ZIPs.
    & (Join-Path $PSScriptRoot 'setup-portable-windows.ps1') -SetupOnly -Rebuild
    if ((& git rev-parse HEAD) -ne $commit -or @(& git status --porcelain --untracked-files=normal).Count -ne 0) { throw 'Checkout changed during publishing.' }
    $node = Join-Path $repo 'bin/portable-node/node.exe'
    $dotnet = $env:DZONE_DOTNET_PATH
    $nodeVersion = & $node --version
    if ($LASTEXITCODE -ne 0) { throw 'Cannot determine Node version.' }
    $dotnetVersion = & $dotnet --version
    if ($LASTEXITCODE -ne 0) { throw 'Cannot determine SDK version.' }
    New-Item -ItemType Directory -Path $out | Out-Null
    foreach ($name in @('uno-win-x64.zip','maui-win-x64.zip')) {
        Copy-Item -LiteralPath (Join-Path $repo "dist/portable/win-x64/$name") -Destination $out
    }
    # Separate loopback backend fixture: source at exact commit, no user data or SDK.
    & git archive --format=zip "--output=$out/backend-source.zip" $commit package.json apps/backends/node packages/platform apps/hosts/admin/public apps/hosts/web/public apps/hosts/shared/public
    if ($LASTEXITCODE -ne 0) { throw 'Cannot archive backend source.' }
    Copy-Item -LiteralPath $node -Destination (Join-Path $out 'node.exe')
    Copy-Item -LiteralPath (Join-Path (Split-Path -Parent $node) 'LICENSE') -Destination (Join-Path $out 'node-LICENSE')
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'test-portable-windows-acceptance.ps1') -Destination $out
    $files = @(Get-ChildItem -LiteralPath $out -File | Sort-Object Name | ForEach-Object {
        [ordered]@{name=$_.Name;bytes=$_.Length;sha256=(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash}
    })
    [ordered]@{schemaVersion=1;sourceCommit=$commit;builtUtc=[DateTime]::UtcNow.ToString('o');nodeVersion=$nodeVersion;dotnetSdkVersion=$dotnetVersion;buildOS=[Environment]::OSVersion.VersionString;target='win-x64';files=$files} |
        ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $out 'manifest.json') -Encoding UTF8
    Write-Host "Transfer this folder to the clean VM: $out"
    Write-Host 'Record manifest SHA256 independently before transfer:'
    Get-FileHash -LiteralPath (Join-Path $out 'manifest.json') -Algorithm SHA256
} finally { Pop-Location }
