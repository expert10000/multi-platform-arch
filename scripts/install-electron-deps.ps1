[CmdletBinding()]
param([switch]$CheckOnly)
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$hostRoot = Join-Path $repoRoot "apps/hosts/electron"
$electronRoot = Join-Path $hostRoot "node_modules/electron"
$exe = Join-Path $electronRoot "dist/electron.exe"
$pathFile = Join-Path $electronRoot "path.txt"

$requiredSource = @("package.json","main.cjs","preload.cjs","renderer/index.html")
$missingSource = @($requiredSource | Where-Object { -not (Test-Path (Join-Path $hostRoot $_) -PathType Leaf) })
if ($missingSource.Count -gt 0) {
  Write-Output "ElectronDependencies: source-missing"
  if ($CheckOnly) { exit 0 }
  Write-Output "[electron] Restoring missing tracked application files from local HEAD"
  & node (Join-Path $PSScriptRoot "restore-electron-source.mjs")
  if ($LASTEXITCODE -ne 0) { throw "Electron source recovery failed. See preceding diagnostics." }
  $missingSource = @($requiredSource | Where-Object { -not (Test-Path (Join-Path $hostRoot $_) -PathType Leaf) })
  if ($missingSource.Count -gt 0) { throw "Source recovery incomplete: $($missingSource -join ', ')" }
}

function Get-ElectronState {
  if ((Test-Path $exe -PathType Leaf) -and (Test-Path $pathFile -PathType Leaf) -and
      ((Get-Content -LiteralPath $pathFile -Raw).Trim() -eq "electron.exe")) { return "installed" }
  return "missing"
}
Write-Output "[electron] Checking Electron dependencies"
Write-Output "ElectronDependencies: $(Get-ElectronState)"
if ($CheckOnly) { exit 0 }

$local = Join-Path $repoRoot ".local"
$cache = Join-Path $local "cache/electron"
$temp = Join-Path $local "temp"
$npmCache = Join-Path $local "cache/npm"
foreach ($folder in @($cache,$temp,$npmCache)) { New-Item -ItemType Directory -Force -Path $folder | Out-Null }
$env:npm_config_cache = $npmCache
$env:electron_config_cache = $cache
$env:TEMP = $temp
$env:TMP = $temp
Remove-Item Env:ELECTRON_SKIP_BINARY_DOWNLOAD -ErrorAction SilentlyContinue
if ((Get-ElectronState) -ne "installed") {
  if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { throw "npm is required." }
  Write-Output "[electron] Installing dependencies using repository-local cache"
  npm --prefix $hostRoot install --ignore-scripts=false --foreground-scripts
  $npmExit = $LASTEXITCODE
  if ($npmExit -ne 0) { throw "npm install failed ($npmExit). See installation output." }
  if ((Get-ElectronState) -ne "installed") {
    Write-Output "[electron] Recovering missing binary using verified release archive"
    $package = Get-Content -LiteralPath (Join-Path $electronRoot "package.json") -Raw | ConvertFrom-Json
    $version = [string]$package.version
    if ($version -notmatch '^\d+\.\d+\.\d+$') { throw "Unexpected Electron version: $version" }
    $arch = (& node -p "process.arch").Trim()
    if ($LASTEXITCODE -ne 0 -or $arch -notin @("x64","arm64","ia32")) { throw "Unsupported Electron architecture." }
    $asset = "electron-v$version-win32-$arch.zip"
    $base = "https://github.com/electron/electron/releases/download/v$version"
    $zip = Join-Path $cache $asset
    $checksums = Join-Path $cache "SHASUMS256-v$version.txt"
    Write-Output "[electron] Downloading official checksums for v$version"
    Invoke-WebRequest -UseBasicParsing -TimeoutSec 60 -Uri "$base/SHASUMS256.txt" -OutFile $checksums
    Write-Output "[electron] Checksum manifest downloaded"
    $pattern = '^([a-fA-F0-9]{64})\s+\*?' + [regex]::Escape($asset) + '$'
    $line = Get-Content -LiteralPath $checksums | Where-Object { $_ -match $pattern } | Select-Object -First 1
    if (-not $line -or $line -notmatch $pattern) { throw "Release checksum missing for $asset" }
    $expected = $Matches[1]
    if (-not (Test-Path $zip) -or (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $expected) {
      Write-Output "[electron] Downloading $asset (timeout 600 seconds)"
      Invoke-WebRequest -UseBasicParsing -TimeoutSec 600 -Uri "$base/$asset" -OutFile $zip
      Write-Output "[electron] Download complete: $((Get-Item -LiteralPath $zip).Length) bytes"
    }
    Write-Output "[electron] Verifying SHA-256 of $asset"
    if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $expected) { throw "Electron archive checksum mismatch." }
    $stage = Join-Path $temp ("electron-" + [guid]::NewGuid().ToString("N"))
    try {
      Write-Output "[electron] Extracting verified archive to $stage"
      Expand-Archive -LiteralPath $zip -DestinationPath $stage
      Write-Output "[electron] Extraction complete"
      if (-not (Test-Path (Join-Path $stage "electron.exe") -PathType Leaf)) { throw "Extracted archive missing electron.exe." }
      $dist = Join-Path $electronRoot "dist"
      if (Test-Path $dist) { Remove-Item -LiteralPath $dist -Recurse -Force }
      Move-Item -LiteralPath $stage -Destination $dist
      Set-Content -LiteralPath $pathFile -Value "electron.exe" -Encoding ASCII -NoNewline
    } finally {
      if (Test-Path $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
    }
  }
}
if ((Get-ElectronState) -ne "installed") { throw "Electron executable or path.txt missing after installation." }
Write-Output "[electron] Checking executable version"
$expectedVersion = (Get-Content -LiteralPath (Join-Path $electronRoot "package.json") -Raw | ConvertFrom-Json).version
# Invoke the same bounded executable probe as Central Admin, with an explicit
# Electron version query. Avoid PowerShell GUI executable exit-code ambiguity.
$probe = 'const {execFileSync}=require("node:child_process");const output=execFileSync(process.argv[1],["-p","process.versions.electron"],{timeout:8000,windowsHide:true,encoding:"utf8",env:{...process.env,ELECTRON_RUN_AS_NODE:"1"}}).trim();console.log(output);if(output!==process.argv[2])process.exitCode=1;'
node -e $probe $exe $expectedVersion
if ($LASTEXITCODE -ne 0) { throw "Electron executable version check failed (expected $expectedVersion)." }
Write-Output "[electron] Verified executable: $exe"
Write-Output "ElectronDependencies: installed"
