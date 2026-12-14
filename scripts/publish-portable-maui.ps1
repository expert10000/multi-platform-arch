[CmdletBinding()]
param(
  [string]$OutputPath = (Join-Path $PSScriptRoot "../dist/portable/win-x64/maui"),
  [string]$DotnetPath = $env:DZONE_DOTNET_PATH
)

$ErrorActionPreference = "Stop"

if ([System.Environment]::OSVersion.Platform -ne [System.PlatformID]::Win32NT) {
  throw "Publishing portable MAUI requires Windows."
}

$repoRoot = Split-Path -Parent $PSScriptRoot
$output = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputPath)
$project = Join-Path $repoRoot "apps/hosts/maui/DzoneMauiHost/DzoneMauiHost.csproj"
$framework = "net10.0-windows10.0.19041.0"

if (-not $DotnetPath) {
  $localDotnet = Join-Path $repoRoot "bin/portable-dotnet/dotnet.exe"
  $DotnetPath = if (Test-Path -LiteralPath $localDotnet -PathType Leaf) { $localDotnet } else { "dotnet.exe" }
}

$dotnet = Get-Command $DotnetPath -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $dotnet) {
  throw "The .NET 10 SDK with the maui-windows workload is required. Set DZONE_DOTNET_PATH to its dotnet.exe."
}

Push-Location $repoRoot
try {
  & $dotnet.Source publish $project --configuration Release --framework $framework --output $output `
    --self-contained true "-p:TargetFrameworks=$framework" "-p:RuntimeIdentifierOverride=win-x64" `
    "-p:WindowsPackageType=None" "-p:WindowsAppSDKSelfContained=true" "-p:DzonePortable=true"
  if ($LASTEXITCODE -ne 0) {
    throw "Publishing portable MAUI failed with exit code $LASTEXITCODE. Verify that $($dotnet.Source) has the .NET 10 SDK and the maui-windows workload."
  }
} finally {
  Pop-Location
}

foreach ($file in @("DzoneMauiHost.exe", "coreclr.dll", "Microsoft.UI.Xaml.dll")) {
  if (-not (Test-Path -LiteralPath (Join-Path $output $file) -PathType Leaf)) {
    throw "The portable MAUI publish is missing $file in $output."
  }
}
