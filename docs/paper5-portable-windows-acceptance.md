# Paper 5 — clean Windows x64 portable client acceptance

**Status: Windows VM execution required.** A self-contained publish configuration,
ZIP integrity and simulated controller tests do not establish native GUI execution.
This protocol qualifies the exact two Windows client archives without building
or installing their SDKs on the target machine. It uses a separate native Node
backend with its own SQLite database. Uno supports document creation/editing;
MAUI Windows currently displays documents and refreshes metadata (read-only).
Neither a portable backend installer nor full-platform portability is under test.

## 1. Build on a separate development machine

Use a clean committed checkout of the acceptance branch. Close previous
portable applications before rebuilding. The existing pinned checkout-local
tool bootstrap requires Internet access on the **build** machine.

```powershell
git status --short
powershell -NoProfile -File scripts/export-portable-windows-acceptance.ps1 -OutputPath C:\Paper5Transfer
```

The export invokes the existing setup/publish scripts with SetupOnly and Rebuild
and copies the freshly generated Uno and MAUI ZIPs. The output folder must not
exist beforehand. It also contains a separate Node executable and license, a
ZIP of the exact committed backend source subset, the VM runner, and a
manifest with SHA-256, byte sizes, commit and tool versions. Preserve the
manifest SHA-256 shown in the console **independently** of the transferred folder.
A hash is integrity evidence, not an Authenticode signature.

## 2. Restore the VM

1. Use a fresh Windows 11 x64 VM (record the edition/build and snapshot ID),
   fully booted into a standard user desktop. Test one OS build per restored
   snapshot; repeat on any other claimed supported Windows build.
2. Do not install Visual Studio, .NET SDK, MAUI/Uno workloads, Node.js, npm,
   Windows App SDK, VC++ redistributables or other prerequisites for this test.
   Keep the OS's original baseline runtime packages. Do not remove them.
3. Transfer only the exported folder, e.g. C:\Paper5Transfer. No checkout,
   private SDK, npm cache, or pre-existing database on the VM. Use local disk,
   not a network share. Disconnect the VM's external network if feasible;
   loopback must remain available. Record whether external network was disabled.
4. Use non-elevated Windows PowerShell 5.1 in the interactive desktop. Verify the
   transferred manifest hash **before** running the script; compare it to the
   independently preserved build-machine value. Also verify the script against
   its corresponding manifest entry before executing it. Do not bypass OS
   security controls; record any launch/security blocking as a failure.

```powershell
cd C:\Paper5Transfer
Get-FileHash .\manifest.json -Algorithm SHA256
Get-FileHash .\test-portable-windows-acceptance.ps1 -Algorithm SHA256
Get-Content .\manifest.json
powershell -NoProfile -File .\test-portable-windows-acceptance.ps1 -RunRoot "$env:USERPROFILE\Paper5Run01" -ManifestSha256 'PASTE_ACTUAL_MANIFEST_SHA256' -CleanSnapshotConfirmed
```

Use a new RunRoot each time. The harness must be able to bind loopback port
3400; use -Port 3410 if necessary. It uses the chosen URL explicitly through
DZONE_BACKEND_URL. A pre-existing service is not reused. The script collects
normal SDK/runtime paths, PATH tools, registered software, current-user AppX
runtime inventory, OS build and elevation; it checks before and after the
experiment. This is a scoped inventory, not proof that no development tool
exists anywhere on the disk. If inventory is unavailable, inspect and disclose.

## 3. Interactive acceptance steps

The runner pauses at every GUI step. Save an actual cropped app screenshot
using Snipping Tool, as PNG, at the exact filename printed by the runner
(avoid personal information). Return to the console and type PASS only when
the specified content is visible. On any failure type FAIL, retain evidence
and troubleshoot on a separate snapshot. Do not install dependencies during a
clean run. Do not create the fixture via API or another UI.

