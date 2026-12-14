[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"

if ($env:OS -ne "Windows_NT" -or [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne "X64") {
  throw "The portable .NET build tools require x64 Windows."
}

$sdkVersion = "10.0.405"
$sdkFeatureBand = "10.0.400"
$sdkArchiveHash = "0f6f74b00a3a610520f722ae54ef00fdd5039df797eae23f42ed705a0d7d156759ca4aedbf888f5039d60d75e9a547e330e03e3f73a567a06c519fb09237c282"
$repoRoot = Split-Path -Parent $PSScriptRoot
$toolsFolder = Join-Path $repoRoot "bin"
$sdkRoot = Join-Path $toolsFolder "portable-dotnet"
$dotnet = Join-Path $sdkRoot "dotnet.exe"
$archiveName = "dotnet-sdk-$sdkVersion-win-x64.zip"
$archiveUrl = "https://builds.dotnet.microsoft.com/dotnet/Sdk/$sdkVersion/$archiveName"
$archive = Join-Path $toolsFolder $archiveName

$null = New-Item -ItemType Directory -Force -Path $toolsFolder
$lockPath = Join-Path $toolsFolder "portable-dotnet-install.lock"
try {
  $installLock = [System.IO.File]::Open($lockPath, "OpenOrCreate", "ReadWrite", "None")
}
catch [System.IO.IOException] {
  throw "Cannot acquire the portable .NET setup lock at $lockPath. $($_.Exception.Message)"
}

try {
  $null = New-Item -ItemType Directory -Force -Path $sdkRoot
  # Child commands inherit these settings from the checkout bootstrap process.
  $env:DOTNET_CLI_HOME = Join-Path $sdkRoot "cli"
  $env:DOTNET_CLI_TELEMETRY_OPTOUT = "1"
  $env:DOTNET_CLI_WORKLOAD_UPDATE_NOTIFY_DISABLE = "true"
  $env:DOTNET_GENERATE_ASPNET_CERTIFICATE = "false"
  $env:DOTNET_ADD_GLOBAL_TOOLS_TO_PATH = "false"
  $env:DOTNET_NOLOGO = "1"
  $env:NUGET_PACKAGES = Join-Path $sdkRoot "nuget-packages"
  $env:NUGET_HTTP_CACHE_PATH = Join-Path $sdkRoot "nuget-http"
  $env:NUGET_PLUGINS_CACHE_PATH = Join-Path $sdkRoot "nuget-plugins"
  $env:NUGET_SCRATCH = Join-Path $sdkRoot "nuget-scratch"
  $env:TEMP = Join-Path $sdkRoot "temp"
  $env:TMP = $env:TEMP
  $null = New-Item -ItemType Directory -Force -Path $env:TEMP

  # Use the pinned SDK for the workload, even inside another .NET checkout.
  $sdkConfig = @{ sdk = @{ version = $sdkVersion; rollForward = "disable" } }
  $sdkConfig | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $sdkRoot "global.json") -Encoding Ascii

  Push-Location $sdkRoot
  try {
    $resolvedVersion = if (Test-Path -LiteralPath $dotnet -PathType Leaf) { & $dotnet --version }
    if ($resolvedVersion -ne $sdkVersion -or
        -not (Test-Path -LiteralPath (Join-Path $sdkRoot "sdk/$sdkVersion/MSBuild.dll") -PathType Leaf)) {
      Write-Host "[portable .NET] Downloading .NET SDK $sdkVersion"
      try {
        & curl.exe --fail --silent --show-error --location --retry 3 --connect-timeout 30 --output $archive $archiveUrl
        if ($LASTEXITCODE -ne 0) {
          throw "Downloading .NET SDK $sdkVersion failed (curl exit code $LASTEXITCODE)."
        }
        if ((Get-FileHash -LiteralPath $archive -Algorithm SHA512).Hash -ne $sdkArchiveHash) {
          throw "The SHA-512 checksum for the downloaded .NET SDK $sdkVersion did not match."
        }

        Write-Host "[portable .NET] Extracting .NET SDK to $sdkRoot"
        & tar.exe -xf $archive -C $sdkRoot
        if ($LASTEXITCODE -ne 0) {
          throw "Extracting .NET SDK $sdkVersion failed (tar exit code $LASTEXITCODE)."
        }
      }
      finally {
        if (Test-Path -LiteralPath $archive -PathType Leaf) {
          Remove-Item -LiteralPath $archive -Force
        }
      }
    }

    $resolvedVersion = & $dotnet --version
    if ($LASTEXITCODE -ne 0 -or $resolvedVersion -ne $sdkVersion) {
      throw "The workspace .NET SDK at $dotnet could not run version $sdkVersion."
    }

    # Workload list can include Visual Studio workloads from outside the checkout.
    $workloadRecord = Join-Path $sdkRoot "metadata/workloads/$sdkFeatureBand/InstalledWorkloads/maui-windows"
    if (-not (Test-Path -LiteralPath $workloadRecord -PathType Leaf)) {
      Write-Host "[portable .NET] Installing the maui-windows workload under $sdkRoot"
      $workloadArguments = @("workload", "install", "maui-windows", "--skip-manifest-update",
        "--source", "https://api.nuget.org/v3/index.json", "--temp-dir", $env:TEMP)
      & $dotnet @workloadArguments
      if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $workloadRecord -PathType Leaf)) {
        throw "The maui-windows workload did not install into the workspace SDK."
      }
    }
  }
  finally {
    Pop-Location
  }

  $env:DZONE_DOTNET_PATH = $dotnet
  $env:DOTNET_ROOT = $sdkRoot
  $env:DOTNET_ROOT_X64 = $sdkRoot
  if (($env:Path -split ";") -notcontains $sdkRoot) {
    $env:Path = "$sdkRoot;$env:Path"
  }
  Write-Host "[portable .NET] .NET SDK $sdkVersion and maui-windows are ready in $sdkRoot"
}
finally {
  $installLock.Dispose()
}
