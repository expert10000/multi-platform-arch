[CmdletBinding()]
param(
    [string] $BundlePath = $PSScriptRoot,
    [Parameter(Mandatory=$true)][string] $RunRoot,
    [Parameter(Mandatory=$true)][ValidatePattern('^[0-9a-fA-F]{64}$')][string] $ManifestSha256,
    [switch] $CleanSnapshotConfirmed,
    [ValidateRange(1024,65535)][int] $Port=3400
)
$ErrorActionPreference='Stop'
if ($env:OS -ne 'Windows_NT' -or [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne 'X64') { throw 'Use an interactive x64 Windows VM.' }
$bundle=(Resolve-Path -LiteralPath $BundlePath).Path
$root=$ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($RunRoot)
if (Test-Path -LiteralPath $root) { throw 'RunRoot must be new.' }
$evidence=Join-Path $root 'evidence'
New-Item -ItemType Directory -Path $evidence -Force | Out-Null
$baseUrl="http://127.0.0.1:$Port"
$runId=[Guid]::NewGuid().ToString('N').Substring(0,12)
$workspaceName="Portable VM $runId"
$title="Portable document $runId"
$updatedTitle="$title relocated"
$checks=New-Object 'System.Collections.Generic.List[object]'
$owned=New-Object 'System.Collections.Generic.List[object]'
$manifest=$null
$current='manifest'
$started=[DateTime]::UtcNow
$expected=@('manifest','prerequisites','extract-uno-A','extract-maui-A','extract-uno-B','extract-maui-B',
 'backend-start','uno-A-start','uno-A-create','uno-A-close','maui-A-start','maui-A-read','maui-A-close',
 'backend-stop','backend-restart','backend-persistence','uno-B-start','uno-B-read','uno-B-update',
 'uno-B-close','maui-B-start','maui-B-read','maui-B-close','backend-final-persistence','inventory-final')
$environment=@{}
foreach ($key in @('PORT','DZONE_HOST','DZONE_STORAGE_MODE','DZONE_SHARED_SQLITE_PATH','DZONE_FILE_STORAGE_PATH','DZONE_BACKEND_URL','DZONE_ADMIN_MANAGED','DZONE_ADMIN_CONFIG_PATH')) {
    $environment[$key]=[Environment]::GetEnvironmentVariable($key,'Process')
}
function Save-Json($Value,[string]$Name) {
    ConvertTo-Json -InputObject $Value -Depth 12 | Set-Content -LiteralPath (Join-Path $evidence $Name) -Encoding UTF8
}
function Save-Report {
    $rows=@($expected | ForEach-Object {
        $id=$_
        $result=$checks | Where-Object {$_.check -eq $id} | Select-Object -Last 1
        if ($result) {$result} else {[pscustomobject]@{check=$id;status='NOT_RUN';utc=$null;detail=$null}}
    })
    $overall=if ($rows.status -contains 'FAIL') {'FAIL'} elseif (@($rows | Where-Object {$_.status -ne 'PASS'}).Count -eq 0) {'PASS'} else {'INCOMPLETE'}
    Save-Json ([ordered]@{schemaVersion=1;runId=$runId;sourceCommit=$(if ($manifest) {$manifest.sourceCommit});manifestSha256=$ManifestSha256;startUtc=$started.ToString('o');updatedUtc=[DateTime]::UtcNow.ToString('o');backend=$baseUrl;cleanSnapshotAttested=[bool]$CleanSnapshotConfirmed;overall=$overall;checks=$rows}) 'acceptance.json'
    $rows | Select-Object check,status,utc,@{Name='detail';Expression={ConvertTo-Json -InputObject $_.detail -Depth 10 -Compress}} |
        Export-Csv -LiteralPath (Join-Path $evidence 'acceptance.csv') -NoTypeInformation -Encoding UTF8
}
function Record([string]$Id,[string]$Status,$Detail) {
    $checks.Add([pscustomobject]@{check=$Id;status=$Status;utc=[DateTime]::UtcNow.ToString('o');detail=$Detail})
    Save-Report
    Write-Host "$Id : $Status"
}
function Get-Prerequisites {
    $paths=@((Join-Path $env:ProgramFiles 'dotnet'),(Join-Path ([Environment]::GetEnvironmentVariable('ProgramFiles(x86)')) 'dotnet'),(Join-Path $env:LOCALAPPDATA 'Microsoft/dotnet'),(Join-Path $env:USERPROFILE '.dotnet'))
    if ($env:DOTNET_ROOT) {$paths+=$env:DOTNET_ROOT}
    $commands=@(foreach ($name in @('dotnet.exe','msbuild.exe','devenv.exe','node.exe','npm.cmd','git.exe','python.exe','java.exe','docker.exe')) {
        Get-Command $name -CommandType Application -All -ErrorAction SilentlyContinue | ForEach-Object {[pscustomobject]@{name=$name;path=$_.Source}}
    })
    $dotnet=@($paths | Sort-Object -Unique | ForEach-Object {
        [pscustomobject]@{path=$_;sdk=@(Get-ChildItem -LiteralPath (Join-Path $_ 'sdk') -Directory -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Name);runtimes=@(Get-ChildItem -LiteralPath (Join-Path $_ 'shared') -Directory -ErrorAction SilentlyContinue | ForEach-Object {Get-ChildItem -LiteralPath $_.FullName -Directory | Select-Object -ExpandProperty FullName})}
    })
    $installed=@(Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*','HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*','HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue |
        Where-Object {$_.DisplayName -match 'Visual Studio|Visual C\+\+|\.NET|Windows App Runtime|Windows SDK|MAUI|Node.js'} | Select-Object DisplayName,DisplayVersion | Sort-Object DisplayName,DisplayVersion)
    $appx=@();$appxError=$null
    try {$appx=@(Get-AppxPackage -ErrorAction Stop | Where-Object {$_.Name -match 'WindowsAppRuntime|VCLibs|NET.Native'} | Select-Object Name,Version,Architecture | Sort-Object Name,Version)} catch {$appxError=$_.Exception.Message}
    $os=Get-CimInstance Win32_OperatingSystem
    $admin=([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    [ordered]@{os=$os.Caption;version=$os.Version;build=$os.BuildNumber;architecture=$os.OSArchitecture;powershell=$PSVersionTable.PSVersion.ToString();administrator=$admin;commands=$commands;dotnet=$dotnet;installed=$installed;appx=$appx;appxInventoryError=$appxError}
}
function Assert-Clean($Inventory) {
    if (-not $CleanSnapshotConfirmed) {throw 'Restore a fresh Windows snapshot and use -CleanSnapshotConfirmed.'}
    if ($Inventory.administrator) {throw 'Use non-elevated interactive PowerShell.'}
    if ($Inventory.appxInventoryError) {throw 'Could not inventory current-user AppX runtime packages.'}
    if (@($Inventory.dotnet | Where-Object {$_.sdk.Count -gt 0}).Count -gt 0 -or
        @($Inventory.commands | Where-Object {$_.name -in @('msbuild.exe','devenv.exe','node.exe','npm.cmd')}).Count -gt 0 -or
        @($Inventory.installed | Where-Object {$_.DisplayName -match '\.NET SDK|Windows SDK|Visual Studio (Community|Professional|Enterprise|Build Tools)|Visual Studio Build Tools|Node.js'}).Count -gt 0) {throw 'Development tools or global Node detected.'}
    foreach ($cmd in @($Inventory.commands | Where-Object {$_.name -eq 'dotnet.exe'})) {
        $exe=$cmd.path
        $sdks=@(& $exe --list-sdks)
        if ($LASTEXITCODE -ne 0 -or $sdks.Count -gt 0) {throw 'Detected dotnet host has SDKs or could not be inspected.'}
    }
}
function Api([string]$Route) {
    $response=Invoke-RestMethod -Uri "$baseUrl$Route" -Method Get -TimeoutSec 5
    if ($response -is [array]) {foreach ($item in $response) {$item}} else {$response}
}
function Is-PortOpen {
    $socket=New-Object System.Net.Sockets.TcpClient
    try {$socket.Connect('127.0.0.1',$Port);return $true} catch {return $false} finally {$socket.Dispose()}
}
function Stop-Owned($Process) {
    $Process.Refresh()
    if (-not $Process.HasExited) {$Process.Kill();if (-not $Process.WaitForExit(15000)) {throw "Process $($Process.Id) did not exit."}}
}
function Start-Backend([string]$Phase) {
    if (Is-PortOpen) {throw "Port $Port already in use."}
    $env:PORT=[string]$Port
    $env:DZONE_HOST='127.0.0.1'
    $env:DZONE_STORAGE_MODE='shared'
    $env:DZONE_SHARED_SQLITE_PATH=Join-Path $root 'state/platform.sqlite'
    $env:DZONE_FILE_STORAGE_PATH=Join-Path $root 'state/files'
    $env:DZONE_ADMIN_MANAGED='0'
    $env:DZONE_ADMIN_CONFIG_PATH=$null
    $clock=[Diagnostics.Stopwatch]::StartNew()
    $startOptions=@{FilePath=(Join-Path $bundle 'node.exe');ArgumentList='apps/backends/node/src/index.js';WorkingDirectory=(Join-Path $root 'backend');PassThru=$true;RedirectStandardOutput=(Join-Path $evidence "$Phase.stdout.log");RedirectStandardError=(Join-Path $evidence "$Phase.stderr.log")}
    $p=Start-Process @startOptions
    $owned.Add($p)
    $health=$null
    while ($clock.Elapsed.TotalSeconds -lt 45) {
        $p.Refresh();if ($p.HasExited) {throw "Backend exited ($($p.ExitCode)); see log."}
        try {$health=Api '/health'} catch {$health=$null}
        if ($health.ok -eq $true -and $health.runtime -eq 'node') {break}
        Start-Sleep -Milliseconds 300
    }
    if ($health.ok -ne $true -or $health.runtime -ne 'node') {throw 'Node backend did not become healthy.'}
    $listener=@(Get-NetTCPConnection -LocalPort $Port -State Listen | Where-Object {$_.LocalAddress -eq '127.0.0.1'})
    if ($listener.Count -ne 1 -or $listener[0].OwningProcess -ne $p.Id) {throw 'Backend PID does not own loopback listener.'}
    Record $Phase PASS @{pid=$p.Id;health=$health;healthyMilliseconds=$clock.ElapsedMilliseconds;database=$env:DZONE_SHARED_SQLITE_PATH}
    return $p
}
function Start-Client([string]$HostKey,[string]$Location) {
    $exeName=if ($HostKey -eq 'uno') {'DzoneUno.exe'} else {'DzoneMauiHost.exe'}
    $folder=Join-Path $root "$Location/$HostKey"
    $exe=Join-Path $folder $exeName
    $clock=[Diagnostics.Stopwatch]::StartNew()
    $env:DZONE_BACKEND_URL=$baseUrl
    $p=Start-Process -FilePath $exe -WorkingDirectory $folder -PassThru
    $owned.Add($p)
    $window=0
    while ($clock.Elapsed.TotalSeconds -lt 45) {
        $p.Refresh();if ($p.HasExited) {throw "$HostKey exited before window check (exit $($p.ExitCode))."}
        $window=$p.MainWindowHandle.ToInt64()
        if ($window -ne 0) {break}
        Start-Sleep -Milliseconds 250
    }
    if ($window -eq 0) {throw "No main window for $HostKey within 45 seconds."}
    Record "$HostKey-$($Location.Substring(0,1))-start" PASS @{pid=$p.Id;exe=$exe;backend=$baseUrl;windowMilliseconds=$clock.ElapsedMilliseconds;windowTitle=$p.MainWindowTitle}
    return $p
}
function Confirm-Gui([string]$Id,[string]$Instruction,$Process) {
    $screenshot=Join-Path $evidence "$Id.png"
    Write-Host $Instruction
    Write-Host "Save cropped app screenshot as: $screenshot"
    $answer=Read-Host 'After observing the exact UI result and saving a PNG, type PASS; otherwise FAIL'
    $Process.Refresh()
    if ($answer -cne 'PASS' -or $Process.HasExited -or -not (Test-Path -LiteralPath $screenshot -PathType Leaf)) {throw "GUI check $Id not confirmed with a live process and screenshot."}
    Add-Type -AssemblyName System.Drawing
    $img=[Drawing.Image]::FromFile($screenshot)
    try {if ($img.RawFormat.Guid -ne [Drawing.Imaging.ImageFormat]::Png.Guid) {throw 'Screenshot must be PNG.'}} finally {$img.Dispose()}
    return @{operatorAttested=$true;pid=$Process.Id;screenshot="$Id.png";sha256=(Get-FileHash -LiteralPath $screenshot -Algorithm SHA256).Hash;observation=$Instruction}
}
function Close-Client([string]$Id,$Process) {
    Write-Host 'Close the app using its window close button (X).'
    if ((Read-Host 'Type CLOSED after closing the application') -cne 'CLOSED' -or -not $Process.WaitForExit(15000)) {throw 'Client did not close normally.'}
    if ($Process.ExitCode -ne 0) {throw "Client exited with code $($Process.ExitCode)."}
    Record $Id PASS @{pid=$Process.Id;exitCode=$Process.ExitCode}
}
function Assert-Document($Document,[string]$ExpectedTitle,[string]$ExpectedStatus) {
    if ($Document.title -cne $ExpectedTitle -or $Document.status -cne $ExpectedStatus -or $Document.workspaceId -ne $workspace.id -or @($Document.tags) -notcontains 'portable-vm') {throw 'Unexpected document metadata.'}
}
try {
    $manifestPath=Join-Path $bundle 'manifest.json'
    if ((Get-FileHash -LiteralPath $manifestPath -Algorithm SHA256).Hash -ne $ManifestSha256) {throw 'Manifest hash mismatch.'}
    $manifest=Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
    if ($manifest.schemaVersion -ne 1 -or $manifest.target -ne 'win-x64' -or $manifest.sourceCommit -notmatch '^[a-f0-9]{40}$') {throw 'Unsupported manifest.'}
    $required=@('uno-win-x64.zip','maui-win-x64.zip','backend-source.zip','node.exe','node-LICENSE','test-portable-windows-acceptance.ps1')
    if (@($manifest.files).Count -ne $required.Count) {throw 'Unexpected bundle file list.'}
    foreach ($name in $required) {
        $entry=@($manifest.files | Where-Object {$_.name -ceq $name})
        $path=Join-Path $bundle $name
        if ($entry.Count -ne 1 -or (Get-Item -LiteralPath $path).Length -ne $entry[0].bytes -or (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $entry[0].sha256) {throw "Bundle integrity mismatch: $name"}
    }
    Copy-Item -LiteralPath $manifestPath -Destination $evidence
    Record manifest PASS @{sourceCommit=$manifest.sourceCommit;files=$manifest.files}
    $current='prerequisites'
    $inventory=Get-Prerequisites
    Save-Json $inventory 'prerequisites-before.json'
    Assert-Clean $inventory
    $nodeVersion=& (Join-Path $bundle 'node.exe') --version
    if ($LASTEXITCODE -ne 0 -or $nodeVersion -ne $manifest.nodeVersion) {throw 'Backend Node version mismatch.'}
    Record prerequisites PASS @{inventory='prerequisites-before.json';snapshotAttested=$true;scope='no detected SDK/IDE/global Node; baseline runtimes recorded'}
    foreach ($location in @('A-original','B-relocated directory')) {
        foreach ($hostKey in @('uno','maui')) {
            $current="extract-$hostKey-$($location.Substring(0,1))"
            $target=Join-Path $root $location
            New-Item -ItemType Directory -Path $target -Force | Out-Null
            $archive=Join-Path $bundle "$hostKey-win-x64.zip"
            Expand-Archive -LiteralPath $archive -DestinationPath $target
            $dir=Join-Path $target $hostKey
            $files=@(Get-ChildItem -LiteralPath $dir -File -Recurse -Force)
            $exe=if ($hostKey -eq 'uno') {'DzoneUno.exe'} else {'DzoneMauiHost.exe'}
            $needed=@($exe,'coreclr.dll')
            if ($hostKey -eq 'maui') {$needed+='Microsoft.UI.Xaml.dll'}
            $fileEvidence=@($needed | ForEach-Object {$f=Join-Path $dir $_;@{name=$_;bytes=(Get-Item -LiteralPath $f).Length;sha256=(Get-FileHash -LiteralPath $f -Algorithm SHA256).Hash}})
            Record $current PASS @{path=$dir;zipBytes=(Get-Item -LiteralPath $archive).Length;zipSha256=(Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash;extractedBytes=($files | Measure-Object -Property Length -Sum).Sum;fileCount=$files.Count;requiredFiles=$fileEvidence}
        }
    }
    $current='backend-start'
    Expand-Archive -LiteralPath (Join-Path $bundle 'backend-source.zip') -DestinationPath (Join-Path $root 'backend')
    $backend=Start-Backend $current
    if (@(Api '/workspaces').Count -ne 0) {throw 'Backend is not empty.'}
    $current='uno-A-start';$uno=Start-Client 'uno' 'A-original'
    $current='uno-A-create'
    $gui=Confirm-Gui $current "In Uno: ONLINE node at $baseUrl; create workspace '$workspaceName', then document '$title' with tag 'portable-vm'. Confirm draft and visible document ID." $uno
    $matches=@(Api '/workspaces' | Where-Object {$_.name -ceq $workspaceName})
    if ($matches.Count -ne 1) {throw 'Expected exactly one workspace created through Uno.'}
    $workspace=$matches[0]
    $documents=@(Api "/documents?workspaceId=$($workspace.id)")
    if ($documents.Count -ne 1) {throw 'Expected exactly one document from Uno.'}
    $doc=Api "/documents/$($documents[0].id)"
    Assert-Document $doc $title 'draft'
    Save-Json $doc 'uno-created-document.json'
    Record $current PASS @{id=$doc.id;workspaceId=$workspace.id;api='uno-created-document.json';gui=$gui}
    $current='uno-A-close';Close-Client $current $uno
    $current='maui-A-start';$maui=Start-Client 'maui' 'A-original'
    $current='maui-A-read';$gui=Confirm-Gui $current "In MAUI: node runtime online at $baseUrl; Refresh and confirm '$title', draft, workspace '$workspaceName'." $maui
    Record $current PASS $gui
    $current='maui-A-close';Close-Client $current $maui
    $current='backend-stop';Stop-Owned $backend
    if (Is-PortOpen) {throw 'Backend port remains open.'}
    Record $current PASS @{pid=$backend.Id;method='forced process stop, not graceful shutdown';portClosed=$true}
    $current='backend-restart';$backend=Start-Backend $current
    $current='backend-persistence';$persisted=Api "/documents/$($doc.id)"
    Assert-Document $persisted $title 'draft'
    Save-Json $persisted 'after-backend-restart.json'
    Record $current PASS @{id=$persisted.id;api='after-backend-restart.json'}
    $current='uno-B-start';$uno=Start-Client 'uno' 'B-relocated directory'
    $current='uno-B-read';$gui=Confirm-Gui $current "In relocated Uno: select '$workspaceName', Refresh, confirm ONLINE and '$title' with original ID $($doc.id)." $uno
    Record $current PASS $gui
    $current='uno-B-update';$gui=Confirm-Gui $current "Select existing document, set title '$updatedTitle', status review, keep tag portable-vm; click Save selected document and verify same ID." $uno
    $updated=Api "/documents/$($doc.id)"
    Assert-Document $updated $updatedTitle 'review'
    if (@(Api "/documents?workspaceId=$($workspace.id)").Count -ne 1) {throw 'Update produced another document.'}
    Save-Json $updated 'uno-relocated-update.json'
    Record $current PASS @{id=$updated.id;api='uno-relocated-update.json';gui=$gui}
    $current='uno-B-close';Close-Client $current $uno
    $current='maui-B-start';$maui=Start-Client 'maui' 'B-relocated directory'
    $current='maui-B-read';$gui=Confirm-Gui $current "In relocated MAUI: node runtime online; Refresh and verify '$updatedTitle', review, workspace '$workspaceName'." $maui
    Record $current PASS $gui
    $current='maui-B-close';Close-Client $current $maui
    $current='backend-final-persistence';Stop-Owned $backend
    $backend=Start-Backend $current
    $restart=($checks | Where-Object {$_.check -eq $current} | Select-Object -Last 1).detail
    $final=Api "/documents/$($doc.id)"
    Assert-Document $final $updatedTitle 'review'
    Save-Json $final 'after-second-backend-restart.json'
    Record $current PASS @{id=$final.id;api='after-second-backend-restart.json';restart=$restart}
    $current='inventory-final';$after=Get-Prerequisites
    Save-Json $after 'prerequisites-after.json'
    Assert-Clean $after
    if (($inventory | ConvertTo-Json -Depth 10 -Compress) -ne ($after | ConvertTo-Json -Depth 10 -Compress)) {throw 'Prerequisite inventory changed; inspect reports.'}
    Record $current PASS @{inventory='prerequisites-after.json';unchanged=$true}
} catch {
    $failure=$_
    try {
        $appErrors=@(Get-WinEvent -FilterHashtable @{LogName='Application';StartTime=$started.ToLocalTime()} -ErrorAction SilentlyContinue |
            Where-Object {$_.Message -match 'DzoneUno.exe|DzoneMauiHost.exe'} |
            Select-Object -First 30 TimeCreated,Id,ProviderName,Message)
        Save-Json $appErrors 'client-application-events.json'
    } catch {Write-Warning 'No application event diagnostics could be collected.'}
    Record $current FAIL @{message=$failure.Exception.Message;location=$failure.InvocationInfo.PositionMessage}
    throw
} finally {
    foreach ($p in $owned) {try {Stop-Owned $p} catch {Write-Warning $_.Exception.Message};$p.Dispose()}
    foreach ($key in $environment.Keys) {[Environment]::SetEnvironmentVariable($key,$environment[$key],'Process')}
    Save-Report
    Write-Host "Acceptance evidence: $evidence"
}
