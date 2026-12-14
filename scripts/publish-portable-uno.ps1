[CmdletBinding()]
param(
  [string]$OutputPath = (Join-Path $PSScriptRoot "../dist/portable/win-x64/uno"),
  [string]$DotnetPath
)

$ErrorActionPreference = "Stop"

if ($env:OS -ne "Windows_NT" -or [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne "X64") {
  throw "Publish Uno Desktop from x64 Windows."
}

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$projectFolder = Join-Path $repoRoot "apps/hosts/uno-desktop"
$outputFolder = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputPath)

if (-not $DotnetPath) {
  $localDotnet = Join-Path $repoRoot "bin/portable-dotnet/dotnet.exe"
  $DotnetPath = if (Test-Path -LiteralPath $localDotnet -PathType Leaf) { $localDotnet } else { "dotnet.exe" }
}
$dotnet = (Get-Command $DotnetPath -CommandType Application).Source

Push-Location $projectFolder
try {
  & $dotnet publish DzoneUno.csproj --configuration Release --framework net10.0-desktop --runtime win-x64 `
    --self-contained true --output $outputFolder -p:PublishTrimmed=false
  if ($LASTEXITCODE -ne 0) {
    throw "Uno Desktop publish failed with exit code $LASTEXITCODE. The build requires the .NET 10 x64 SDK."
  }
  if (-not (Test-Path -LiteralPath (Join-Path $outputFolder "DzoneUno.exe") -PathType Leaf)) {
    throw "Uno Desktop publish did not produce DzoneUno.exe in $outputFolder."
  }
}
finally {
  Pop-Location
}