| Step | Operator action / expected UI | Independent check |
|---|---|---|
| A Uno | Confirm the ONLINE Node label. Enter the generated workspace name and click Create workspace. Select it. New document, generated title, tag portable-vm, Create document. Confirm draft and visible ID. | GET workspace, list and GET document; exactly one fixture; title/status/tag/ID captured |
| A MAUI | Confirm Node runtime online at the same URL. Refresh. The Uno-created title, draft status and workspace must be visible. | Screenshot plus existing API evidence |
| Restart | Close client windows (X) when prompted. Runner stops its Node process forcibly and restarts it against the same SQLite path. | Original ID and metadata remain after restart |
| B Uno | Relaunch from separately extracted directory containing a space. Select workspace, Refresh, verify original title and ID. Select existing doc, edit title to generated relocated title, choose review status, keep tag, Save selected document. | GET same ID; expected title/status/tag; no duplicate |
| B MAUI | Launch from second extracted path. Refresh; updated title, review status, original workspace visible. | Screenshot plus API evidence |
| Final | Close MAUI. Runner restarts backend again and checks metadata. | Same ID, updated title/status; before/after prerequisite inventories |

The runner measures process-to-main-window time (not time to backend-ready UI),
backend health time, exit codes, exact executed paths, ZIP/extracted bytes,
required binary hashes and document API responses. Windows process termination
is deliberately a forced-stop durability check; it does not demonstrate graceful
backend shutdown, live-client reconnection or OS reboot recovery. Close clients
normally using their windows. The runner stops only processes it launched.

## 4. Evidence and acceptance criteria

Collect the complete evidence directory, including manifest, acceptance.json,
acceptance.csv, before/after prerequisite files, screenshots, backend logs and
document snapshots. Record snapshot ID, external-network state and any security
prompts in the run notes; redact personal paths before publication. Keep the
original evidence privately. A missing or failed step is not a pass; the JSON
reports FAIL or INCOMPLETE instead. The operator screenshots must be reviewed;
the script only checks PNG integrity, not the semantic image contents.
If execution aborts, later rows remain NOT_RUN.

| Paper 5 measure | Uno Desktop | MAUI Windows | Required evidence |
|---|---|---|---|
| ZIP SHA-256 / compressed bytes | Pending | Pending | manifest.json |
| Extracted bytes / file count | Pending | Pending | acceptance.json extract rows |
| Windows baseline / no SDK | Pending | Pending | VM snapshot, prerequisite inventory |
| First window time / launch | Pending | Pending | start rows, screenshots |
| Same backend connection | Pending | Pending | Node health PID and client screenshots |
| Creation and update | Pending | Not implemented (read-only) | API ID, title/status/tag and Uno screenshots |
| Cross-client read | Pending | Pending | screenshots and matching API records |
| Relaunch from a different directory | Pending | Pending | B start/read rows |
| SQLite persistence after backend restarts | Pending | Pending | same ID in API snapshots |
| No prerequisite change | Pending | Pending | before/after inventories |

**Claim only after verified evidence:** On the specified clean Windows x64
baseline, the two extracted client packages launched without installing
development SDKs, connected to a separately launched native Node/SQLite
backend, and displayed the same persisted metadata; Uno also created and
updated it. This establishes portable **client** deployment for the tested
baseline and backend, not portability of all backends or the entire platform,
not absence of OS-provided runtimes, offline acquisition, signed distribution,
ARM64, all Windows versions, or MAUI editing support.

The cross-platform backend-fixture integration test can be run separately:
```powershell
node --test tests/portableWindowsAcceptance.test.js tests/portableHosts.test.js tests/sqlitePersistence.test.js
```
That test is not a Windows execution record.

The optional GitHub Actions workflow **Paper 5 portable Windows acceptance
tooling** checks script syntax and the backend fixture on a Windows build runner.
Its manual build_bundle option can produce the transfer artifact; the Windows
hosted runner has development tools and is **not** a clean acceptance VM.
